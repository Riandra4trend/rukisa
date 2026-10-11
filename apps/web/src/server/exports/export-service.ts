import type { ObjectStorage } from "../storage/types.ts";
import { archiveFileName, type ExportScope } from "./export-names.ts";
import type { ExportFailure, ExportRecord, ExportRepository, ExportState } from "./export-repository.ts";

/** What the dashboard sees of an export: no storage keys or paths, ever. */
export type ExportSummary = {
  id: string;
  scope: ExportScope;
  state: ExportState;
  photoCount: number | null;
  processedCount: number;
  archiveBytes: number | null;
  failureReason: ExportFailure | null;
  createdAt: string;
  completedAt: string | null;
  expiresAt: string | null;
  /** Set only while the archive can be downloaded. */
  downloadUrl: string | null;
};

export type ExportOption = { scope: ExportScope; eligibleCount: number; eligibleBytes: number; latest: ExportSummary | null };

export type DownloadResult =
  | { ok: true; status: 200 | 206; headers: Record<string, string>; body: ReadableStream<Uint8Array> }
  | { ok: false; status: 404 | 410 | 416; headers?: Record<string, string>; state?: ExportState };

export const EXPORT_SCOPES: readonly ExportScope[] = ["all", "favorites"];

export const isExportScope = (value: unknown): value is ExportScope => value === "all" || value === "favorites";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Route parameter check: anything else is "not found" without reaching the database. */
export const isExportId = (value: string) => UUID.test(value);

const downloadPath = (eventId: string, exportId: string) => `/api/host/events/${eventId}/exports/${exportId}/download`;

/**
 * Parses a single `bytes=` range. Null = serve the whole archive (no/ignored header);
 * "unsatisfiable" = 416. Multiple ranges are ignored (allowed by RFC 9110).
 */
export function parseRange(header: string | null, size: number): { start: number; end: number } | null | "unsatisfiable" {
  const match = header?.trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return null;
  let start: number;
  let end: number;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (suffix === 0) return "unsatisfiable";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    if (start >= size || end < start) return "unsatisfiable";
  }
  return { start, end };
}

export function createExportService(deps: { exports: ExportRepository; storage: ObjectStorage; now?: () => Date }) {
  const now = deps.now ?? (() => new Date());

  function summarize(record: ExportRecord, at: Date): ExportSummary {
    // The expiry task runs every few minutes; never show a past-expiry archive as downloadable.
    const expired = record.state === "ready" && record.expiresAt !== null && new Date(record.expiresAt) <= at;
    const state = expired ? "expired" : record.state;
    return {
      id: record.id,
      scope: record.scope,
      state,
      photoCount: record.photoCount,
      processedCount: record.processedCount,
      archiveBytes: record.archiveBytes,
      failureReason: record.failureReason,
      createdAt: record.createdAt,
      completedAt: record.completedAt,
      expiresAt: record.expiresAt,
      downloadUrl: state === "ready" ? downloadPath(record.eventId, record.id) : null,
    };
  }

  return {
    summarize: (record: ExportRecord) => summarize(record, now()),

    /** Queues an export (or returns the one already preparing / still valid). The caller authorized the event. */
    async request(
      eventId: string,
      hostId: string,
      scope: unknown,
    ): Promise<{ ok: true; created: boolean; export: ExportSummary } | { ok: false; status: 400 | 409; error: string }> {
      if (!isExportScope(scope)) return { ok: false, status: 400, error: "invalid_scope" };
      const at = now();
      const result = await deps.exports.request(eventId, hostId, scope, at);
      if (!result) return { ok: false, status: 409, error: "nothing_to_export" };
      return { ok: true, created: !result.reused, export: summarize(result.record, at) };
    },

    /** Both export options of an event with their latest export, for the dashboard. */
    async options(eventId: string): Promise<ExportOption[]> {
      const at = now();
      const latest = await deps.exports.latest(eventId);
      return Promise.all(
        EXPORT_SCOPES.map(async (scope) => {
          const eligible = await deps.exports.eligible(eventId, scope);
          const record = latest[scope];
          return { scope, eligibleCount: eligible.count, eligibleBytes: eligible.bytes, latest: record ? summarize(record, at) : null };
        }),
      );
    },

    async get(eventId: string, exportId: string): Promise<ExportSummary | null> {
      const record = await deps.exports.getForEvent(eventId, exportId);
      return record ? summarize(record, now()) : null;
    },

    /**
     * Streams a ready archive (optionally one byte range) after re-checking, on every request,
     * that it belongs to this event, has not expired, and that no photo inside has been deleted.
     */
    async openDownload(
      eventId: string,
      exportId: string,
      headers: { range: string | null; ifRange: string | null },
    ): Promise<DownloadResult> {
      const at = now();
      const record = await deps.exports.getForEvent(eventId, exportId);
      if (!record) return { ok: false, status: 404 };
      if (record.state !== "ready") return { ok: false, status: 410, state: record.state };
      if (record.expiresAt && new Date(record.expiresAt) <= at) {
        await deps.exports.expireDue(at);
        return { ok: false, status: 410, state: "expired" };
      }
      if (await deps.exports.invalidateIfChanged(record.id, at)) return { ok: false, status: 410, state: "invalidated" };

      const size = record.archiveBytes!;
      const etag = `"${record.id}-${size}"`;
      const ranged = headers.ifRange === null || headers.ifRange === etag ? parseRange(headers.range, size) : null;
      if (ranged === "unsatisfiable") return { ok: false, status: 416, headers: { "Content-Range": `bytes */${size}` } };

      const key = record.archiveKey!;
      const object = (await deps.storage.stat(key))?.size === size ? await deps.storage.openRead(key, ranged ?? undefined) : null;
      if (!object) {
        // The stored archive is gone or altered: never serve it; the host can prepare a new one.
        await deps.exports.markArchiveBroken(record.id, "Archive missing or changed in storage", at);
        return { ok: false, status: 410, state: "failed" };
      }

      const event = await deps.exports.eventInfo(eventId);
      const fileName = archiveFileName(event?.partners ?? ["Rukisa", "foto"], record.scope, event?.eventDate ?? "");
      const common: Record<string, string> = {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Accept-Ranges": "bytes",
        ETag: etag,
      };
      if (ranged) {
        return {
          ok: true,
          status: 206,
          body: object.body,
          headers: {
            ...common,
            "Content-Length": String(ranged.end - ranged.start + 1),
            "Content-Range": `bytes ${ranged.start}-${ranged.end}/${size}`,
          },
        };
      }
      return { ok: true, status: 200, body: object.body, headers: { ...common, "Content-Length": String(size) } };
    },
  };
}

export type ExportService = ReturnType<typeof createExportService>;
