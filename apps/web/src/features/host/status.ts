import { uploadWindowState } from "@/domain/upload-policy";
import { formatDateTime } from "@/lib/format";
import type { EventRecord } from "@/server/events";

export type UploadStatus = { tone: "open" | "closed" | "waiting"; label: string; detail: string };

/** Host-facing summary of whether guests can send photos right now. */
export function uploadStatus(event: EventRecord, now: Date = new Date()): UploadStatus {
  switch (uploadWindowState(event, now)) {
    case "open":
      return {
        tone: "open",
        label: "Menerima foto",
        detail: event.uploadsCloseAt
          ? `Ditutup otomatis ${formatDateTime(event.uploadsCloseAt, event.timeZone)}.`
          : "Tamu bisa mengirim foto kapan saja lewat tautan ini.",
      };
    case "paused":
      return { tone: "closed", label: "Ditutup sementara", detail: "Tamu belum bisa mengirim foto sampai kalian membukanya lagi." };
    case "not_open":
      return {
        tone: "waiting",
        label: "Belum dibuka",
        detail: `Dibuka ${formatDateTime(event.uploadsOpenAt!, event.timeZone)}.`,
      };
    case "closed":
      return {
        tone: "closed",
        label: "Sudah ditutup",
        detail: `Ditutup sejak ${formatDateTime(event.uploadsCloseAt!, event.timeZone)}.`,
      };
  }
}
