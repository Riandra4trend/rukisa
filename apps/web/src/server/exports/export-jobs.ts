import { mkdir, rm, statfs } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import type { ExportConfig } from "../config.ts";
import { DEFAULT_LEASE_MS, type Job } from "../jobs/job-queue.ts";
import { DeferJobError, LeaseLostError, PermanentJobError, type JobHandler } from "../jobs/worker.ts";
import { EXPORT_KEY } from "../storage/local-storage.ts";
import type { ObjectStorage } from "../storage/types.ts";
import { rootFolder } from "./export-names.ts";
import { EXPORT_FAILURES, exportArchiveKey, type ExportFailure, type ExportRepository } from "./export-repository.ts";
import { ArchiveIntegrityError, estimateZipBytes, writeZip, type ZipResult } from "./zip-writer.ts";

/** Checksums of every original, so couples (or a lab) can verify the extracted files. */
export const MANIFEST_NAME = "SHA256SUMS.txt";
/** How long to wait before trying again for a build slot. */
export const SLOT_RETRY_MS = 30_000;
const HEARTBEAT_EVERY_MS = 15_000;

/** The export was invalidated (a photo inside was deleted) or ended while building. */
class ExportStoppedError extends Error {}

async function freeBytesOnDisk(dir: string): Promise<number> {
  const stats = await statfs(dir);
  return stats.bavail * stats.bsize;
}

export type ExportJobDeps = {
  exports: ExportRepository;
  storage: ObjectStorage;
  config: ExportConfig;
  now?: () => Date;
  leaseMs?: number;
  /** Injected in tests to simulate a full disk. */
  freeBytes?: (dir: string) => Promise<number>;
};

const tempPathFor = (config: ExportConfig, exportId: string) => path.join(config.tempDir, `${exportId}.zip.part`);

/**
 * Builds one archive: snapshot → every original present → enough disk → stream into a local temp
 * file (each original checked against its verified size and SHA-256) → move into private storage →
 * ready only if no photo inside was deleted meanwhile. Any failure leaves no partial archive.
 * A crashed build is reclaimed after its lease and restarts from scratch.
 */
export function createExportBuildHandler(deps: ExportJobDeps): JobHandler {
  const now = deps.now ?? (() => new Date());
  const leaseMs = deps.leaseMs ?? DEFAULT_LEASE_MS;
  const freeBytes = deps.freeBytes ?? freeBytesOnDisk;
  const { exports, storage, config } = deps;

  return {
    async run(job: Job, context) {
      const exportId = job.subjectId;
      const tempPath = tempPathFor(config, exportId);
      await mkdir(config.tempDir, { recursive: true });
      await rm(tempPath, { force: true }); // leftovers of an interrupted attempt

      const at = now();
      const start = await exports.startProcessing(exportId, at, {
        staleBefore: new Date(at.getTime() - leaseMs),
        maxConcurrent: config.maxConcurrent,
      });
      if (start.status === "gone") return; // failed, invalidated or already done
      if (start.status === "busy") throw new DeferJobError(SLOT_RETRY_MS, "Another export is being prepared");
      const { record, items } = start;
      if (items.length === 0) throw new PermanentJobError("empty", "No photos to export");

      // 1. Every original must exist with its verified size before anything is written.
      const missing: string[] = [];
      for (const item of items) {
        const object = await storage.stat(item.storageKey);
        if (!object || object.size !== item.bytes) missing.push(item.entryName);
      }
      if (missing.length > 0) {
        if (await exports.invalidateIfChanged(exportId, now())) return; // deleted meanwhile, not lost
        throw new PermanentJobError(
          "missing_originals",
          `${missing.length} original(s) missing or changed size: ${missing.slice(0, 5).join(", ")}`,
        );
      }

      // 2. Enough local disk for the whole archive, plus a reserve for the rest of the app.
      const event = await exports.eventInfo(record.eventId);
      if (!event) throw new PermanentJobError("error", "Event not found");
      const root = rootFolder(event.partners, record.scope);
      const estimate = estimateZipBytes(items.map((item) => ({ entryName: item.entryName, expectedBytes: item.bytes })), root);
      await exports.setEstimate(exportId, estimate);
      const free = await freeBytes(config.tempDir);
      if (free < estimate + config.reserveBytes) {
        throw new PermanentJobError(
          "insufficient_space",
          `Archive needs about ${estimate} bytes plus a ${config.reserveBytes}-byte reserve; ${free} bytes free`,
        );
      }

      // 3. Stream originals into the archive, recording real progress and keeping the lease alive.
      let lastHeartbeat = Date.now();
      let result: ZipResult;
      try {
        result = await writeZip({
          outPath: tempPath,
          root,
          manifestName: MANIFEST_NAME,
          sources: items.map((item, index) => ({
            entryName: item.entryName,
            expectedBytes: item.bytes,
            expectedSha256: item.sha256,
            mtime: item.verifiedAt,
            async open() {
              const object = await storage.openRead(item.storageKey);
              if (!object) throw new ArchiveIntegrityError(index, "size", `${item.entryName}: original missing`);
              return Readable.fromWeb(object.body as NodeReadableStream<Uint8Array>);
            },
          })),
          onEntry: async (completed) => {
            if (!(await exports.progress(exportId, completed, now()))) throw new ExportStoppedError();
            if (Date.now() - lastHeartbeat >= HEARTBEAT_EVERY_MS) {
              lastHeartbeat = Date.now();
              await context.heartbeat();
            }
          },
        });
      } catch (error) {
        if (error instanceof LeaseLostError) throw error;
        if (error instanceof ExportStoppedError) return;
        if (await exports.invalidateIfChanged(exportId, now())) return;
        if (error instanceof ArchiveIntegrityError) {
          throw new PermanentJobError(error.kind === "sha256" ? "corrupted_original" : "missing_originals", error.message);
        }
        throw error; // disk or I/O trouble: retried with backoff
      }

      // 4. Into private storage, verified, then published (or queued for removal if a photo was deleted).
      try {
        await context.heartbeat();
        const key = record.archiveKey ?? exportArchiveKey(record.eventId, record.id);
        await storage.putFile(key, tempPath, "application/zip");
        const stored = await storage.stat(key);
        if (stored?.size !== result.bytes) {
          throw new Error(`Stored archive is ${stored?.size ?? "missing"} bytes, expected ${result.bytes}`);
        }
        await exports.finalize(exportId, result.bytes, now(), config.ttlMs);
      } finally {
        await rm(tempPath, { force: true });
      }
    },

    async onGiveUp(job: Job, error: unknown) {
      const reason: ExportFailure =
        error instanceof PermanentJobError && (EXPORT_FAILURES as readonly string[]).includes(error.code)
          ? (error.code as ExportFailure)
          : "error";
      await exports.markFailed(job.subjectId, reason, error instanceof Error ? error.message : String(error), now());
      await rm(tempPathFor(config, job.subjectId), { force: true });
    },
  };
}

/**
 * Removes the archive of an expired, invalidated or failed export, then verifies it is gone.
 * Only ever touches an `exports/…` key: never an original or a derivative.
 */
export function createExportCleanupHandler(deps: Omit<ExportJobDeps, "leaseMs" | "freeBytes">): JobHandler {
  const now = deps.now ?? (() => new Date());

  return {
    async run(job: Job) {
      const record = await deps.exports.get(job.subjectId);
      if (!record || record.archiveDeletedAt) return;
      if (record.state !== "expired" && record.state !== "invalidated" && record.state !== "failed") return;
      const key = record.archiveKey ?? exportArchiveKey(record.eventId, record.id);
      if (!EXPORT_KEY.test(key)) throw new PermanentJobError("invalid_key", `Refusing to delete non-export key ${key}`);

      await rm(tempPathFor(deps.config, record.id), { force: true });
      await deps.storage.delete(key);
      if (await deps.storage.stat(key)) throw new Error("Archive still present after delete");
      await deps.exports.markArchiveDeleted(record.id, now());
    },

    // The export is already unavailable; the failed job stays visible for an operator.
    async onGiveUp() {},
  };
}

/** Periodic: ready archives past their expiry become `expired` and are queued for removal. */
export function createExportExpiry(deps: { exports: ExportRepository }) {
  return (now: Date) => deps.exports.expireDue(now);
}
