import type { MediaRepository, StoredDerivative } from "../db/media-repository.ts";
import type { Job } from "../jobs/job-queue.ts";
import { PermanentJobError, type JobHandler } from "../jobs/worker.ts";
import type { ObjectStorage } from "../storage/types.ts";
import { ImageProcessingError, renderDerivatives, type DerivativeKind } from "./derivatives.ts";

export function derivativeKey(eventId: string, mediaId: string, kind: DerivativeKind): string {
  return `events/${eventId}/derivatives/${mediaId}/${kind}.webp`;
}

/**
 * Generates thumb + preview for a verified original. Reads the original only; on any
 * failure the original and its verified record are left exactly as they were.
 * Safe to run twice: derivative keys are fixed per media and rows are upserted.
 */
export function createDerivativesHandler(deps: {
  repo: MediaRepository;
  storage: ObjectStorage;
  render?: typeof renderDerivatives;
}): JobHandler {
  const render = deps.render ?? renderDerivatives;

  return {
    async run(job: Job) {
      const media = await deps.repo.get(job.subjectId);
      // Nothing (left) to do: unknown, not verified (incl. deleting/deleted), or already processed.
      if (!media || media.state !== "verified" || media.derivativesStatus === "ready") return;

      const original = await deps.storage.readAll(media.storageKey);
      if (!original) throw new PermanentJobError("original_missing", "Original file is missing from storage");

      let rendered;
      try {
        rendered = await render(original);
      } catch (error) {
        if (error instanceof ImageProcessingError) throw new PermanentJobError(error.reason, error.message);
        throw error;
      }

      const stored: StoredDerivative[] = [];
      for (const derivative of rendered) {
        const storageKey = derivativeKey(media.eventId, media.id, derivative.kind);
        await deps.storage.put(storageKey, derivative.data, derivative.contentType);
        stored.push({
          kind: derivative.kind,
          storageKey,
          contentType: derivative.contentType,
          width: derivative.width,
          height: derivative.height,
          bytes: derivative.data.length,
        });
      }
      // Deleted while we were rendering: never resurrect previews of a deleted photo.
      if (!(await deps.repo.saveDerivatives(media.id, stored))) {
        for (const derivative of stored) await deps.storage.delete(derivative.storageKey);
      }
    },

    async onGiveUp(job: Job, error: unknown) {
      const unsupported = error instanceof PermanentJobError && error.code === "unsupported";
      await deps.repo.setDerivativesStatus(job.subjectId, unsupported ? "unsupported" : "failed");
    },
  };
}
