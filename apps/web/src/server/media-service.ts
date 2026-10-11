import { randomUUID } from "node:crypto";
import type { UploadErrorCode } from "../domain/errors.ts";
import { detectImageType } from "../domain/media-signature.ts";
import { checkCandidate, uploadWindowState, type MediaType } from "../domain/upload-policy.ts";
import type { DerivativeKind, GalleryFilter, MediaRecord, MediaRepository } from "./db/media-repository.ts";
import type { EventRecord } from "./events.ts";
import type { ObjectStorage, UploadTarget } from "./storage/types.ts";

/** How long a signed upload URL can be used to start a PUT. */
export const UPLOAD_URL_TTL_MS = 15 * 60_000;
/** Finalize stays possible after URL expiry, since a slow PUT that started in time may finish late. */
export const FINALIZE_GRACE_MS = 45 * 60_000;

export type ServiceResult<T> =
  | { ok: true; status: 200 | 201; body: T }
  | { ok: false; status: number; error: UploadErrorCode };

export type InitUploadBody = { uploadId: string; upload: UploadTarget };

export const BULK_ACTIONS = ["favorite", "unfavorite", "hide", "unhide", "delete"] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];
/** One request covers at most a whole event (capacity 500). */
export const MAX_BULK_IDS = 500;
/** How long "deleted permanently" confirmations stay visible to the host. */
const RECENT_DELETION_MS = 10 * 60_000;

export type BulkResult = {
  action: BulkAction;
  requested: number;
  succeeded: string[];
  /** Idempotent no-ops, e.g. a photo whose deletion was already accepted. */
  skipped: Array<{ id: string; reason: "already_deleting" }>;
  failed: Array<{ id: string; reason: "not_found" | "invalid_id" }>;
};
export type FinalizeBody = { uploadId: string; state: "verified"; bytes: number; type: MediaType };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function fail(status: number, error: UploadErrorCode): { ok: false; status: number; error: UploadErrorCode } {
  return { ok: false, status, error };
}

function parseInitInput(input: unknown): { name: string; size: number; type: string } | null {
  if (typeof input !== "object" || input === null) return null;
  const { name, size, type } = input as Record<string, unknown>;
  if (typeof name !== "string" || name.length === 0 || name.length > 255) return null;
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0) return null;
  if (typeof type !== "string" || type.length > 100) return null;
  return { name, size, type };
}

function sanitizeName(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f/\\]/g, "_").slice(0, 200);
}

function rejectionStatus(reason: UploadErrorCode): number {
  return reason === "upload_expired" ? 410 : 422;
}

export function createMediaService(deps: {
  repo: MediaRepository;
  storage: ObjectStorage;
  now?: () => Date;
  newId?: () => string;
  /** Runs right after deletion is accepted (e.g. invalidating ZIP exports that contain the photos). */
  onDeletionAccepted?: (mediaIds: string[], at: Date) => Promise<unknown>;
}) {
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? randomUUID;
  const locks = new Map<string, Promise<unknown>>();

  /** Serializes finalize per upload within this process; the conditional UPDATEs cover other processes. */
  function withLock<T>(id: string, task: () => Promise<T>): Promise<T> {
    const run = (locks.get(id) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => undefined);
    locks.set(id, tail);
    void tail.then(() => {
      if (locks.get(id) === tail) locks.delete(id);
    });
    return run;
  }

  function resultFor(record: MediaRecord | null): ServiceResult<FinalizeBody> {
    if (!record) return fail(404, "upload_not_found");
    if (record.state === "verified") {
      return {
        ok: true,
        status: 200,
        body: {
          uploadId: record.id,
          state: "verified",
          bytes: record.bytes ?? 0,
          type: record.verifiedType ?? record.declaredType,
        },
      };
    }
    if (record.state === "rejected") {
      const reason = record.rejectReason ?? "signature_mismatch";
      return fail(rejectionStatus(reason), reason);
    }
    return fail(409, "object_missing");
  }

  async function reject(record: MediaRecord, reason: UploadErrorCode): Promise<ServiceResult<FinalizeBody>> {
    // Unverifiable bytes are not kept.
    await deps.storage.delete(record.storageKey);
    return resultFor((await deps.repo.markRejected(record.id, reason)) ?? (await deps.repo.get(record.id)));
  }

  async function initUpload(event: EventRecord, input: unknown): Promise<ServiceResult<InitUploadBody>> {
    const at = now();
    const parsed = parseInitInput(input);
    if (!parsed) return fail(400, "invalid_request");

    const window = uploadWindowState(event, at);
    if (window === "not_open") return fail(403, "uploads_not_open");
    if (window === "closed" || window === "paused") return fail(403, "uploads_closed");

    const candidate = checkCandidate(parsed);
    if (!candidate.ok) {
      const status = { empty_file: 400, file_too_large: 413, unsupported_type: 415 }[candidate.problem];
      return fail(status, candidate.problem);
    }

    const id = newId();
    const storageKey = `events/${event.id}/originals/${id}`;
    const expiresAt = new Date(at.getTime() + UPLOAD_URL_TTL_MS);
    const record: MediaRecord = {
      id,
      eventId: event.id,
      storageKey,
      originalName: sanitizeName(parsed.name),
      declaredType: candidate.type,
      declaredBytes: parsed.size,
      state: "pending",
      verifiedType: null,
      bytes: null,
      sha256: null,
      rejectReason: null,
      createdAt: at.toISOString(),
      uploadExpiresAt: expiresAt.toISOString(),
      verifiedAt: null,
      derivativesStatus: null,
      favoritedAt: null,
      hiddenAt: null,
      deletionRequestedAt: null,
      deletedAt: null,
    };
    if (!(await deps.repo.insertWithinQuota(record, event.maxPhotos, at))) return fail(409, "quota_exceeded");

    const upload = deps.storage.createUploadTarget({
      key: storageKey,
      contentType: candidate.type,
      size: parsed.size,
      expiresAt,
    });
    return { ok: true, status: 201, body: { uploadId: id, upload } };
  }

  /**
   * Idempotent: a verified upload returns the same result on every call.
   * Success only after the stored object exists, has the declared size and a photo signature.
   */
  function finalizeUpload(event: EventRecord, uploadId: string): Promise<ServiceResult<FinalizeBody>> {
    if (!UUID.test(uploadId)) return Promise.resolve(fail(404, "upload_not_found"));

    return withLock(uploadId, async () => {
      const record = await deps.repo.get(uploadId);
      if (!record || record.eventId !== event.id) return fail(404, "upload_not_found");
      if (record.state !== "pending") return resultFor(record);

      const at = now();
      if (at.getTime() > new Date(record.uploadExpiresAt).getTime() + FINALIZE_GRACE_MS) {
        return reject(record, "upload_expired");
      }

      const stored = await deps.storage.inspect(record.storageKey);
      if (!stored) return fail(409, "object_missing");
      if (stored.size !== record.declaredBytes) return reject(record, "size_mismatch");
      const type = detectImageType(stored.head);
      if (!type) return reject(record, "signature_mismatch");

      const verified = await deps.repo.markVerified(record.id, {
        verifiedType: type,
        bytes: stored.size,
        sha256: stored.sha256,
        verifiedAt: at,
      });
      // Null means another process changed the row first: report whatever it decided.
      return resultFor(verified ?? (await deps.repo.get(record.id)));
    });
  }

  /** Host reads: only verified media of the given event. Callers must authorize the event first. */
  async function findVerifiedMedia(eventId: string, mediaId: string): Promise<MediaRecord | null> {
    if (!UUID.test(mediaId)) return null;
    const record = await deps.repo.get(mediaId);
    return record && record.eventId === eventId && record.state === "verified" ? record : null;
  }

  /** Host-triggered retry for a failed/unsupported preview of a verified photo in this event. */
  async function retryDerivatives(eventId: string, mediaId: string): Promise<boolean> {
    const record = await findVerifiedMedia(eventId, mediaId);
    return record ? deps.repo.requeueDerivatives(record.id, now()) : false;
  }

  /**
   * Favorite / hide / delete for photos of ONE event (the caller has authorized that event).
   * Ids from other events, unknown ids and photos no longer verified are reported as failed;
   * nothing outside the event can be touched because every statement is scoped by event_id.
   */
  async function applyBulk(eventId: string, action: BulkAction, rawIds: unknown): Promise<BulkResult | null> {
    if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > MAX_BULK_IDS) return null;
    const unique = [...new Set(rawIds.map((id) => (typeof id === "string" ? id : "")))];
    const ids = unique.filter((id) => UUID.test(id));
    const failed: BulkResult["failed"] = unique.filter((id) => !UUID.test(id)).map((id) => ({ id, reason: "invalid_id" }));
    const at = now();

    let succeeded: string[];
    let skipped: BulkResult["skipped"] = [];
    switch (action) {
      case "favorite":
      case "unfavorite":
        succeeded = await deps.repo.setFavorite(eventId, ids, action === "favorite", at);
        break;
      case "hide":
      case "unhide":
        succeeded = await deps.repo.setHidden(eventId, ids, action === "hide", at);
        break;
      case "delete": {
        const result = await deps.repo.requestDeletion(eventId, ids, at);
        succeeded = result.accepted;
        skipped = result.alreadyDeleting.map((id) => ({ id, reason: "already_deleting" as const }));
        // The cleanup job repeats this durably, so a crash right here cannot leave a stale export.
        if (succeeded.length > 0) await deps.onDeletionAccepted?.(succeeded, at);
        break;
      }
    }
    const handled = new Set([...succeeded, ...skipped.map((s) => s.id)]);
    for (const id of ids) if (!handled.has(id)) failed.push({ id, reason: "not_found" });
    return { action, requested: unique.length, succeeded, skipped, failed };
  }

  return {
    initUpload,
    finalizeUpload,
    findVerifiedMedia,
    retryDerivatives,
    applyBulk,
    galleryCounts: (eventId: string) => deps.repo.galleryCounts(eventId, new Date(now().getTime() - RECENT_DELETION_MS)),
    listSelectable: (eventId: string, filter: GalleryFilter) => deps.repo.listSelectable(eventId, filter),
    retryFailedCleanup: (eventId: string) => deps.repo.retryFailedCleanup(eventId, now()),
    retryFailedPreviews: (eventId: string) => deps.repo.retryFailedPreviews(eventId, now()),
    /** Callers must have authorized the media (findVerifiedMedia) first. */
    findDerivative: (mediaId: string, kind: DerivativeKind) => deps.repo.getDerivative(mediaId, kind),
    listVerified: (eventId: string, page: { limit: number; offset: number }, filter: GalleryFilter = "all") =>
      deps.repo.listVerified(eventId, page, filter),
    stats: (eventId: string) => deps.repo.stats(eventId, now()),
    neighbors: (eventId: string, mediaId: string) =>
      UUID.test(mediaId) ? deps.repo.neighbors(eventId, mediaId) : Promise.resolve(null),
  };
}

export type MediaService = ReturnType<typeof createMediaService>;
