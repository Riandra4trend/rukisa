import type { Sql } from "../db/client.ts";

/**
 * Minimal PostgreSQL job queue (no Redis). One row per (kind, subject) makes enqueueing
 * idempotent. Claims use FOR UPDATE SKIP LOCKED, so concurrent workers never take the same
 * job; a crashed worker's job is reclaimed once its lease expires.
 */

export type Job = { id: string; kind: string; subjectId: string; attempts: number; maxAttempts: number };

export type JobCounts = Record<"queued" | "running" | "done" | "failed", number>;

type JobRow = { id: string; kind: string; subject_id: string; attempts: number; max_attempts: number };

export const DEFAULT_LEASE_MS = 5 * 60_000;

const toJob = (row: JobRow): Job => ({
  id: String(row.id),
  kind: row.kind,
  subjectId: row.subject_id,
  attempts: row.attempts,
  maxAttempts: row.max_attempts,
});

export function createJobQueue(sql: Sql, options: { leaseMs?: number } = {}) {
  const leaseMs = options.leaseMs ?? DEFAULT_LEASE_MS;

  return {
    /** Claims the next due job, optionally only of the given kinds (a worker lane). */
    async claim(workerId: string, now: Date, kinds?: readonly string[]): Promise<Job | null> {
      if (kinds?.length === 0) return null;
      await sql`
        update jobs set state = 'queued', locked_at = null, locked_by = null,
          last_error = coalesce(last_error, 'worker lease expired'), updated_at = ${now}
        where state = 'running' and locked_at < ${new Date(now.getTime() - leaseMs)}`;
      const [row] = await sql<JobRow[]>`
        update jobs set state = 'running', attempts = attempts + 1, locked_at = ${now}, locked_by = ${workerId},
          updated_at = ${now}
        where id = (
          select id from jobs
          where state = 'queued' and run_after <= ${now} ${kinds ? sql`and kind in ${sql(kinds)}` : sql``}
          order by run_after, id
          limit 1
          for update skip locked)
        returning id, kind, subject_id, attempts, max_attempts`;
      return row ? toJob(row) : null;
    },

    /** Renews the lease of a long job. False when the lease was lost (another worker reclaimed it). */
    async heartbeat(job: Job, workerId: string, now: Date): Promise<boolean> {
      const rows = await sql`
        update jobs set locked_at = ${now}, updated_at = ${now}
        where id = ${job.id} and state = 'running' and locked_by = ${workerId}
        returning id`;
      return rows.length > 0;
    },

    /** Puts a job back without consuming an attempt (e.g. waiting for a free export slot). */
    async defer(job: Job, workerId: string, runAfter: Date, now: Date): Promise<void> {
      await sql`
        update jobs set state = 'queued', attempts = greatest(attempts - 1, 0), run_after = ${runAfter},
          locked_at = null, locked_by = null, updated_at = ${now}
        where id = ${job.id} and state = 'running' and locked_by = ${workerId}`;
    },

    // The `locked_by` guard turns late writes from a worker whose lease expired into no-ops.
    async complete(job: Job, workerId: string, now: Date): Promise<void> {
      await sql`
        update jobs set state = 'done', locked_at = null, locked_by = null, last_error = null, updated_at = ${now}
        where id = ${job.id} and state = 'running' and locked_by = ${workerId}`;
    },

    async retryLater(job: Job, workerId: string, error: string, runAfter: Date, now: Date): Promise<void> {
      await sql`
        update jobs set state = 'queued', run_after = ${runAfter}, last_error = ${error},
          locked_at = null, locked_by = null, updated_at = ${now}
        where id = ${job.id} and state = 'running' and locked_by = ${workerId}`;
    },

    async fail(job: Job, workerId: string, error: string, now: Date): Promise<void> {
      await sql`
        update jobs set state = 'failed', last_error = ${error}, locked_at = null, locked_by = null, updated_at = ${now}
        where id = ${job.id} and state = 'running' and locked_by = ${workerId}`;
    },

    async counts(): Promise<JobCounts> {
      const rows = await sql<{ state: keyof JobCounts; n: number }[]>`
        select state, count(*)::int as n from jobs group by state`;
      const counts: JobCounts = { queued: 0, running: 0, done: 0, failed: 0 };
      for (const row of rows) counts[row.state] = row.n;
      return counts;
    },
  };
}

export type JobQueue = ReturnType<typeof createJobQueue>;
