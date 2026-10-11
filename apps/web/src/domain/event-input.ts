import { isTimeZone, zonedToUtc, type IndonesianTimeZone } from "./time-zones.ts";

/** Validation for host-submitted event forms. Messages are host-facing Indonesian copy. */

export type EventDetails = {
  partnerOne: string;
  partnerTwo: string;
  /** YYYY-MM-DD */
  eventDate: string;
  timeZone: IndonesianTimeZone;
  venue: string | null;
};

export type UploadSettings = {
  uploadsEnabled: boolean;
  uploadsOpenAt: string | null;
  uploadsCloseAt: string | null;
};

export type FieldErrors<K extends string> = Partial<Record<K, string>>;
export type Parsed<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };

type Input = Record<string, string | undefined>;

const NAME_MAX = 60;
const VENUE_MAX = 120;

function clean(value: string | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  const year = date.getUTCFullYear();
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && year >= 2000 && year <= 2100;
}

export function parseEventDetails(input: Input): Parsed<EventDetails, keyof EventDetails> {
  const errors: FieldErrors<keyof EventDetails> = {};
  const partnerOne = clean(input.partnerOne);
  const partnerTwo = clean(input.partnerTwo);
  const eventDate = clean(input.eventDate);
  const timeZone = clean(input.timeZone);
  const venue = clean(input.venue);

  if (!partnerOne) errors.partnerOne = "Isi nama mempelai pertama.";
  else if (partnerOne.length > NAME_MAX) errors.partnerOne = `Maksimal ${NAME_MAX} karakter.`;
  if (!partnerTwo) errors.partnerTwo = "Isi nama mempelai kedua.";
  else if (partnerTwo.length > NAME_MAX) errors.partnerTwo = `Maksimal ${NAME_MAX} karakter.`;
  if (!isCalendarDate(eventDate)) errors.eventDate = "Pilih tanggal acara.";
  if (!isTimeZone(timeZone)) errors.timeZone = "Pilih zona waktu acara.";
  if (venue.length > VENUE_MAX) errors.venue = `Maksimal ${VENUE_MAX} karakter.`;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { partnerOne, partnerTwo, eventDate, timeZone: timeZone as IndonesianTimeZone, venue: venue || null },
  };
}

export function parseUploadSettings(
  input: Input,
  timeZone: IndonesianTimeZone,
): Parsed<UploadSettings, "uploadsOpenAt" | "uploadsCloseAt"> {
  const errors: FieldErrors<"uploadsOpenAt" | "uploadsCloseAt"> = {};
  const opens = clean(input.uploadsOpenAt);
  const closes = clean(input.uploadsCloseAt);
  const openAt = opens ? zonedToUtc(opens, timeZone) : null;
  const closeAt = closes ? zonedToUtc(closes, timeZone) : null;

  if (opens && !openAt) errors.uploadsOpenAt = "Tanggal dan jam tidak valid.";
  if (closes && !closeAt) errors.uploadsCloseAt = "Tanggal dan jam tidak valid.";
  if (openAt && closeAt && closeAt <= openAt) errors.uploadsCloseAt = "Waktu tutup harus setelah waktu buka.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      uploadsEnabled: input.uploadsEnabled === "on",
      uploadsOpenAt: openAt?.toISOString() ?? null,
      uploadsCloseAt: closeAt?.toISOString() ?? null,
    },
  };
}
