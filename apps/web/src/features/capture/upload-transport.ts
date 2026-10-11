import type { UploadErrorCode } from "@/domain/errors";
import type { MediaType } from "@/domain/upload-policy";
import type { InitUploadBody } from "@/server/media-service";
import type { UploadTarget } from "@/server/storage/types";
import type { ItemError } from "./upload-queue";

/** No upload progress for this long counts as a stalled connection (weak venue Wi-Fi). */
const STALL_TIMEOUT_MS = 45_000;
/** Finalize retries for transient failures; the bytes are already stored, so they are not re-sent. */
const FINALIZE_ATTEMPTS = 3;

const RETRYABLE: ReadonlySet<string> = new Set([
  "object_missing",
  "upload_expired",
  "upload_not_found",
  "size_mismatch",
  "storage_error",
]);

type HttpResult = { status: number; data: unknown };

export function classifyError(status: number, data: unknown): ItemError {
  if (status === 0) return { code: "network", retryable: true };
  const code = typeof data === "object" && data !== null ? (data as { error?: unknown }).error : undefined;
  if (status >= 500 || status === 429 || typeof code !== "string") return { code: "server", retryable: true };
  return { code: code as UploadErrorCode, retryable: RETRYABLE.has(code) };
}

export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function postJson(url: string, body: unknown, signal: AbortSignal): Promise<HttpResult> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
      cache: "no-store",
    });
    return { status: response.status, data: await response.json().catch(() => null) };
  } catch {
    return { status: 0, data: null };
  }
}

/** XHR rather than fetch: upload progress events are needed for truthful per-file progress. */
function putFile(
  target: UploadTarget,
  file: File,
  signal: AbortSignal,
  onProgress: (ratio: number) => void,
): Promise<HttpResult & { stalled: boolean }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    let stalled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        stalled = true;
        xhr.abort();
      }, STALL_TIMEOUT_MS);
    };
    const onAbort = () => xhr.abort();
    const finish = (status: number) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      let data: unknown = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        // Storage error bodies (e.g. S3 XML) are not JSON.
      }
      resolve({ status, data, stalled });
    };

    xhr.open(target.method, target.url);
    for (const [name, value] of Object.entries(target.headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      arm();
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => finish(xhr.status);
    xhr.onerror = () => finish(0);
    xhr.onabort = () => finish(0);
    signal.addEventListener("abort", onAbort);
    arm();
    xhr.send(file);
  });
}

export type AttemptResult = { ok: true } | { ok: false; error: ItemError; uploadId: string | null };

/**
 * One attempt: reserve an upload, PUT the original bytes directly to storage,
 * then ask the server to verify them. Success only comes from finalize.
 */
export async function uploadOnce(input: {
  captureCode: string;
  file: File;
  type: MediaType;
  uploadId: string | null;
  signal: AbortSignal;
  onProgress: (ratio: number) => void;
  onUploaded: (uploadId: string) => void;
}): Promise<AttemptResult> {
  const base = `/api/e/${encodeURIComponent(input.captureCode)}/uploads`;
  let uploadId = input.uploadId;

  if (!uploadId) {
    const init = await postJson(base, { name: input.file.name, size: input.file.size, type: input.type }, input.signal);
    if (init.status !== 201) return { ok: false, error: classifyError(init.status, init.data), uploadId: null };
    const reserved = init.data as InitUploadBody;

    const put = await putFile(reserved.upload, input.file, input.signal, input.onProgress);
    const alreadyStored = put.status === 409 && classifyError(put.status, put.data).code === "object_exists";
    if (!alreadyStored && (put.status < 200 || put.status >= 300)) {
      const error: ItemError = put.stalled ? { code: "stalled", retryable: true } : classifyError(put.status, put.data);
      return { ok: false, error, uploadId: null };
    }
    uploadId = reserved.uploadId;
  }
  input.onUploaded(uploadId);

  for (let attempt = 1; ; attempt++) {
    const result = await postJson(`${base}/${uploadId}/finalize`, {}, input.signal);
    if (result.status === 200) return { ok: true };
    const transient = result.status === 0 || result.status >= 500;
    if (transient && attempt < FINALIZE_ATTEMPTS && !input.signal.aborted) {
      await wait(1000 * attempt, input.signal);
      continue;
    }
    // Keep the id only when verification itself could not be reached; otherwise start over.
    return { ok: false, error: classifyError(result.status, result.data), uploadId: transient ? uploadId : null };
  }
}
