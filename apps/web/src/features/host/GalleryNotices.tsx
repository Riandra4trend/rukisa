"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { GalleryCounts } from "@/server/db/media-repository";
import styles from "./dashboard.module.css";
import { sendEventAction } from "./media-actions-client";

/**
 * Background work the host should know about. Deletion is only called "permanent" once the
 * storage cleanup was verified; failed cleanup is shown with a retry, never hidden.
 */
export function GalleryNotices({ eventId, counts }: { eventId: string; counts: GalleryCounts }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inProgress = counts.deleting - counts.cleanupFailed;

  async function retry(action: "retry-cleanup" | "retry-previews") {
    setBusy(action);
    setError(null);
    const requeued = await sendEventAction(eventId, action);
    setBusy(null);
    if (requeued === null) setError("Belum bisa mengulang. Periksa koneksi, lalu coba lagi.");
    router.refresh();
  }

  if (!inProgress && !counts.cleanupFailed && !counts.deletedRecently && !counts.previewsFailed && !error) return null;
  return (
    <div className={styles.notices}>
      {inProgress > 0 && (
        <p className={styles.notice} role="status">
          {inProgress} foto sedang dihapus dari penyimpanan…
        </p>
      )}
      {counts.cleanupFailed > 0 && (
        <div className={styles.notice} data-tone="error" role="alert">
          <p>
            Penghapusan {counts.cleanupFailed} foto belum selesai karena kendala penyimpanan. Foto sudah tidak tampil
            di galeri, tetapi filenya masih ada.
          </p>
          <button type="button" className="button button-quiet" onClick={() => retry("retry-cleanup")} disabled={busy !== null}>
            {busy === "retry-cleanup" ? "Mengulang…" : "Coba hapus lagi"}
          </button>
        </div>
      )}
      {counts.deletedRecently > 0 && (
        <p className={styles.notice} data-tone="ok" role="status">
          {counts.deletedRecently} foto sudah dihapus permanen dari penyimpanan.
        </p>
      )}
      {counts.previewsFailed > 0 && (
        <div className={styles.notice}>
          <p>{counts.previewsFailed} pratinjau gagal dibuat. File aslinya tetap aman.</p>
          <button type="button" className="button button-quiet" onClick={() => retry("retry-previews")} disabled={busy !== null}>
            {busy === "retry-previews" ? "Mengulang…" : "Coba buat ulang"}
          </button>
        </div>
      )}
      {error && (
        <p className={styles.notice} data-tone="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
