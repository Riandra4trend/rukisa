import type { GalleryFilter, SelectableMedia } from "@/server/db/media-repository";
import type { BulkAction, BulkResult } from "@/server/media-service";

/** Browser-side calls to the host media API, plus honest Indonesian result copy. */

export type ActionOutcome =
  | { ok: true; result: Pick<BulkResult, "succeeded" | "skipped" | "failed"> }
  | { ok: false; reason: "network" | "session" | "server" };

export async function sendMediaAction(eventId: string, action: BulkAction, ids: string[]): Promise<ActionOutcome> {
  try {
    const response = await fetch(`/api/host/events/${eventId}/media/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ids }),
    });
    if (response.status === 401) return { ok: false, reason: "session" };
    if (!response.ok) return { ok: false, reason: "server" };
    return { ok: true, result: (await response.json()) as BulkResult };
  } catch {
    return { ok: false, reason: "network" };
  }
}

export async function sendEventAction(eventId: string, action: "retry-cleanup" | "retry-previews"): Promise<number | null> {
  try {
    const response = await fetch(`/api/host/events/${eventId}/media/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    return response.ok ? ((await response.json()) as { requeued: number }).requeued : null;
  } catch {
    return null;
  }
}

export async function fetchSelection(eventId: string, filter: GalleryFilter): Promise<SelectableMedia[] | null> {
  try {
    const response = await fetch(`/api/host/events/${eventId}/media/selection?filter=${filter}`, { cache: "no-store" });
    return response.ok ? ((await response.json()) as { items: SelectableMedia[] }).items : null;
  } catch {
    return null;
  }
}

const DONE: Record<BulkAction, (n: number) => string> = {
  favorite: (n) => `${n} foto ditandai favorit.`,
  unfavorite: (n) => `${n} foto dihapus dari favorit.`,
  hide: (n) => `${n} foto disembunyikan. Foto tetap tersimpan dan hanya terlihat oleh kalian.`,
  unhide: (n) => `${n} foto ditampilkan lagi.`,
  delete: (n) =>
    `${n} foto dihapus dari galeri. File asli dan pratinjaunya sedang dibersihkan dari penyimpanan.`,
};

export type OutcomeMessage = { tone: "ok" | "partial" | "error"; text: string };

export function describeOutcome(action: BulkAction, outcome: ActionOutcome): OutcomeMessage {
  if (!outcome.ok) {
    return {
      tone: "error",
      text:
        outcome.reason === "session"
          ? "Sesi sudah berakhir. Masuk lagi untuk melanjutkan; belum ada yang berubah."
          : "Perubahan belum tersimpan. Periksa koneksi, lalu coba lagi.",
    };
  }
  const { succeeded, skipped, failed } = outcome.result;
  const parts: string[] = [];
  if (succeeded.length) parts.push(DONE[action](succeeded.length));
  if (skipped.length) parts.push(`${skipped.length} foto sudah dalam proses penghapusan.`);
  if (failed.length) {
    parts.push(`${failed.length} foto tidak bisa diubah karena sudah dihapus atau tidak ditemukan di acara ini.`);
  }
  const tone = failed.length === 0 ? "ok" : succeeded.length + skipped.length > 0 ? "partial" : "error";
  return { tone, text: parts.join(" ") };
}
