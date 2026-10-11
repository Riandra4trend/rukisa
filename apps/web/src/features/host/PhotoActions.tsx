"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmDialog } from "./ConfirmDialog";
import styles from "./dashboard.module.css";
import { FavoriteToggle } from "./FavoriteToggle";
import { describeOutcome, sendMediaAction, type OutcomeMessage } from "./media-actions-client";

/** Favorite / hide / delete for one photo on its detail page. */
export function PhotoActions({
  eventId,
  mediaId,
  name,
  favorite,
  hidden,
  galleryHref,
}: {
  eventId: string;
  mediaId: string;
  name: string;
  favorite: boolean;
  hidden: boolean;
  galleryHref: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"hide" | "delete" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<OutcomeMessage | null>(null);

  async function toggleHidden() {
    setBusy("hide");
    setMessage(null);
    const action = hidden ? "unhide" : "hide";
    const outcome = await sendMediaAction(eventId, action, [mediaId]);
    setBusy(null);
    const result = describeOutcome(action, outcome);
    setMessage(result);
    if (result.tone === "ok") router.refresh();
  }

  async function remove() {
    setBusy("delete");
    const outcome = await sendMediaAction(eventId, "delete", [mediaId]);
    const result = describeOutcome("delete", outcome);
    if (outcome.ok && (outcome.result.succeeded.includes(mediaId) || outcome.result.skipped.length > 0)) {
      router.replace(galleryHref); // the photo is no longer readable; go back to the gallery
      router.refresh();
      return;
    }
    setBusy(null);
    setConfirming(false);
    setMessage(result);
  }

  return (
    <div className={styles.photoActions}>
      <div className={styles.photoActionButtons}>
        <FavoriteToggle key={`fav:${favorite}`} eventId={eventId} mediaId={mediaId} favorite={favorite} name={name} variant="button" />
        <button type="button" className="button button-secondary" onClick={toggleHidden} disabled={busy !== null}>
          {busy === "hide" ? "Menyimpan…" : hidden ? "Tampilkan lagi" : "Sembunyikan"}
        </button>
        <button type="button" className="button button-danger" onClick={() => setConfirming(true)} disabled={busy !== null}>
          Hapus foto
        </button>
      </div>
      {message && (
        <p className={styles.actionMessage} data-tone={message.tone} role="status">
          {message.text}
        </p>
      )}
      <ConfirmDialog
        open={confirming}
        title="Hapus foto ini secara permanen?"
        confirmLabel="Hapus permanen"
        busyLabel="Menghapus…"
        busy={busy === "delete"}
        onConfirm={remove}
        onDismiss={() => setConfirming(false)}
      >
        <p>
          Foto langsung hilang dari galeri. File asli dan pratinjaunya dihapus dari penyimpanan dan{" "}
          <strong>tidak bisa dikembalikan</strong>.
        </p>
        <p>Ragu? Pilih &quot;Sembunyikan&quot; saja: foto tetap tersimpan dan bisa ditampilkan lagi.</p>
      </ConfirmDialog>
    </div>
  );
}
