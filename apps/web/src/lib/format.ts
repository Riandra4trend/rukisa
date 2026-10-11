import { TIME_ZONES, type IndonesianTimeZone } from "@/domain/time-zones";

const sizeFormat = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

/** "14 Nov 19.42": compact enough for a gallery tile caption. */
export function formatShortDateTime(iso: string, zone: IndonesianTimeZone): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: zone,
  }).format(new Date(iso));
}

/** "14 Nov 2026, 19.42 WIB" in the event's own zone. */
export function formatDateTime(iso: string, zone: IndonesianTimeZone): string {
  const text = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: zone }).format(
    new Date(iso),
  );
  return `${text} ${TIME_ZONES[zone].label}`;
}

/** "3,2 MB" / "840 KB" / "2,4 GB" in Indonesian number formatting. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${sizeFormat.format(Math.max(1, bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${sizeFormat.format(bytes / (1024 * 1024))} MB`;
  return `${sizeFormat.format(bytes / (1024 * 1024 * 1024))} GB`;
}
