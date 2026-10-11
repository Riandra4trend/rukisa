"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { StarIcon } from "@/components/icons";
import styles from "./dashboard.module.css";
import { sendMediaAction } from "./media-actions-client";

/**
 * Optimistic favorite toggle. The star flips immediately; if the server does not confirm this
 * exact photo, it flips back and says so. Parents key this component by the server value, so a
 * refresh always re-syncs it with the database.
 */
export function FavoriteToggle({
  eventId,
  mediaId,
  favorite,
  name,
  variant = "icon",
}: {
  eventId: string;
  mediaId: string;
  favorite: boolean;
  name: string;
  variant?: "icon" | "button";
}) {
  const router = useRouter();
  const [value, setValue] = useState(favorite);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function toggle() {
    if (busy) return;
    const next = !value;
    setValue(next);
    setBusy(true);
    setFailed(false);
    const outcome = await sendMediaAction(eventId, next ? "favorite" : "unfavorite", [mediaId]);
    setBusy(false);
    if (outcome.ok && outcome.result.succeeded.includes(mediaId)) {
      router.refresh(); // counts and filters follow the database
      return;
    }
    setValue(!next); // rollback
    setFailed(true);
  }

  const label = value ? `Hapus dari favorit: ${name}` : `Tandai favorit: ${name}`;
  return (
    <span className={styles.favoriteWrap}>
      <button
        type="button"
        className={variant === "icon" ? styles.favorite : "button button-secondary"}
        data-on={value}
        aria-pressed={value}
        aria-label={variant === "icon" ? label : undefined}
        title={variant === "icon" ? label : undefined}
        onClick={toggle}
      >
        <StarIcon filled={value} />
        {variant === "button" && (value ? "Favorit" : "Tandai favorit")}
      </button>
      <span className={failed ? styles.favoriteError : "visually-hidden"} role="status">
        {failed ? "Gagal disimpan" : ""}
      </span>
    </span>
  );
}
