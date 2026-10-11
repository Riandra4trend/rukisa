import type { UploadErrorCode } from "../../domain/errors.ts";
import { UPLOAD_LIMITS, checkCandidate, type CandidateProblem, type MediaType } from "../../domain/upload-policy.ts";

/**
 * Client-side state for one guest's selection. Pure and framework-free so the
 * truthfulness rules are testable: an item is `done` only after the server
 * verified the stored object.
 */

export type ItemStatus = "selected" | "queued" | "uploading" | "verifying" | "done" | "failed";
export type ClientErrorCode = UploadErrorCode | "network" | "stalled" | "server";
export type ItemError = { code: ClientErrorCode; retryable: boolean };

export type QueueItem = {
  id: string;
  file: File;
  previewUrl: string;
  type: MediaType;
  status: ItemStatus;
  /** Share of bytes handed to the network (0..1). Not proof of storage. */
  progress: number;
  /** Set once the bytes reached storage, so a retry can go straight to verification. */
  uploadId: string | null;
  error: ItemError | null;
};

export type SkipReason = CandidateProblem | "batch_limit" | "duplicate";
export type SkippedFile = { name: string; reason: SkipReason };

export type QueueState = { items: QueueItem[]; skipped: SkippedFile[] };

export type QueueAction =
  | { type: "add"; items: QueueItem[]; skipped: SkippedFile[] }
  | { type: "remove"; id: string }
  | { type: "send" }
  | { type: "start"; id: string }
  | { type: "progress"; id: string; progress: number }
  | { type: "uploaded"; id: string; uploadId: string }
  | { type: "done"; id: string }
  | { type: "fail"; id: string; error: ItemError; uploadId: string | null }
  | { type: "retry"; id?: string }
  | { type: "dismissSkipped" };

export const initialQueue: QueueState = { items: [], skipped: [] };

const ACTIVE: ReadonlySet<ItemStatus> = new Set(["queued", "uploading", "verifying"]);

export function isActive(item: QueueItem): boolean {
  return ACTIVE.has(item.status);
}

function fileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

/** Decides which picked files join the selection. Runs before preview URLs are created. */
export function planAdd(current: readonly QueueItem[], files: readonly File[]): {
  accepted: Array<{ file: File; type: MediaType }>;
  skipped: SkippedFile[];
} {
  // A new pick replaces photos already saved; unsent and failed ones stay.
  const kept = current.filter((item) => item.status !== "done");
  const seen = new Set(kept.map((item) => fileKey(item.file)));
  let room = UPLOAD_LIMITS.maxFilesPerBatch - kept.length;
  const accepted: Array<{ file: File; type: MediaType }> = [];
  const skipped: SkippedFile[] = [];

  for (const file of files) {
    const check = checkCandidate(file);
    if (!check.ok) {
      skipped.push({ name: file.name, reason: check.problem });
    } else if (seen.has(fileKey(file))) {
      skipped.push({ name: file.name, reason: "duplicate" });
    } else if (room <= 0) {
      skipped.push({ name: file.name, reason: "batch_limit" });
    } else {
      seen.add(fileKey(file));
      room -= 1;
      accepted.push({ file, type: check.type });
    }
  }
  return { accepted, skipped };
}

function update(state: QueueState, id: string, from: readonly ItemStatus[], change: Partial<QueueItem>): QueueState {
  let changed = false;
  const items = state.items.map((item) => {
    if (item.id !== id || !from.includes(item.status)) return item;
    changed = true;
    return { ...item, ...change };
  });
  return changed ? { ...state, items } : state;
}

export function queueReducer(state: QueueState, action: QueueAction): QueueState {
  switch (action.type) {
    case "add": {
      if (state.items.some(isActive)) return state;
      // Nothing usable picked: keep the current screen, just explain what was skipped.
      if (action.items.length === 0) return { ...state, skipped: action.skipped };
      return {
        items: [...state.items.filter((item) => item.status !== "done"), ...action.items],
        skipped: action.skipped,
      };
    }
    case "remove":
      return {
        ...state,
        items: state.items.filter((item) => item.id !== action.id || isActive(item) || item.status === "done"),
      };
    case "send":
      return {
        skipped: [],
        items: state.items.map((item) =>
          item.status === "selected" || (item.status === "failed" && item.error?.retryable)
            ? { ...item, status: "queued", error: null }
            : item,
        ),
      };
    case "start":
      return update(state, action.id, ["queued", "uploading", "verifying"], {
        status: "uploading",
        progress: 0,
        error: null,
      });
    case "progress":
      return update(state, action.id, ["uploading"], { progress: Math.min(1, Math.max(0, action.progress)) });
    case "uploaded":
      return update(state, action.id, ["uploading"], { status: "verifying", progress: 1, uploadId: action.uploadId });
    case "done":
      return update(state, action.id, ["uploading", "verifying"], { status: "done", progress: 1, error: null });
    case "fail":
      return update(state, action.id, ["queued", "uploading", "verifying"], {
        status: "failed",
        error: action.error,
        uploadId: action.uploadId,
      });
    case "retry":
      return {
        ...state,
        items: state.items.map((item) =>
          item.status === "failed" && item.error?.retryable && (action.id === undefined || action.id === item.id)
            ? { ...item, status: "queued", error: null }
            : item,
        ),
      };
    case "dismissSkipped":
      return { ...state, skipped: [] };
  }
}

export type QueuePhase = "empty" | "selecting" | "uploading" | "completed" | "partial" | "failed";

export type QueueSummary = {
  phase: QueuePhase;
  total: number;
  selected: number;
  active: number;
  done: number;
  failed: number;
  retryable: number;
  /** Bytes of items not yet saved. */
  pendingBytes: number;
  /** Bytes handed to the network across the current batch (0..1). */
  sentRatio: number;
};

export function summarize(items: readonly QueueItem[]): QueueSummary {
  let selected = 0;
  let active = 0;
  let done = 0;
  let failed = 0;
  let retryable = 0;
  let pendingBytes = 0;
  let totalBytes = 0;
  let sentBytes = 0;

  for (const item of items) {
    totalBytes += item.file.size;
    sentBytes += item.file.size * item.progress;
    if (item.status !== "done") pendingBytes += item.file.size;
    if (item.status === "selected") selected += 1;
    else if (isActive(item)) active += 1;
    else if (item.status === "done") done += 1;
    else {
      failed += 1;
      if (item.error?.retryable) retryable += 1;
    }
  }

  const phase: QueuePhase =
    items.length === 0
      ? "empty"
      : active > 0
        ? "uploading"
        : selected > 0
          ? "selecting"
          : failed === 0
            ? "completed"
            : done === 0
              ? "failed"
              : "partial";

  return {
    phase,
    total: items.length,
    selected,
    active,
    done,
    failed,
    retryable,
    pendingBytes,
    sentRatio: totalBytes ? sentBytes / totalBytes : 0,
  };
}
