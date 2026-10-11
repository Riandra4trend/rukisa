import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import type { Job, JobQueue } from "./job-queue.ts";

/** Thrown by handlers when retrying cannot help (undecodable image, missing original). */
export class PermanentJobError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "PermanentJobError";
    this.code = code;
  }
}

/** Thrown by handlers that cannot start yet (e.g. no free slot): re-queued without using an attempt. */
export class DeferJobError extends Error {
  readonly delayMs: number;
  constructor(delayMs: number, message: string) {
    super(message);
    this.name = "DeferJobError";
    this.delayMs = delayMs;
  }
}

/** Thrown from `heartbeat()` when another worker reclaimed the job: stop without touching it. */
export class LeaseLostError extends Error {
  constructor() {
    super("Job lease lost to another worker");
    this.name = "LeaseLostError";
  }
}

export type JobContext = {
  /** Renews the lease of a long-running job; throws LeaseLostError when it was reclaimed. */
  heartbeat(): Promise<void>;
};

export type JobHandler = {
  run(job: Job, context: JobContext): Promise<void>;
  /** Called once when the job is given up (permanent error or attempts exhausted). */
  onGiveUp(job: Job, error: unknown): Promise<void>;
};

const BACKOFF_MS = [10_000, 60_000, 5 * 60_000];
const defaultBackoff = (attempt: number) => BACKOFF_MS[attempt - 1] ?? 15 * 60_000;

function describe(error: unknown): string {
  return (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).slice(0, 500);
}

/** Housekeeping run by a started worker on a fixed cadence (e.g. expiring abandoned uploads). */
export type PeriodicTask = { name: string; everyMs: number; run(now: Date): Promise<unknown> };

/**
 * Single-concurrency worker: CPU-heavy image work runs one job at a time so it never
 * starves request handling in the same process. A process may run one worker per lane
 * (media jobs; export builds), each still one job at a time.
 */
export function createWorker(options: {
  queue: JobQueue;
  /** Kinds this worker runs. It claims only these, so separate workers form separate lanes. */
  handlers: Record<string, JobHandler>;
  periodic?: PeriodicTask[];
  workerId?: string;
  now?: () => Date;
  backoffMs?: (attempt: number) => number;
  log?: Pick<Console, "warn" | "error">;
}) {
  const { queue, handlers } = options;
  const periodic = options.periodic ?? [];
  const lastRun = new Map<string, number>();
  const workerId = options.workerId ?? `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
  const now = options.now ?? (() => new Date());
  const backoffMs = options.backoffMs ?? defaultBackoff;
  const log = options.log ?? console;

  let running: Promise<number> | null = null;
  let again = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let lastLoggedError = "";

  const kinds = Object.keys(handlers);

  /** Claims and runs one due job. False when nothing is due. */
  async function processOne(): Promise<boolean> {
    const job = await queue.claim(workerId, now(), kinds);
    if (!job) return false;
    const handler = handlers[job.kind];
    const context: JobContext = {
      async heartbeat() {
        if (!(await queue.heartbeat(job, workerId, now()))) throw new LeaseLostError();
      },
    };
    try {
      if (!handler) throw new PermanentJobError("unknown_kind", `No handler for job kind ${job.kind}`);
      // Reclaimed after crashes more times than allowed: stop instead of crash-looping.
      if (job.attempts > job.maxAttempts) throw new PermanentJobError("attempts_exhausted", "Worker stopped mid-job too often");
      await handler.run(job, context);
      await queue.complete(job, workerId, now());
    } catch (error) {
      const message = describe(error);
      if (error instanceof LeaseLostError) {
        log.warn(`[jobs] ${job.kind} ${job.subjectId}: ${message}`);
      } else if (error instanceof DeferJobError) {
        await queue.defer(job, workerId, new Date(now().getTime() + error.delayMs), now());
      } else if (error instanceof PermanentJobError || job.attempts >= job.maxAttempts) {
        await handler?.onGiveUp(job, error);
        await queue.fail(job, workerId, message, now());
        log.warn(`[jobs] ${job.kind} ${job.subjectId} gave up after ${job.attempts} attempt(s): ${message}`);
      } else {
        await queue.retryLater(job, workerId, message, new Date(now().getTime() + backoffMs(job.attempts)), now());
      }
    }
    return true;
  }

  /** Runs due jobs until none are left (or `max` were processed). */
  async function drain(max = 100): Promise<number> {
    let processed = 0;
    while (processed < max && (await processOne())) processed += 1;
    return processed;
  }

  /** Runs periodic tasks that are due. Each task is idempotent; failures are logged, not fatal. */
  async function runPeriodic(): Promise<void> {
    const at = now();
    for (const task of periodic) {
      if (at.getTime() - (lastRun.get(task.name) ?? 0) < task.everyMs) continue;
      lastRun.set(task.name, at.getTime());
      try {
        await task.run(at);
      } catch (error) {
        log.error(`[jobs] periodic task ${task.name} failed: ${describe(error)}`);
      }
    }
  }

  function tick() {
    if (running) {
      again = true;
      return;
    }
    running = runPeriodic()
      .then(() => drain())
      .then((count) => {
        lastLoggedError = "";
        return count;
      })
      .catch((error) => {
        // e.g. database down: keep polling, but don't repeat the same log line every tick.
        const message = describe(error);
        if (message !== lastLoggedError) log.error(`[jobs] worker error: ${message}`);
        lastLoggedError = message;
        return 0;
      })
      .finally(() => {
        running = null;
        if (again) {
          again = false;
          tick();
        }
      });
  }

  return {
    workerId,
    processOne,
    drain,
    runPeriodic,
    start(intervalMs = 5_000) {
      if (timer) return;
      timer = setInterval(tick, intervalMs);
      timer.unref?.();
      tick();
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
    },
    /** Ask a started worker to look for work now (e.g. right after an upload is verified). */
    nudge() {
      if (timer) setImmediate(tick);
    },
    /** Resolves when the current run (if any) finishes. */
    async idle(): Promise<void> {
      while (running) await running;
    },
  };
}

export type Worker = ReturnType<typeof createWorker>;
