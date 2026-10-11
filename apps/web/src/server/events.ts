import { getRandomValues } from "node:crypto";
import { CAPTURE_CODE_PATTERN, generateCaptureCode } from "../domain/capture-code.ts";
import type { EventDetails, UploadSettings } from "../domain/event-input.ts";
import type { IndonesianTimeZone } from "../domain/time-zones.ts";
import { UPLOAD_LIMITS, type UploadWindow } from "../domain/upload-policy.ts";
import type { Sql } from "./db/client.ts";

export type EventRecord = UploadWindow & {
  id: string;
  hostId: string;
  /** Communal QR path segment. A rotatable contribute-only capability, never read access. */
  captureCode: string;
  partnerNames: readonly [string, string];
  /** YYYY-MM-DD in the event's time zone. */
  eventDate: string;
  timeZone: IndonesianTimeZone;
  venue: string | null;
  /** Event quota: verified + in-flight uploads. Initial test value. */
  maxPhotos: number;
  createdAt: string;
  updatedAt: string;
};

export type EventSummary = EventRecord & { photoCount: number; photoBytes: number; lastPhotoAt: string | null };

type EventRow = {
  id: string;
  host_id: string;
  capture_code: string;
  partner_one: string;
  partner_two: string;
  event_date: Date;
  time_zone: IndonesianTimeZone;
  venue: string | null;
  uploads_enabled: boolean;
  uploads_open_at: Date | null;
  uploads_close_at: Date | null;
  max_photos: number;
  created_at: Date;
  updated_at: Date;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isUuid = (value: string) => UUID.test(value);

function toEvent(row: EventRow): EventRecord {
  return {
    id: row.id,
    hostId: row.host_id,
    captureCode: row.capture_code,
    partnerNames: [row.partner_one, row.partner_two],
    // `date` columns arrive as UTC midnight, so the ISO date part is the stored calendar date.
    eventDate: row.event_date.toISOString().slice(0, 10),
    timeZone: row.time_zone,
    venue: row.venue,
    uploadsEnabled: row.uploads_enabled,
    uploadsOpenAt: row.uploads_open_at?.toISOString() ?? null,
    uploadsCloseAt: row.uploads_close_at?.toISOString() ?? null,
    maxPhotos: row.max_photos,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function isUniqueViolation(error: unknown, constraint: string): boolean {
  const e = error as { code?: unknown; constraint_name?: unknown };
  return e?.code === "23505" && e.constraint_name === constraint;
}

/** Every read and write for hosts is scoped by host id: no event is reachable by id alone. */
export function createEventRepository(sql: Sql, random: (bytes: Uint8Array) => Uint8Array = getRandomValues) {
  const newCode = (details: Pick<EventDetails, "partnerOne" | "partnerTwo">) =>
    generateCaptureCode(details.partnerOne, details.partnerTwo, random(new Uint8Array(8)));

  /** Retries on the (astronomically rare) capture-code collision. */
  async function withFreshCode<T>(details: Pick<EventDetails, "partnerOne" | "partnerTwo">, write: (code: string) => Promise<T>) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await write(newCode(details));
      } catch (error) {
        if (attempt >= 5 || !isUniqueViolation(error, "events_capture_code_key")) throw error;
      }
    }
  }

  async function findForHost(hostId: string, eventId: string): Promise<EventRecord | null> {
    if (!isUuid(eventId)) return null;
    const [row] = await sql<EventRow[]>`select * from events where id = ${eventId} and host_id = ${hostId}`;
    return row ? toEvent(row) : null;
  }

  return {
    findForHost,

    async findByCaptureCode(code: string): Promise<EventRecord | null> {
      if (!CAPTURE_CODE_PATTERN.test(code)) return null;
      const [row] = await sql<EventRow[]>`select * from events where capture_code = ${code}`;
      return row ? toEvent(row) : null;
    },

    async listForHost(hostId: string): Promise<EventSummary[]> {
      const rows = await sql<Array<EventRow & { photo_count: number; photo_bytes: number; last_photo_at: Date | null }>>`
        select e.*, s.photo_count, s.photo_bytes, s.last_photo_at
        from events e
        cross join lateral (
          select count(*)::int as photo_count,
                 coalesce(sum(m.bytes), 0)::float8 as photo_bytes,
                 max(m.verified_at) as last_photo_at
          from media m
          where m.event_id = e.id and m.state = 'verified'
        ) s
        where e.host_id = ${hostId}
        order by e.event_date desc, e.created_at desc`;
      return rows.map((row) => ({
        ...toEvent(row),
        photoCount: row.photo_count,
        photoBytes: row.photo_bytes,
        lastPhotoAt: row.last_photo_at?.toISOString() ?? null,
      }));
    },

    create(hostId: string, details: EventDetails): Promise<EventRecord> {
      return withFreshCode(details, async (code) => {
        const [row] = await sql<EventRow[]>`
          insert into events (host_id, capture_code, partner_one, partner_two, event_date, time_zone, venue, max_photos)
          values (${hostId}, ${code}, ${details.partnerOne}, ${details.partnerTwo}, ${details.eventDate},
                  ${details.timeZone}, ${details.venue}, ${UPLOAD_LIMITS.defaultEventCapacity})
          returning *`;
        return toEvent(row!);
      });
    },

    async updateDetails(hostId: string, eventId: string, details: EventDetails): Promise<EventRecord | null> {
      if (!isUuid(eventId)) return null;
      const [row] = await sql<EventRow[]>`
        update events set
          partner_one = ${details.partnerOne}, partner_two = ${details.partnerTwo},
          event_date = ${details.eventDate}, time_zone = ${details.timeZone}, venue = ${details.venue},
          updated_at = now()
        where id = ${eventId} and host_id = ${hostId}
        returning *`;
      return row ? toEvent(row) : null;
    },

    async updateUploadSettings(hostId: string, eventId: string, settings: UploadSettings): Promise<EventRecord | null> {
      if (!isUuid(eventId)) return null;
      const [row] = await sql<EventRow[]>`
        update events set
          uploads_enabled = ${settings.uploadsEnabled},
          uploads_open_at = ${settings.uploadsOpenAt}, uploads_close_at = ${settings.uploadsCloseAt},
          updated_at = now()
        where id = ${eventId} and host_id = ${hostId}
        returning *`;
      return row ? toEvent(row) : null;
    },

    /** Replaces the communal link. The old link (and any printed QR) stops working immediately. */
    async rotateCaptureCode(hostId: string, eventId: string): Promise<EventRecord | null> {
      const event = await findForHost(hostId, eventId);
      if (!event) return null;
      const [partnerOne, partnerTwo] = event.partnerNames;
      return withFreshCode({ partnerOne, partnerTwo }, async (code) => {
        const [row] = await sql<EventRow[]>`
          update events set capture_code = ${code}, updated_at = now()
          where id = ${eventId} and host_id = ${hostId}
          returning *`;
        return row ? toEvent(row) : null;
      });
    },
  };
}

export type EventRepository = ReturnType<typeof createEventRepository>;

export function formatEventDate(event: Pick<EventRecord, "eventDate">): string {
  // Noon UTC keeps the calendar date stable whatever the server's time zone.
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${event.eventDate}T12:00:00Z`));
}
