// Usage: pnpm media:process
// Processes every due derivative job once, then exits. Useful for backfills, or as the
// worker when the web app runs with RUKISA_INLINE_WORKER=false.
import { createSql } from "../src/server/db/client.ts";
import { DERIVATIVES_JOB, createMediaRepository } from "../src/server/db/media-repository.ts";
import { loadConfig } from "../src/server/config.ts";
import { createJobQueue } from "../src/server/jobs/job-queue.ts";
import { createWorker } from "../src/server/jobs/worker.ts";
import { createDerivativesHandler } from "../src/server/media/derivatives-job.ts";
import { createLocalStorage } from "../src/server/storage/local-storage.ts";

const config = loadConfig();
const sql = createSql(config.databaseUrl, { max: 2 });
try {
  const queue = createJobQueue(sql);
  const worker = createWorker({
    queue,
    workerId: `cli:${process.pid}`,
    handlers: {
      [DERIVATIVES_JOB]: createDerivativesHandler({
        repo: createMediaRepository(sql),
        storage: createLocalStorage({ rootDir: config.dataDir, secret: config.signingSecret }),
      }),
    },
  });
  const processed = await worker.drain(10_000);
  const counts = await queue.counts();
  console.log(`Processed ${processed} job(s). Queue: ${JSON.stringify(counts)}`);
  if (counts.queued > 0) console.log("Remaining queued jobs are waiting for a retry delay; run again later.");
} catch (error) {
  console.error("Processing failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await sql.end();
}
