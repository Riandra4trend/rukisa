/**
 * Upload rules shared by the browser (preflight UX only) and the server (enforced).
 * Approved MVP defaults (11 Oct 2026), not validated commercial limits. Enforcement:
 * - maxFileBytes: server at init, in the signed PUT (exact size) and again at finalize.
 * - defaultEventCapacity: copied to `events.max_photos` (the per-event/tier override);
 *   server counts verified + unexpired pending uploads under a row lock.
 * - maxFilesPerBatch: guest UI pacing only. Guests are anonymous, so the server has no
 *   batch to count; per-file size and event capacity are the hard backstops.
 */
export const UPLOAD_LIMITS = {
  maxFileBytes: 25 * 1024 * 1024,
  maxFilesPerBatch: 10,
  defaultEventCapacity: 500,
} as const;

export type MediaType = "image/jpeg" | "image/png" | "image/webp" | "image/heic" | "image/heif";

const REPORTED_TYPES: Record<string, MediaType> = {
  "image/jpeg": "image/jpeg",
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
  "image/heic": "image/heic",
  "image/heic-sequence": "image/heic",
  "image/heif": "image/heif",
  "image/heif-sequence": "image/heif",
};

const EXTENSION_TYPES: Record<string, MediaType> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
};

/**
 * Accept attribute for the native picker. Plain `image/*` keeps each phone's default
 * picker behaviour (iOS may hand over JPEG instead of HEIC; to be verified on devices).
 */
export const PICKER_ACCEPT = "image/*";

/**
 * Best-effort type from what the browser reports, falling back to the extension
 * (some Android browsers report "" for HEIC). Never trusted server-side: finalize
 * verifies the stored bytes' signature.
 */
export function declaredMediaType(name: string, reportedType: string): MediaType | null {
  const reported = REPORTED_TYPES[reportedType.trim().toLowerCase()];
  if (reported) return reported;
  if (reportedType && !reportedType.startsWith("image/") && reportedType !== "application/octet-stream") {
    return null;
  }
  const extension = name.toLowerCase().split(".").pop() ?? "";
  return EXTENSION_TYPES[extension] ?? null;
}

export type CandidateProblem = "empty_file" | "file_too_large" | "unsupported_type";

export type CandidateCheck = { ok: true; type: MediaType } | { ok: false; problem: CandidateProblem };

export function checkCandidate(file: { name: string; size: number; type: string }): CandidateCheck {
  const type = declaredMediaType(file.name, file.type);
  if (!type) return { ok: false, problem: "unsupported_type" };
  if (file.size <= 0) return { ok: false, problem: "empty_file" };
  if (file.size > UPLOAD_LIMITS.maxFileBytes) return { ok: false, problem: "file_too_large" };
  return { ok: true, type };
}

export type UploadWindow = { uploadsEnabled: boolean; uploadsOpenAt: string | null; uploadsCloseAt: string | null };
/** `paused`: the couple switched uploads off; `closed`: past the scheduled close time. */
export type UploadWindowState = "open" | "not_open" | "closed" | "paused";

export function uploadWindowState(window: UploadWindow, now: Date): UploadWindowState {
  if (!window.uploadsEnabled) return "paused";
  if (window.uploadsOpenAt && now < new Date(window.uploadsOpenAt)) return "not_open";
  if (window.uploadsCloseAt && now >= new Date(window.uploadsCloseAt)) return "closed";
  return "open";
}
