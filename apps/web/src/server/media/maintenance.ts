import type { MediaRepository } from "../db/media-repository.ts";
import { FINALIZE_GRACE_MS } from "../media-service.ts";
import type { ObjectStorage } from "../storage/types.ts";

const BATCH = 200;

/**
 * Pending uploads past their finalize deadline were never confirmed to the guest ("Tersimpan"
 * is only shown after finalize). Mark them rejected (they stop holding quota) and delete any
 * bytes that reached storage. Verified originals are never touched here.
 */
export function createUploadExpiry(deps: { repo: MediaRepository; storage: ObjectStorage; log?: Pick<Console, "warn"> }) {
  const log = deps.log ?? console;
  return async function expireAbandonedUploads(now: Date): Promise<number> {
    const expired = await deps.repo.expireAbandonedUploads(new Date(now.getTime() - FINALIZE_GRACE_MS), BATCH);
    for (const upload of expired) {
      // A failure here leaves an orphan for `pnpm media:reconcile`; the record is already rejected.
      await deps.storage.delete(upload.storageKey).catch((error: unknown) => {
        log.warn(`[maintenance] could not delete abandoned upload ${upload.id}: ${(error as Error).message}`);
      });
    }
    return expired.length;
  };
}
