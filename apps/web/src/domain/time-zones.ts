/** Indonesian time zones. All use fixed offsets (no daylight saving), so conversion needs no tz database. */
export const TIME_ZONES = {
  "Asia/Jakarta": { label: "WIB", offsetMinutes: 7 * 60 },
  "Asia/Makassar": { label: "WITA", offsetMinutes: 8 * 60 },
  "Asia/Jayapura": { label: "WIT", offsetMinutes: 9 * 60 },
} as const;

export type IndonesianTimeZone = keyof typeof TIME_ZONES;

export const DEFAULT_TIME_ZONE: IndonesianTimeZone = "Asia/Jakarta";

export function isTimeZone(value: string): value is IndonesianTimeZone {
  return Object.hasOwn(TIME_ZONES, value);
}

const LOCAL_DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Wall-clock "YYYY-MM-DDTHH:mm" (as from <input type="datetime-local">) in `zone`, to an instant. */
export function zonedToUtc(local: string, zone: IndonesianTimeZone): Date | null {
  const match = LOCAL_DATETIME.exec(local);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
  const instant = new Date(Date.UTC(year, month - 1, day, hour, minute) - TIME_ZONES[zone].offsetMinutes * 60_000);
  // Reject impossible dates (e.g. 31 February) that Date.UTC silently rolls over.
  return utcToZoned(instant, zone) === local ? instant : null;
}

/** Instant to wall-clock "YYYY-MM-DDTHH:mm" in `zone`, suitable for <input type="datetime-local">. */
export function utcToZoned(instant: Date, zone: IndonesianTimeZone): string {
  return new Date(instant.getTime() + TIME_ZONES[zone].offsetMinutes * 60_000).toISOString().slice(0, 16);
}
