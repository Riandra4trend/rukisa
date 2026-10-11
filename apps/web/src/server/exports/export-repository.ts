import type { MediaType } from "../../domain/upload-policy.ts";
import type { TransactionSql } from "postgres";
import type { Sql } from "../db/client.ts";
import { entryNames, type ExportScope } from "./export-names.ts";

/**
 * ZIP exports of original photos (see db/migrations/0004_exports.sql for the state machine).
 * Every transition is conditional on the current state, and the item snapshot locks the photo
 * rows it reads, so a deletion either excludes a photo from a snapshot or invalidates the export.
 */

export const EXPORT_BUILD_JOB = "export.build";
export const EXPORT_CLEANUP_JOB = "export.cleanup";

export type ExportState = "queued" | "processing" | "ready" | "failed" | "expired" | "invalidated";
export const EXPORT_FAILURES = ["empty", "missing_originals", "corrupted_original", "insufficient_space", "error"] as const;
export type ExportFailure = (typeof EXPORT_FAILURES)[number];

export type ExportRecord = {
  id: string;
  eventId: string;
  scope: ExportScope;
  state: ExportState;
  photoCount: number | null;
  originalBytes: number | null;
  estimatedBytes: number | null;
  processedCount: number;
  archiveKey: string | null;
  archiveBytes: number | null;
  failureReason: ExportFailure | null;
  failureDetail: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  expiresAt: string | null;
  endedAt: string | null;
  archiveDeletedAt: string | null;
};

/** One original inside an export, in archive order. */
export type ExportItem = {
  mediaId: string;
  position: number;
  entryName: string;
  storageKey: string;
  bytes: number;
  sha256: string | null;
  verifiedAt: Date;
};

export type ExportEvent = { partners: [string, string]; eventDate: string };

type ExportRow = {
  id: string;
  event_id: string;
  scope: ExportScope;
  state: ExportState;
  photo_count: number | null;
  original_bytes: string | null;
  estimated_bytes: string | null;
  processed_count: number;
  archive_key: string | null;
  archive_bytes: string | null;
  failure_reason: ExportFailure | null;
  failure_detail: string | null;
  created_at: Date;
  started_at: Date | null;
  completed_at: Date | null;
  expires_at: Date | null;
  ended_at: Date | null;
  archive_deleted_at: Date | null;
};

const iso = (date: Date | null) => date?.toISOString() ?? null;
// bigint columns arrive as strings; archives stay far below 2^53 bytes.
const num = (value: string | null) => (value === null ? null : Number(value));

function toRecord(row: ExportRow): ExportRecord {
  return {
    id: row.id,
    eventId: row.event_id,
    scope: row.scope,
    state: row.state,
    photoCount: row.photo_count,
    originalBytes: num(row.original_bytes),
    estimatedBytes: num(row.estimated_bytes),
    processedCount: row.processed_count,
    archiveKey: row.archive_key,
    archiveBytes: num(row.archive_bytes),
    failureReason: row.failure_reason,
    failureDetail: row.failure_detail,
    createdAt: row.created_at.toISOString(),
    startedAt: iso(row.started_at),
    completedAt: iso(row.completed_at),
    expiresAt: iso(row.expires_at),
    endedAt: iso(row.ended_at),
    archiveDeletedAt: iso(row.archive_deleted_at),
  };
}

/** Where an export's archive lives in private storage (never under `events/`). */
export const exportArchiveKey = (eventId: string, exportId: string) => `exports/${eventId}/${exportId}.zip`;

// Serializes "is a build slot free?" checks across worker processes.
const SLOT_LOCK = 0x52_4b_53_41; // "RKSA"

export type StartResult =
  | { status: "busy" }
  | { status: "gone"; record: ExportRecord | null }
  | { status: "started"; record: ExportRecord; items: ExportItem[] };

/** Queues (or re-arms) archive removal for these exports, in the caller's transaction. */
async function queueCleanup(tx: TransactionSql, ids: readonly string[], now: Date): Promise<void> {
  if (ids.length === 0) return;
  await tx`
    insert into jobs (kind, subject_id, run_after)
    select ${EXPORT_CLEANUP_JOB}, id, ${now} from exports where id in ${tx(ids)}
    on conflict (kind, subject_id) do update set
      state = 'queued', attempts = 0, run_after = excluded.run_after, last_error = null,
      locked_at = null, locked_by = null, updated_at = now()`;
}

export function createExportRepository(sql: Sql) {
  /** A state change of some exports plus their cleanup jobs, atomically; returns the changed ids. */
  const endExports = (change: (tx: TransactionSql) => Promise<Array<{ id: string }>>, now: Date): Promise<number> =>
    sql.begin(async (tx) => {
      const rows = await change(tx);
      await queueCleanup(tx, rows.map((row) => row.id), now);
      return rows.length;
    });

  return {
    /** Photos an export of this scope would contain right now. */
    async eligible(eventId: string, scope: ExportScope): Promise<{ count: number; bytes: number }> {
      const [row] = await sql<{ count: number; bytes: string }[]>`
        select count(*)::int as count, coalesce(sum(bytes), 0)::bigint as bytes
        from media
        where event_id = ${eventId} and state = 'verified'
          ${scope === "favorites" ? sql`and favorited_at is not null` : sql``}`;
      return { count: row?.count ?? 0, bytes: Number(row?.bytes ?? 0) };
    },

    /**
     * Idempotent request: returns the export already being prepared for this scope, or a ready,
     * unexpired one whose photos are exactly the current set; otherwise queues a new one.
     * Null when there is nothing to export.
     */
    request(eventId: string, hostId: string, scope: ExportScope, now: Date): Promise<{ record: ExportRecord; reused: boolean } | null> {
      const favoritesOnly = scope === "favorites";
      return sql.begin(async (tx) => {
        const [eligible] = await tx<{ n: number }[]>`
          select count(*)::int as n from media
          where event_id = ${eventId} and state = 'verified' and (${!favoritesOnly} or favorited_at is not null)`;
        if (!eligible?.n) return null;

        const [current] = await tx<ExportRow[]>`
          select e.* from exports e
          where e.event_id = ${eventId} and e.scope = ${scope}
            and (e.state in ('queued', 'processing') or (
              e.state = 'ready' and e.expires_at > ${now}
              and not exists (
                select 1 from export_items i join media m on m.id = i.media_id
                where i.export_id = e.id and (m.state <> 'verified' or (${favoritesOnly} and m.favorited_at is null)))
              and not exists (
                select 1 from media m
                where m.event_id = e.event_id and m.state = 'verified' and (${!favoritesOnly} or m.favorited_at is not null)
                  and not exists (select 1 from export_items i where i.export_id = e.id and i.media_id = m.id))))
          order by (e.state <> 'ready') desc, e.created_at desc
          limit 1`;
        if (current) return { record: toRecord(current), reused: true };

        const [created] = await tx<ExportRow[]>`
          insert into exports (event_id, requested_by, scope, created_at)
          values (${eventId}, ${hostId}, ${scope}, ${now})
          on conflict (event_id, scope) where state in ('queued', 'processing') do nothing
          returning *`;
        if (!created) {
          // A concurrent request queued it first.
          const [active] = await tx<ExportRow[]>`
            select * from exports where event_id = ${eventId} and scope = ${scope} and state in ('queued', 'processing')`;
          if (!active) throw new Error("Export request conflict without an active export");
          return { record: toRecord(active), reused: true };
        }
        await tx`
          insert into jobs (kind, subject_id, run_after) values (${EXPORT_BUILD_JOB}, ${created.id}, ${now})
          on conflict (kind, subject_id) do nothing`;
        return { record: toRecord(created), reused: false };
      });
    },

    async get(id: string): Promise<ExportRecord | null> {
      const [row] = await sql<ExportRow[]>`select * from exports where id = ${id}`;
      return row ? toRecord(row) : null;
    },

    /** Event-scoped lookup: an export of another event is simply not found. */
    async getForEvent(eventId: string, id: string): Promise<ExportRecord | null> {
      const [row] = await sql<ExportRow[]>`select * from exports where id = ${id} and event_id = ${eventId}`;
      return row ? toRecord(row) : null;
    },

    /** The most recent export of each scope for an event. */
    async latest(eventId: string): Promise<Partial<Record<ExportScope, ExportRecord>>> {
      const rows = await sql<ExportRow[]>`
        select distinct on (scope) * from exports where event_id = ${eventId} order by scope, created_at desc, id`;
      return Object.fromEntries(rows.map((row) => [row.scope, toRecord(row)]));
    },

    async eventInfo(eventId: string): Promise<ExportEvent | null> {
      const [row] = await sql<{ partner_one: string; partner_two: string; event_date: Date }[]>`
        select partner_one, partner_two, event_date from events where id = ${eventId}`;
      return row ? { partners: [row.partner_one, row.partner_two], eventDate: row.event_date.toISOString().slice(0, 10) } : null;
    },

    /**
     * Takes a build slot (at most `maxConcurrent` exports processing with a live heartbeat, across
     * processes) and snapshots the photos. A restarted build re-snapshots from scratch.
     * Photo rows are locked FOR SHARE, so a concurrent deletion waits and then invalidates this export.
     */
    startProcessing(id: string, now: Date, options: { staleBefore: Date; maxConcurrent: number }): Promise<StartResult> {
      return sql.begin(async (tx): Promise<StartResult> => {
        await tx`select pg_advisory_xact_lock(${SLOT_LOCK}::bigint)`;
        const [current] = await tx<ExportRow[]>`select * from exports where id = ${id} for update`;
        if (!current || (current.state !== "queued" && current.state !== "processing")) {
          return { status: "gone", record: current ? toRecord(current) : null };
        }
        const [busy] = await tx<{ n: number }[]>`
          select count(*)::int as n from exports
          where state = 'processing' and id <> ${id} and heartbeat_at > ${options.staleBefore}`;
        if ((busy?.n ?? 0) >= options.maxConcurrent) return { status: "busy" };

        const photos = await tx<
          { id: string; original_name: string; verified_type: MediaType; bytes: number; storage_key: string; sha256: string | null; verified_at: Date }[]
        >`
          select id, original_name, verified_type, bytes, storage_key, sha256, verified_at from media
          where event_id = ${current.event_id} and state = 'verified'
            and (${current.scope === "all"} or favorited_at is not null)
          order by verified_at, id
          for share`;
        const names = entryNames(photos.map((p) => ({ originalName: p.original_name, type: p.verified_type })));
        await tx`delete from export_items where export_id = ${id}`;
        if (photos.length > 0) {
          await tx`insert into export_items ${tx(
            photos.map((p, i) => ({ export_id: id, media_id: p.id, position: i + 1, entry_name: names[i]! })),
          )}`;
        }
        const [row] = await tx<ExportRow[]>`
          update exports set state = 'processing', started_at = coalesce(started_at, ${now}), heartbeat_at = ${now},
            processed_count = 0, photo_count = ${photos.length},
            original_bytes = ${photos.reduce((sum, p) => sum + p.bytes, 0)},
            archive_key = ${exportArchiveKey(current.event_id, id)}, estimated_bytes = null
          where id = ${id}
          returning *`;
        return {
          status: "started",
          record: toRecord(row!),
          items: photos.map((p, i) => ({
            mediaId: p.id,
            position: i + 1,
            entryName: names[i]!,
            storageKey: p.storage_key,
            bytes: p.bytes,
            sha256: p.sha256,
            verifiedAt: p.verified_at,
          })),
        };
      });
    },

    async setEstimate(id: string, bytes: number): Promise<void> {
      await sql`update exports set estimated_bytes = ${bytes} where id = ${id} and state = 'processing'`;
    },

    /** Records real progress. False when the export stopped being prepared (e.g. invalidated). */
    async progress(id: string, processed: number, now: Date): Promise<boolean> {
      const rows = await sql`
        update exports set processed_count = greatest(processed_count, ${processed}), heartbeat_at = ${now}
        where id = ${id} and state = 'processing'
        returning id`;
      return rows.length > 0;
    },

    /**
     * After the archive is stored: ready (with expiry) only if every photo in it is still verified.
     * Older ready archives of the same scope are superseded. Otherwise the archive is queued for removal.
     */
    finalize(id: string, archiveBytes: number, now: Date, ttlMs: number): Promise<"ready" | "invalidated" | "gone"> {
      return sql.begin(async (tx) => {
        const [current] = await tx<ExportRow[]>`select * from exports where id = ${id} for update`;
        if (!current) return "gone";
        if (current.state !== "processing") {
          await queueCleanup(tx, [id], now);
          return "gone";
        }
        const [changed] = await tx`
          select 1 from export_items i join media m on m.id = i.media_id
          where i.export_id = ${id} and m.state <> 'verified'
          limit 1`;
        if (changed) {
          await tx`update exports set state = 'invalidated', ended_at = ${now} where id = ${id}`;
          await queueCleanup(tx, [id], now);
          return "invalidated";
        }
        await tx`
          update exports set state = 'ready', archive_bytes = ${archiveBytes}, processed_count = photo_count,
            completed_at = ${now}, heartbeat_at = ${now}, expires_at = ${new Date(now.getTime() + ttlMs)}
          where id = ${id}`;
        const superseded = await tx<{ id: string }[]>`
          update exports set state = 'expired', ended_at = ${now}
          where event_id = ${current.event_id} and scope = ${current.scope} and state = 'ready' and id <> ${id}
          returning id`;
        await queueCleanup(tx, superseded.map((row) => row.id), now);
        return "ready";
      });
    },

    /** Gives up on a queued/processing export with an explicit reason; any partial archive is removed. */
    async markFailed(id: string, reason: ExportFailure, detail: string, now: Date): Promise<boolean> {
      const changed = await endExports(
        (tx) => tx<{ id: string }[]>`
          update exports set state = 'failed', failure_reason = ${reason}, failure_detail = ${detail.slice(0, 500)},
            ended_at = ${now}
          where id = ${id} and state in ('queued', 'processing')
          returning id`,
        now,
      );
      return changed > 0;
    },

    /** A ready archive that is missing or altered in storage: never served; the host prepares a new one. */
    async markArchiveBroken(id: string, detail: string, now: Date): Promise<boolean> {
      const changed = await endExports(
        (tx) => tx<{ id: string }[]>`
          update exports set state = 'failed', failure_reason = 'error', failure_detail = ${detail.slice(0, 500)}, ended_at = ${now}
          where id = ${id} and state = 'ready'
          returning id`,
        now,
      );
      return changed > 0;
    },

    /**
     * A photo is being deleted: every export that contains it stops being downloadable at once
     * (the download path checks the state) and its archive is queued for removal.
     */
    async invalidateContaining(mediaIds: readonly string[], now: Date): Promise<number> {
      if (mediaIds.length === 0) return 0;
      return endExports(
        (tx) => tx<{ id: string }[]>`
          update exports e set state = 'invalidated', ended_at = ${now}
          where e.state in ('queued', 'processing', 'ready')
            and exists (select 1 from export_items i where i.export_id = e.id and i.media_id in ${tx(mediaIds)})
          returning e.id`,
        now,
      );
    },

    /** Invalidates this export if any photo in its snapshot is no longer verified. */
    async invalidateIfChanged(id: string, now: Date): Promise<boolean> {
      const changed = await endExports(
        (tx) => tx<{ id: string }[]>`
          update exports e set state = 'invalidated', ended_at = ${now}
          where e.id = ${id} and e.state in ('queued', 'processing', 'ready')
            and exists (
              select 1 from export_items i join media m on m.id = i.media_id
              where i.export_id = e.id and m.state <> 'verified')
          returning e.id`,
        now,
      );
      return changed > 0;
    },

    /** Ready archives at or past their expiry become `expired` and are queued for removal. */
    expireDue(now: Date): Promise<number> {
      return endExports(
        (tx) => tx<{ id: string }[]>`
          update exports set state = 'expired', ended_at = ${now}
          where state = 'ready' and expires_at <= ${now}
          returning id`,
        now,
      );
    },

    async markArchiveDeleted(id: string, now: Date): Promise<void> {
      await sql`
        update exports set archive_deleted_at = ${now}
        where id = ${id} and state in ('failed', 'expired', 'invalidated') and archive_deleted_at is null`;
    },
  };
}

export type ExportRepository = ReturnType<typeof createExportRepository>;
