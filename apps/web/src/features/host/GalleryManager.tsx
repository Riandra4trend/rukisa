"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckIcon, StarIcon } from "@/components/icons";
import type { DerivativesStatus, Dimensions, GalleryFilter } from "@/server/db/media-repository";
import type { BulkAction } from "@/server/media-service";
import { ConfirmDialog } from "./ConfirmDialog";
import styles from "./dashboard.module.css";
import { FavoriteToggle } from "./FavoriteToggle";
import { GalleryThumb } from "./GalleryThumb";
import { describeOutcome, fetchSelection, sendMediaAction, type OutcomeMessage } from "./media-actions-client";

export type GalleryTile = {
  id: string;
  number: number;
  name: string;
  href: string;
  favorite: boolean;
  hidden: boolean;
  timeLabel: string;
  thumb: Dimensions | null;
  derivativesStatus: DerivativesStatus | null;
  verifiedType: string | null;
};

type Flags = { favorite: boolean; hidden: boolean };

/**
 * Gallery grid with an opt-in selection mode. Outside selection mode a tile is a link to the
 * photo and carries only a small favorite star; all bulk controls live in one sticky bar.
 */
export type FilterLink = { key: GalleryFilter; label: string; count: number; href: string };

export function GalleryManager({
  eventId,
  filter,
  filters,
  tiles,
  totalInFilter,
  emptyState,
}: {
  eventId: string;
  filter: GalleryFilter;
  filters: FilterLink[];
  tiles: GalleryTile[];
  totalInFilter: number;
  emptyState?: { title: string; body: string };
}) {
  const router = useRouter();
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Map<string, Flags>>(new Map());
  const [busy, setBusy] = useState<BulkAction | "select-all" | null>(null);
  const [message, setMessage] = useState<OutcomeMessage | null>(null);
  const [confirming, setConfirming] = useState(false);

  const count = selected.size;
  const flags = [...selected.values()];
  const allFavorite = count > 0 && flags.every((f) => f.favorite);
  const allHidden = count > 0 && flags.every((f) => f.hidden);

  function exitSelection() {
    setSelecting(false);
    setSelected(new Map());
  }

  useEffect(() => {
    if (!selecting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !confirming) {
        setSelecting(false);
        setSelected(new Map());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selecting, confirming]);

  function toggle(tile: GalleryTile) {
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(tile.id)) next.delete(tile.id);
      else next.set(tile.id, { favorite: tile.favorite, hidden: tile.hidden });
      return next;
    });
  }

  async function selectAll() {
    setBusy("select-all");
    setMessage(null);
    const items = await fetchSelection(eventId, filter);
    setBusy(null);
    if (!items) {
      setMessage({ tone: "error", text: "Daftar foto belum bisa dimuat. Coba lagi." });
      return;
    }
    setSelected(new Map(items.map((item) => [item.id, { favorite: item.favorite, hidden: item.hidden }])));
    if (items.length > tiles.length) {
      setMessage({ tone: "ok", text: `Semua ${items.length} foto di tampilan ini dipilih, termasuk yang ada di halaman lain.` });
    }
  }

  async function run(action: BulkAction) {
    const ids = [...selected.keys()];
    if (ids.length === 0) return;
    setBusy(action);
    setMessage(null);
    const outcome = await sendMediaAction(eventId, action, ids);
    setBusy(null);
    setConfirming(false);
    setMessage(describeOutcome(action, outcome));
    if (outcome.ok) {
      setSelected(new Map());
      router.refresh();
    }
  }

  return (
    <>
      <div className={styles.galleryToolbar}>
        <nav className={styles.filters} aria-label="Saring foto">
          {filters.map((link) => (
            <Link key={link.key} href={link.href} className={styles.filter} aria-current={link.key === filter ? "page" : undefined}>
              {link.label} <span className={styles.filterCount}>{link.count}</span>
            </Link>
          ))}
        </nav>
        {tiles.length > 0 && (
          <button
            type="button"
            className="button button-secondary"
            aria-pressed={selecting}
            onClick={() => (selecting ? exitSelection() : setSelecting(true))}
          >
            {selecting ? "Selesai" : "Pilih"}
          </button>
        )}
      </div>

      {tiles.length === 0 && emptyState && (
        <div className={styles.emptyPanel}>
          <p className={styles.emptyPanelTitle}>{emptyState.title}</p>
          <p className={styles.muted}>{emptyState.body}</p>
        </div>
      )}

      {!selecting && message && (
        <p className={styles.actionMessage} data-tone={message.tone} role="status">
          {message.text}
        </p>
      )}

      <ul className={styles.grid} data-selecting={selecting}>
        {tiles.map((tile) => {
          const isSelected = selected.has(tile.id);
          const label = `Foto ${tile.number}: ${tile.name}${tile.hidden ? " (tersembunyi)" : ""}`;
          return (
            <li key={tile.id} className={styles.tile} data-hidden={tile.hidden} data-selected={isSelected}>
              {selecting ? (
                <label className={`${styles.thumb} ${styles.selectable}`}>
                  <input
                    type="checkbox"
                    className="visually-hidden"
                    checked={isSelected}
                    onChange={() => toggle(tile)}
                    aria-label={`Pilih ${label}`}
                  />
                  <GalleryThumb eventId={eventId} photo={tile} />
                  <span className={styles.check} aria-hidden="true">
                    {isSelected && <CheckIcon />}
                  </span>
                </label>
              ) : (
                <Link href={tile.href} className={styles.thumb} aria-label={label}>
                  <GalleryThumb eventId={eventId} photo={tile} />
                </Link>
              )}
              <div className={styles.tileMeta}>
                <span className={styles.tileNumber}>{String(tile.number).padStart(2, "0")}</span>
                <span className={styles.tileTime}>
                  {tile.hidden ? <span className={styles.hiddenBadge}>Tersembunyi</span> : tile.timeLabel}
                </span>
                {selecting ? (
                  tile.favorite && (
                    <span className={styles.favoriteMark} aria-label="Favorit">
                      <StarIcon filled />
                    </span>
                  )
                ) : (
                  <FavoriteToggle
                    key={`${tile.id}:${tile.favorite}`}
                    eventId={eventId}
                    mediaId={tile.id}
                    favorite={tile.favorite}
                    name={tile.name}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {selecting && (
        <div className={styles.bulkBar} role="region" aria-label="Tindakan untuk foto terpilih">
          <div className={styles.bulkSummary}>
            <strong aria-live="polite">{count} foto dipilih</strong>
            {count < totalInFilter && (
              <button type="button" className="button button-quiet" onClick={selectAll} disabled={busy !== null}>
                {busy === "select-all" ? "Memuat…" : `Pilih semua ${totalInFilter}`}
              </button>
            )}
            {count > 0 && (
              <button type="button" className="button button-quiet" onClick={() => setSelected(new Map())} disabled={busy !== null}>
                Kosongkan
              </button>
            )}
          </div>
          <div className={styles.bulkButtons}>
            <button
              type="button"
              className="button button-secondary"
              disabled={count === 0 || busy !== null}
              onClick={() => run(allFavorite ? "unfavorite" : "favorite")}
            >
              <StarIcon filled={!allFavorite} />
              {busy === "favorite" || busy === "unfavorite" ? "Menyimpan…" : allFavorite ? "Hapus favorit" : "Favoritkan"}
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={count === 0 || busy !== null}
              onClick={() => run(allHidden ? "unhide" : "hide")}
            >
              {busy === "hide" || busy === "unhide" ? "Menyimpan…" : allHidden ? "Tampilkan" : "Sembunyikan"}
            </button>
            <button
              type="button"
              className="button button-danger"
              disabled={count === 0 || busy !== null}
              onClick={() => setConfirming(true)}
            >
              Hapus
            </button>
          </div>
          {message && (
            <p className={styles.actionMessage} data-tone={message.tone} role="status">
              {message.text}
            </p>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        title={`Hapus ${count} foto secara permanen?`}
        confirmLabel="Hapus permanen"
        busyLabel="Menghapus…"
        busy={busy === "delete"}
        onConfirm={() => run("delete")}
        onDismiss={() => setConfirming(false)}
      >
        <p>
          Foto langsung hilang dari galeri. File asli dan pratinjaunya dihapus dari penyimpanan dan{" "}
          <strong>tidak bisa dikembalikan</strong>.
        </p>
        <p>Ragu? Pilih &quot;Sembunyikan&quot; saja: foto tetap tersimpan dan bisa ditampilkan lagi.</p>
      </ConfirmDialog>
    </>
  );
}
