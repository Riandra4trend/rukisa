import { DERIVATIVES_JOB, type MediaRepository } from "../db/media-repository.ts";
import { DEFAULT_LEASE_MS, type Job } from "../jobs/job-queue.ts";
import type { JobHandler } from "../jobs/worker.ts";
import type { ObjectStorage } from "../storage/types.ts";
import { derivativeKey } from "./derivatives-job.ts";

/**
 * Permanent deletion, step 2 (step 1 = `requestDeletion`, which already revoked every read).
 * Deletes the original and all derivatives, then re-checks storage: the row becomes `deleted`
 * only when every key is verifiably gone. Any failure leaves the row `deleting` and the job
 * retries; after the last attempt the job is `failed` and the host can retry it.
 * Idempotent: deleting a missing key is a no-op, and a `deleted` row ends the job immediately.
 */
export function createCleanupHandler(deps: {
  repo: MediaRepository;
  storage: ObjectStorage;
  now?: () => Date;
  leaseMs?: number;
  /** Runs before files are removed (e.g. invalidating ZIP exports that contain the photo). */
  beforeDelete?: (mediaId: string, at: Date) => Promise<unknown>;
}): JobHandler {
  const now = deps.now ?? (() => new Date());
  const leaseMs = deps.leaseMs ?? DEFAULT_LEASE_MS;

  return {
    async run(job: Job) {
      const media = await deps.repo.get(job.subjectId);
      if (!media || media.state !== "deleting") return; // already deleted, or never requested

      // A preview render in flight could write files after we delete; let it finish first.
      // (It also re-checks the state before saving and removes its own files if deleted.)
      if (await deps.repo.isJobRunning(DERIVATIVES_JOB, media.id, new Date(now().getTime() - leaseMs))) {
        throw new Error("Preview processing still running for this photo; cleanup will retry");
      }
      await deps.beforeDelete?.(media.id, now());

      const keys = [
        ...new Set([
          media.storageKey,
          derivativeKey(media.eventId, media.id, "thumb"),
          derivativeKey(media.eventId, media.id, "preview"),
          ...(await deps.repo.derivativeKeys(media.id)),
        ]),
      ];
      for (const key of keys) await deps.storage.delete(key);

      const remaining: string[] = [];
      for (const key of keys) if (await deps.storage.stat(key)) remaining.push(key);
      if (remaining.length > 0) throw new Error(`${remaining.length} file(s) still present after delete`);

      await deps.repo.markDeleted(media.id, now());
    },

    // Nothing to change on the photo: it stays `deleting` (unreadable) and the failed job is the
    // recoverable status the dashboard shows, with a retry.
    async onGiveUp() {},
  };
}
