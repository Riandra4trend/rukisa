import type { UploadErrorCode } from "../../domain/errors.ts";
import type { MediaType } from "../../domain/upload-policy.ts";
import type { Sql } from "./client.ts";

/**
 * pending → verified | rejected (upload protocol); verified → deleting → deleted (host deletion).
 * Only `verified` rows are readable anywhere; `deleting` revokes access immediately.
 */
export type MediaState = "pending" | "verified" | "rejected" | "deleting" | "deleted";
/** Display derivatives of a verified original. null while the upload is not verified. */
export type DerivativesStatus = "pending" | "ready" | "unsupported" | "failed";
export type DerivativeKind = "thumb" | "preview";
export type GalleryFilter = "all" | "favorites" | "hidden";

export const DERIVATIVES_JOB = "media.derivatives";
export const CLEANUP_JOB = "media.cleanup";

/** One guest-uploaded original. Only `verified` records count as stored photos. */
export type MediaRecord = {
  id: string;
  eventId: string;
  storageKey: string;
  originalName: string;
  declaredType: MediaType;
  declaredBytes: number;
  state: MediaState;
  verifiedType: MediaType | null;
  bytes: number | null;
  sha256: string | null;
  rejectReason: UploadErrorCode | null;
  createdAt: string;
  uploadExpiresAt: string;
  verifiedAt: string | null;
  derivativesStatus: DerivativesStatus | null;
  favoritedAt: string | null;
  hiddenAt: string | null;
  deletionRequestedAt: string | null;
  deletedAt: string | null;
};

export type Dimensions = { width: number; height: number };
/** Gallery row: the record plus its thumbnail size (null until generated). */
export type GalleryMedia = MediaRecord & { thumb: Dimensions | null };

export type StoredDerivative = {
  kind: DerivativeKind;
  storageKey: string;
  contentType: string;
  width: number;
  height: number;
  bytes: number;
};

export type EventMediaStats = {
  verifiedCount: number;
  verifiedBytes: number;
  lastVerifiedAt: string | null;
  /** Reserved, unexpired uploads (count toward the quota until they verify or expire). */
  inProgress: number;
  /** Verified photos whose thumbnail/preview is still being generated. */
  previewsPending: number;
};

export type GalleryCounts = {
  all: number;
  favorites: number;
  hidden: number;
  /** Deletion accepted; storage cleanup still running or retrying. */
  deleting: number;
  /** Deletion accepted but cleanup gave up: files may still exist; host can retry. */
  cleanupFailed: number;
  /** Cleanup verified (files gone) within the `since` window. */
  deletedRecently: number;
  previewsFailed: number;
  previewsPending: number;
};

export type SelectableMedia = { id: string; favorite: boolean; hidden: boolean };

export type Neighbors = { newerId: string | null; olderId: string | null; position: number; total: number };

type MediaRow = {
  id: string;
  event_id: string;
  storage_key: string;
  original_name: string;
  declared_type: MediaType;
  declared_bytes: number;
  state: MediaState;
  verified_type: MediaType | null;
  bytes: number | null;
  sha256: string | null;
  reject_reason: UploadErrorCode | null;
  created_at: Date;
  upload_expires_at: Date;
  verified_at: Date | null;
  derivatives_status: DerivativesStatus | null;
  favorited_at: Date | null;
  hidden_at: Date | null;
  deletion_requested_at: Date | null;
  deleted_at: Date | null;
};

type DerivativeRow = {
  kind: DerivativeKind;
  storage_key: string;
  content_type: string;
  width: number;
  height: number;
  bytes: number;
};

const iso = (date: Date | null) => date?.toISOString() ?? null;
const date = (value: string | null) => (value ? new Date(value) : null);

function toRecord(row: MediaRow): MediaRecord {
  return {
    id: row.id,
    eventId: row.event_id,
    storageKey: row.storage_key,
    originalName: row.original_name,
    declaredType: row.declared_type,
    declaredBytes: row.declared_bytes,
    state: row.state,
    verifiedType: row.verified_type,
    bytes: row.bytes,
    sha256: row.sha256,
    rejectReason: row.reject_reason,
    createdAt: row.created_at.toISOString(),
    uploadExpiresAt: row.upload_expires_at.toISOString(),
    verifiedAt: iso(row.verified_at),
    derivativesStatus: row.derivatives_status,
    favoritedAt: iso(row.favorited_at),
    hiddenAt: iso(row.hidden_at),
    deletionRequestedAt: iso(row.deletion_requested_at),
    deletedAt: iso(row.deleted_at),
  };
}

export function toRow(record: MediaRecord): MediaRow {
  return {
    id: record.id,
    event_id: record.eventId,
    storage_key: record.storageKey,
    original_name: record.originalName,
    declared_type: record.declaredType,
    declared_bytes: record.declaredBytes,
    state: record.state,
    verified_type: record.verifiedType,
    bytes: record.bytes,
    sha256: record.sha256,
    reject_reason: record.rejectReason,
    created_at: new Date(record.createdAt),
    upload_expires_at: new Date(record.uploadExpiresAt),
    verified_at: date(record.verifiedAt),
    derivatives_status: record.derivativesStatus,
    favorited_at: date(record.favoritedAt),
    hidden_at: date(record.hiddenAt),
    deletion_requested_at: date(record.deletionRequestedAt),
    deleted_at: date(record.deletedAt),
  };
}

/**
 * PostgreSQL media store. State changes are conditional on the expected current state,
 * so concurrent requests (even across processes) apply each transition at most once.
 */
export function createMediaRepository(sql: Sql) {
  const filterSql = (filter: GalleryFilter) =>
    filter === "favorites" ? sql`and m.favorited_at is not null` : filter === "hidden" ? sql`and m.hidden_at is not null` : sql``;

  /** Sets a nullable timestamp flag on verified photos of one event; returns the ids that matched. */
  async function setFlag(column: "favorited_at" | "hidden_at", eventId: string, ids: readonly string[], value: Date | null) {
    if (ids.length === 0) return [];
    const rows = await sql<{ id: string }[]>`
      update media m set ${sql(column)} = ${value}
      where m.event_id = ${eventId} and m.id in ${sql(ids)} and m.state = 'verified'
      returning m.id`;
    return rows.map((row) => row.id);
  }

  return {
    /** Inserts unless verified + unexpired pending uploads already reach `limit`. Serialized per event. */
    insertWithinQuota(record: MediaRecord, limit: number, now: Date): Promise<boolean> {
      return sql.begin(async (tx) => {
        const [event] = await tx`select id from events where id = ${record.eventId} for update`;
        if (!event) throw new Error(`Event ${record.eventId} not found`);
        const [usage] = await tx<{ used: number }[]>`
          select count(*)::int as used from media
          where event_id = ${record.eventId}
            and (state = 'verified' or (state = 'pending' and upload_expires_at > ${now}))`;
        if ((usage?.used ?? 0) >= limit) return false;
        await tx`insert into media ${tx(toRow(record))}`;
        return true;
      });
    },

    async get(id: string): Promise<MediaRecord | null> {
      const [row] = await sql<MediaRow[]>`select * from media where id = ${id}`;
      return row ? toRecord(row) : null;
    },

    /**
     * Verification and the derivatives job commit together, so a crash can never leave
     * a verified photo without queued processing.
     */
    markVerified(
      id: string,
      result: { verifiedType: MediaType; bytes: number; sha256: string | null; verifiedAt: Date },
    ): Promise<MediaRecord | null> {
      return sql.begin(async (tx) => {
        const [row] = await tx<MediaRow[]>`
          update media set state = 'verified', verified_type = ${result.verifiedType}, bytes = ${result.bytes},
            sha256 = ${result.sha256}, verified_at = ${result.verifiedAt}, derivatives_status = 'pending'
          where id = ${id} and state = 'pending'
          returning *`;
        if (!row) return null;
        await tx`
          insert into jobs (kind, subject_id, run_after) values (${DERIVATIVES_JOB}, ${id}, ${result.verifiedAt})
          on conflict (kind, subject_id) do nothing`;
        return toRecord(row);
      });
    },

    async markRejected(id: string, reason: UploadErrorCode): Promise<MediaRecord | null> {
      const [row] = await sql<MediaRow[]>`
        update media set state = 'rejected', reject_reason = ${reason}
        where id = ${id} and state = 'pending'
        returning *`;
      return row ? toRecord(row) : null;
    },

    async listVerified(
      eventId: string,
      page: { limit: number; offset: number },
      filter: GalleryFilter = "all",
    ): Promise<GalleryMedia[]> {
      const rows = await sql<Array<MediaRow & { thumb_width: number | null; thumb_height: number | null }>>`
        select m.*, d.width as thumb_width, d.height as thumb_height
        from media m
        left join media_derivatives d on d.media_id = m.id and d.kind = 'thumb'
        where m.event_id = ${eventId} and m.state = 'verified' ${filterSql(filter)}
        order by m.verified_at desc, m.id desc
        limit ${page.limit} offset ${page.offset}`;
      return rows.map((row) => ({
        ...toRecord(row),
        thumb: row.thumb_width && row.thumb_height ? { width: row.thumb_width, height: row.thumb_height } : null,
      }));
    },

    /** Every photo in a filtered view (for "select all"); bounded by the event capacity. */
    async listSelectable(eventId: string, filter: GalleryFilter): Promise<SelectableMedia[]> {
      const rows = await sql<{ id: string; favorite: boolean; hidden: boolean }[]>`
        select m.id, m.favorited_at is not null as favorite, m.hidden_at is not null as hidden
        from media m
        where m.event_id = ${eventId} and m.state = 'verified' ${filterSql(filter)}
        order by m.verified_at desc, m.id desc`;
      return rows.map((row) => ({ id: row.id, favorite: row.favorite, hidden: row.hidden }));
    },

    async galleryCounts(eventId: string, deletedSince: Date): Promise<GalleryCounts> {
      const [row] = await sql<
        {
          all: number;
          favorites: number;
          hidden: number;
          deleting: number;
          deleted_recently: number;
          previews_failed: number;
          previews_pending: number;
          cleanup_failed: number;
        }[]
      >`
        select
          count(*) filter (where m.state = 'verified')::int as all,
          count(*) filter (where m.state = 'verified' and m.favorited_at is not null)::int as favorites,
          count(*) filter (where m.state = 'verified' and m.hidden_at is not null)::int as hidden,
          count(*) filter (where m.state = 'deleting')::int as deleting,
          count(*) filter (where m.state = 'deleted' and m.deleted_at > ${deletedSince})::int as deleted_recently,
          count(*) filter (where m.state = 'verified' and m.derivatives_status = 'failed')::int as previews_failed,
          count(*) filter (where m.state = 'verified' and m.derivatives_status = 'pending')::int as previews_pending,
          (select count(*)::int from media d join jobs j on j.kind = ${CLEANUP_JOB} and j.subject_id = d.id
            where d.event_id = ${eventId} and d.state = 'deleting' and j.state = 'failed') as cleanup_failed
        from media m where m.event_id = ${eventId}`;
      return {
        all: row?.all ?? 0,
        favorites: row?.favorites ?? 0,
        hidden: row?.hidden ?? 0,
        deleting: row?.deleting ?? 0,
        cleanupFailed: row?.cleanup_failed ?? 0,
        deletedRecently: row?.deleted_recently ?? 0,
        previewsFailed: row?.previews_failed ?? 0,
        previewsPending: row?.previews_pending ?? 0,
      };
    },

    setFavorite: (eventId: string, ids: readonly string[], favorite: boolean, now: Date) =>
      setFlag("favorited_at", eventId, ids, favorite ? now : null),

    setHidden: (eventId: string, ids: readonly string[], hidden: boolean, now: Date) =>
      setFlag("hidden_at", eventId, ids, hidden ? now : null),

    /**
     * Accepts deletion of verified photos of one event: state → deleting (reads revoked) and a
     * cleanup job, in one statement. Ids already deleting/deleted are reported, not re-queued.
     */
    async requestDeletion(
      eventId: string,
      ids: readonly string[],
      now: Date,
    ): Promise<{ accepted: string[]; alreadyDeleting: string[] }> {
      if (ids.length === 0) return { accepted: [], alreadyDeleting: [] };
      const [row] = await sql<{ accepted: string[]; already: string[] }[]>`
        with target as (
          update media set state = 'deleting', deletion_requested_at = ${now}
          where event_id = ${eventId} and id in ${sql(ids)} and state = 'verified'
          returning id
        ), queued as (
          insert into jobs (kind, subject_id, run_after)
          select ${CLEANUP_JOB}, id, ${now} from target
          on conflict (kind, subject_id) do update set
            state = 'queued', attempts = 0, run_after = excluded.run_after, last_error = null,
            locked_at = null, locked_by = null, updated_at = now()
          returning subject_id
        )
        select
          coalesce((select array_agg(subject_id::text) from queued), '{}') as accepted,
          coalesce((select array_agg(id::text) from media
                    where event_id = ${eventId} and id in ${sql(ids)} and state in ('deleting', 'deleted')), '{}') as already`;
      return { accepted: row?.accepted ?? [], alreadyDeleting: row?.already ?? [] };
    },

    /** Re-queues cleanup that gave up (e.g. disk errors) for this event's deleting photos. */
    async retryFailedCleanup(eventId: string, now: Date): Promise<number> {
      const rows = await sql`
        update jobs j set state = 'queued', attempts = 0, run_after = ${now}, last_error = null,
          locked_at = null, locked_by = null, updated_at = now()
        from media m
        where j.kind = ${CLEANUP_JOB} and j.subject_id = m.id and j.state = 'failed'
          and m.event_id = ${eventId} and m.state = 'deleting'
        returning j.id`;
      return rows.length;
    },

    /** Final step of deletion, only after storage removal was verified. Scrubs the tombstone. */
    markDeleted(id: string, now: Date): Promise<boolean> {
      return sql.begin(async (tx) => {
        await tx`delete from media_derivatives where media_id = ${id}`;
        const rows = await tx`
          update media set state = 'deleted', deleted_at = ${now}, original_name = '', sha256 = null,
            favorited_at = null, hidden_at = null
          where id = ${id} and state = 'deleting'
          returning id`;
        return rows.length > 0;
      });
    },

    /** Read for guests (future sharing). Goes through the guest_visible_media view only. */
    async listGuestVisible(eventId: string): Promise<string[]> {
      const rows = await sql<{ id: string }[]>`
        select id from guest_visible_media where event_id = ${eventId} order by verified_at desc, id desc`;
      return rows.map((row) => row.id);
    },

    async getDerivative(mediaId: string, kind: DerivativeKind): Promise<StoredDerivative | null> {
      const [row] = await sql<DerivativeRow[]>`select * from media_derivatives where media_id = ${mediaId} and kind = ${kind}`;
      return row
        ? {
            kind: row.kind,
            storageKey: row.storage_key,
            contentType: row.content_type,
            width: row.width,
            height: row.height,
            bytes: row.bytes,
          }
        : null;
    },

    async derivativeKeys(mediaId: string): Promise<string[]> {
      const rows = await sql<{ storage_key: string }[]>`select storage_key from media_derivatives where media_id = ${mediaId}`;
      return rows.map((row) => row.storage_key);
    },

    /**
     * Records derivatives only if the photo is still verified, under a row lock that serializes
     * with deletion. False means it was deleted meanwhile: the caller must remove what it wrote.
     */
    saveDerivatives(mediaId: string, derivatives: readonly StoredDerivative[]): Promise<boolean> {
      return sql.begin(async (tx) => {
        const [media] = await tx<{ state: MediaState }[]>`select state from media where id = ${mediaId} for update`;
        if (media?.state !== "verified") return false;
        for (const d of derivatives) {
          await tx`
            insert into media_derivatives (media_id, kind, storage_key, content_type, width, height, bytes)
            values (${mediaId}, ${d.kind}, ${d.storageKey}, ${d.contentType}, ${d.width}, ${d.height}, ${d.bytes})
            on conflict (media_id, kind) do update set
              storage_key = excluded.storage_key, content_type = excluded.content_type,
              width = excluded.width, height = excluded.height, bytes = excluded.bytes, created_at = now()`;
        }
        await tx`update media set derivatives_status = 'ready' where id = ${mediaId}`;
        return true;
      });
    },

    async setDerivativesStatus(mediaId: string, status: Exclude<DerivativesStatus, "ready">): Promise<void> {
      await sql`update media set derivatives_status = ${status} where id = ${mediaId} and state = 'verified'`;
    },

    /** Host-triggered retry of a failed/unsupported preview. False when nothing was retryable. */
    requeueDerivatives(mediaId: string, now: Date): Promise<boolean> {
      return sql.begin(async (tx) => {
        const [media] = await tx`
          update media set derivatives_status = 'pending'
          where id = ${mediaId} and state = 'verified' and derivatives_status in ('failed', 'unsupported')
          returning id`;
        if (!media) return false;
        await tx`
          insert into jobs (kind, subject_id, run_after) values (${DERIVATIVES_JOB}, ${mediaId}, ${now})
          on conflict (kind, subject_id) do update set
            state = 'queued', attempts = 0, run_after = excluded.run_after, last_error = null,
            locked_at = null, locked_by = null, updated_at = now()`;
        return true;
      });
    },

    /** Re-queues every failed (not unsupported) preview of an event. */
    async retryFailedPreviews(eventId: string, now: Date): Promise<number> {
      const rows = await sql`
        with target as (
          update media set derivatives_status = 'pending'
          where event_id = ${eventId} and state = 'verified' and derivatives_status = 'failed'
          returning id
        )
        insert into jobs (kind, subject_id, run_after)
        select ${DERIVATIVES_JOB}, id, ${now} from target
        on conflict (kind, subject_id) do update set
          state = 'queued', attempts = 0, run_after = excluded.run_after, last_error = null,
          locked_at = null, locked_by = null, updated_at = now()
        returning subject_id`;
      return rows.length;
    },

    /** True while a job for this subject is running under a still-valid lease. */
    async isJobRunning(kind: string, subjectId: string, leaseStartedAfter: Date): Promise<boolean> {
      const [row] = await sql`
        select 1 from jobs
        where kind = ${kind} and subject_id = ${subjectId} and state = 'running' and locked_at > ${leaseStartedAfter}`;
      return Boolean(row);
    },

    /**
     * Pending uploads past their finalize deadline were never confirmed to the guest:
     * mark them rejected and return their keys so the caller can delete any stored bytes.
     */
    async expireAbandonedUploads(deadline: Date, limit: number): Promise<Array<{ id: string; storageKey: string }>> {
      const rows = await sql<{ id: string; storage_key: string }[]>`
        update media set state = 'rejected', reject_reason = 'upload_expired'
        where id in (
          select id from media where state = 'pending' and upload_expires_at < ${deadline}
          order by upload_expires_at limit ${limit}
          for update skip locked)
        returning id, storage_key`;
      return rows.map((row) => ({ id: row.id, storageKey: row.storage_key }));
    },

    /** States of the given media ids (for storage reconciliation). Missing ids are absent from the map. */
    async statesOf(ids: readonly string[]): Promise<Map<string, MediaState>> {
      if (ids.length === 0) return new Map();
      const rows = await sql<{ id: string; state: MediaState }[]>`select id, state from media where id in ${sql(ids)}`;
      return new Map(rows.map((row) => [row.id, row.state]));
    },

    async stats(eventId: string, now: Date): Promise<EventMediaStats> {
      const [row] = await sql<
        {
          verified_count: number;
          verified_bytes: number;
          last_verified_at: Date | null;
          in_progress: number;
          previews_pending: number;
        }[]
      >`
        select count(*) filter (where state = 'verified')::int as verified_count,
               coalesce(sum(bytes) filter (where state = 'verified'), 0)::float8 as verified_bytes,
               max(verified_at) filter (where state = 'verified') as last_verified_at,
               count(*) filter (where state = 'pending' and upload_expires_at > ${now})::int as in_progress,
               count(*) filter (where state = 'verified' and derivatives_status = 'pending')::int as previews_pending
        from media where event_id = ${eventId}`;
      return {
        verifiedCount: row?.verified_count ?? 0,
        verifiedBytes: row?.verified_bytes ?? 0,
        lastVerifiedAt: row?.last_verified_at?.toISOString() ?? null,
        inProgress: row?.in_progress ?? 0,
        previewsPending: row?.previews_pending ?? 0,
      };
    },

    /** Gallery order is newest first; `position` is 1-based in that order. */
    async neighbors(eventId: string, mediaId: string): Promise<Neighbors | null> {
      const [row] = await sql<{ newer_id: string | null; older_id: string | null; newer_count: number; total: number }[]>`
        with cur as (
          select verified_at, id from media where id = ${mediaId} and event_id = ${eventId} and state = 'verified'
        )
        select
          (select m.id from media m, cur where m.event_id = ${eventId} and m.state = 'verified'
             and (m.verified_at, m.id) > (cur.verified_at, cur.id) order by m.verified_at, m.id limit 1) as newer_id,
          (select m.id from media m, cur where m.event_id = ${eventId} and m.state = 'verified'
             and (m.verified_at, m.id) < (cur.verified_at, cur.id) order by m.verified_at desc, m.id desc limit 1) as older_id,
          (select count(*)::int from media m, cur where m.event_id = ${eventId} and m.state = 'verified'
             and (m.verified_at, m.id) > (cur.verified_at, cur.id)) as newer_count,
          (select count(*)::int from media m where m.event_id = ${eventId} and m.state = 'verified') as total
        from cur`;
      if (!row) return null;
      return { newerId: row.newer_id, olderId: row.older_id, position: row.newer_count + 1, total: row.total };
    },
  };
}

export type MediaRepository = ReturnType<typeof createMediaRepository>;
