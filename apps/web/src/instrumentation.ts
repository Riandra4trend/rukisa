/**
 * Runs once per Next.js server process. Starts the in-process workers (PostgreSQL-backed jobs,
 * one at a time per lane: media, and ZIP exports). Set RUKISA_INLINE_WORKER=false to run
 * `pnpm media:process` (or another process) instead.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.RUKISA_INLINE_WORKER === "false") return;
  try {
    const { getExportWorker, getWorker } = await import("./server/app");
    getWorker().start();
    getExportWorker().start();
  } catch (error) {
    // Never block the web app from starting; uploads still verify and queue jobs.
    console.error("[jobs] inline worker not started:", error instanceof Error ? error.message : error);
  }
}
