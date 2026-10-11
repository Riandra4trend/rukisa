import type { UploadErrorCode } from "../../domain/errors.ts";
import type { MediaType } from "../../domain/upload-policy.ts";
import type { Sql } from "./client.ts";

export type MediaState = "pending" | "verified" | "rejected";
/** Display derivatives of a verified original. null while the upload is not verified. */
export type DerivativesStatus = "pending" | "ready" | "unsupported" | "failed";
export type DerivativeKind = "thumb" | "preview";

export const DERIVATIVES_JOB = "media.derivatives";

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
};

type DerivativeRow = {
  kind: DerivativeKind;
  storage_key: string;
  content_type: string;
  width: number;
  height: number;
  bytes: number;
};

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
    verifiedAt: row.verified_at?.toISOString() ?? null,
    derivativesStatus: row.derivatives_status,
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
    verified_at: record.verifiedAt ? new Date(record.verifiedAt) : null,
    derivatives_status: record.derivativesStatus,
  };
}

/**
 * PostgreSQL media store. State changes are conditional on `state = 'pending'`,
 * so concurrent finalize calls (even across processes) verify a row at most once.
 */
export function createMediaRepository(sql: Sql) {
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

    async listVerified(eventId: string, page: { limit: number; offset: number }): Promise<GalleryMedia[]> {
      const rows = await sql<Array<MediaRow & { thumb_width: number | null; thumb_height: number | null }>>`
        select m.*, d.width as thumb_width, d.height as thumb_height
        from media m
        left join media_derivatives d on d.media_id = m.id and d.kind = 'thumb'
        where m.event_id = ${eventId} and m.state = 'verified'
        order by m.verified_at desc, m.id desc
        limit ${page.limit} offset ${page.offset}`;
      return rows.map((row) => ({
        ...toRecord(row),
        thumb: row.thumb_width && row.thumb_height ? { width: row.thumb_width, height: row.thumb_height } : null,
      }));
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

    /** Idempotent: a re-run replaces the rows (same keys) and marks the media ready. */
    saveDerivatives(mediaId: string, derivatives: readonly StoredDerivative[]): Promise<void> {
      return sql.begin(async (tx) => {
        for (const d of derivatives) {
          await tx`
            insert into media_derivatives (media_id, kind, storage_key, content_type, width, height, bytes)
            values (${mediaId}, ${d.kind}, ${d.storageKey}, ${d.contentType}, ${d.width}, ${d.height}, ${d.bytes})
            on conflict (media_id, kind) do update set
              storage_key = excluded.storage_key, content_type = excluded.content_type,
              width = excluded.width, height = excluded.height, bytes = excluded.bytes, created_at = now()`;
        }
        await tx`update media set derivatives_status = 'ready' where id = ${mediaId} and state = 'verified'`;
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
               max(verified_at) as last_verified_at,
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
