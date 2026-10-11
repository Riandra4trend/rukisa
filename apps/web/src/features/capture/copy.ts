import { UPLOAD_LIMITS } from "@/domain/upload-policy";
import { formatBytes } from "@/lib/format";
import type { ClientErrorCode, QueueItem, QueueSummary, SkipReason } from "./upload-queue";

/** Guest-facing Indonesian copy. Plain and specific when something goes wrong. */

const MAX_MB = UPLOAD_LIMITS.maxFileBytes / (1024 * 1024);

export const ERROR_SHORT: Record<ClientErrorCode, string> = {
  network: "Koneksi terputus",
  stalled: "Sinyal terlalu lemah",
  server: "Server sedang bermasalah",
  storage_error: "Server sedang bermasalah",
  object_missing: "File belum sampai",
  object_exists: "File sudah ada",
  upload_expired: "Waktu kirim habis",
  upload_not_found: "Sesi kirim tidak ditemukan",
  size_mismatch: "File tidak terkirim utuh",
  signature_mismatch: "Bukan file foto yang didukung",
  unsupported_type: "Format tidak didukung",
  file_too_large: `Lebih dari ${MAX_MB} MB`,
  empty_file: "File kosong",
  quota_exceeded: "Album sudah penuh",
  uploads_closed: "Pengiriman sudah ditutup",
  uploads_not_open: "Pengiriman belum dibuka",
  event_not_found: "Acara tidak ditemukan",
  invalid_request: "Permintaan tidak valid",
};

/** Problems that apply to the whole event rather than one photo. */
const EVENT_LEVEL: Partial<Record<ClientErrorCode, string>> = {
  quota_exceeded: "Album acara ini sudah mencapai batas. Kabari pasangan atau panitia.",
  uploads_closed: "Pengiriman foto untuk acara ini sudah ditutup.",
  uploads_not_open: "Pengiriman foto belum dibuka. Silakan coba lagi saat acara dimulai.",
  event_not_found: "Tautan acara ini tidak lagi berlaku. Pindai ulang kode QR di meja.",
};

export const SKIP_TEXT: Record<SkipReason, string> = {
  unsupported_type: "bukan foto (JPEG, PNG, WebP atau HEIC)",
  file_too_large: `lebih dari ${MAX_MB} MB`,
  empty_file: "file kosong",
  duplicate: "sudah dipilih",
  batch_limit: `melebihi ${UPLOAD_LIMITS.maxFilesPerBatch} foto sekali kirim`,
};

const OFFLINE = "Koneksi internet terputus. Fotomu tetap di sini dan bisa dikirim lagi setelah tersambung.";

export function statusCopy(
  summary: QueueSummary,
  items: readonly QueueItem[],
  partners: string,
  online: boolean,
): { title: string; detail: string } {
  const eventProblem = items
    .map((item) => (item.status === "failed" && item.error ? EVENT_LEVEL[item.error.code] : undefined))
    .find(Boolean);
  const offline = online ? undefined : OFFLINE;

  switch (summary.phase) {
    case "empty":
      return { title: "", detail: "" };
    case "selecting":
      return {
        title: `${summary.selected + summary.retryable} foto siap dikirim`,
        detail: offline ?? `Total ${formatBytes(summary.pendingBytes)}. Ketuk × untuk membatalkan pilihan.`,
      };
    case "uploading":
      return {
        title: `Mengirim ${summary.total} foto`,
        detail: offline ?? "Setiap foto diperiksa server dulu sebelum ditandai tersimpan.",
      };
    case "completed":
      return {
        title: `${summary.done} foto berhasil disimpan`,
        detail: `Terima kasih sudah berbagi. Hanya ${partners} yang bisa melihatnya.`,
      };
    case "partial":
      return {
        title: `${summary.done} foto tersimpan. ${summary.failed} belum berhasil`,
        detail:
          eventProblem ??
          offline ??
          (summary.retryable > 0
            ? "Foto yang belum terkirim masih ada di sini. Coba kirim lagi."
            : "Foto yang belum berhasil tidak bisa dikirim. Lihat keterangannya di bawah."),
      };
    case "failed":
      return {
        title: summary.failed === 1 ? "Foto belum terkirim" : `${summary.failed} foto belum terkirim`,
        detail:
          eventProblem ??
          offline ??
          (summary.retryable > 0
            ? "Koneksi sepertinya terputus. Fotomu masih ada di halaman ini, jadi bisa dikirim lagi."
            : "File ini tidak bisa dikirim. Lihat keterangannya di bawah."),
      };
  }
}
