// Usage: pnpm media:process
// Runs housekeeping once (expire abandoned uploads and old ZIP exports), then every due job
// (previews, deletion cleanup, ZIP exports and their cleanup), then exits. Useful for backfills,
// or as the worker when the web app runs with RUKISA_INLINE_WORKER=false.
import { createSql } from "../src/server/db/client.ts";
import { CLEANUP_JOB, DERIVATIVES_JOB, createMediaRepository } from "../src/server/db/media-repository.ts";
import { loadConfig } from "../src/server/config.ts";
import { createExportBuildHandler, createExportCleanupHandler } from "../src/server/exports/export-jobs.ts";
import { EXPORT_BUILD_JOB, EXPORT_CLEANUP_JOB, createExportRepository } from "../src/server/exports/export-repository.ts";
import { createJobQueue } from "../src/server/jobs/job-queue.ts";
import { createWorker } from "../src/server/jobs/worker.ts";
import { createCleanupHandler } from "../src/server/media/cleanup-job.ts";
import { createDerivativesHandler } from "../src/server/media/derivatives-job.ts";
import { createUploadExpiry } from "../src/server/media/maintenance.ts";
import { createLocalStorage } from "../src/server/storage/local-storage.ts";

const config = loadConfig();
const sql = createSql(config.databaseUrl, { max: 2 });
try {
  const repo = createMediaRepository(sql);
  const storage = createLocalStorage({ rootDir: config.dataDir, secret: config.signingSecret });
  const exports = createExportRepository(sql);
  const queue = createJobQueue(sql);
  const worker = createWorker({
    queue,
    workerId: `cli:${process.pid}`,
    handlers: {
      [DERIVATIVES_JOB]: createDerivativesHandler({ repo, storage }),
      [CLEANUP_JOB]: createCleanupHandler({ repo, storage, beforeDelete: (id, at) => exports.invalidateContaining([id], at) }),
      [EXPORT_BUILD_JOB]: createExportBuildHandler({ exports, storage, config: config.exports }),
      [EXPORT_CLEANUP_JOB]: createExportCleanupHandler({ exports, storage, config: config.exports }),
    },
  });
  const expired = await createUploadExpiry({ repo, storage })(new Date());
  const expiredExports = await exports.expireDue(new Date());
  const processed = await worker.drain(10_000);
  const counts = await queue.counts();
  console.log(
    `Expired ${expired} abandoned upload(s) and ${expiredExports} ZIP export(s). Processed ${processed} job(s). Queue: ${JSON.stringify(counts)}`,
  );
  if (counts.queued > 0) console.log("Remaining queued jobs are waiting for a retry delay; run again later.");
} catch (error) {
  console.error("Processing failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await sql.end();
}
