import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/features/host/dashboard.module.css";
import { ExportPanel } from "@/features/host/ExportPanel";
import { GalleryManager, type GalleryTile } from "@/features/host/GalleryManager";
import { GalleryNotices } from "@/features/host/GalleryNotices";
import { RefreshWhilePending } from "@/features/host/RefreshWhilePending";
import { formatBytes, formatShortDateTime } from "@/lib/format";
import { getApp } from "@/server/app";
import type { GalleryFilter } from "@/server/db/media-repository";
import { requireHostEvent } from "@/server/request-auth";

export const metadata: Metadata = { title: "Foto" };

const PAGE_SIZE = 48;
const FILTERS: Record<GalleryFilter, string> = { all: "Semua", favorites: "Favorit", hidden: "Tersembunyi" };

const EMPTY_FILTER: Record<Exclude<GalleryFilter, "all">, { title: string; body: string }> = {
  favorites: {
    title: "Belum ada foto favorit.",
    body: "Ketuk bintang di bawah foto untuk menandainya. Favorit memudahkan kalian memilih foto terbaik nanti.",
  },
  hidden: {
    title: "Tidak ada foto yang disembunyikan.",
    body: "Sembunyikan foto yang tidak ingin dibagikan nanti. Foto tetap tersimpan dan tetap terlihat oleh kalian di sini.",
  },
};

type Props = {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ page?: string; filter?: string; arsip?: string }>;
};

export default async function PhotosPage({ params, searchParams }: Props) {
  const { event } = await requireHostEvent((await params).eventId);
  const { config, media, exports } = getApp();
  const query = await searchParams;
  const filter: GalleryFilter = query.filter && Object.hasOwn(FILTERS, query.filter) ? (query.filter as GalleryFilter) : "all";

  const [counts, stats, exportOptions] = await Promise.all([
    media.galleryCounts(event.id),
    media.stats(event.id),
    exports.options(event.id),
  ]);
  const totalInFilter = counts[filter];
  const pages = Math.max(1, Math.ceil(totalInFilter / PAGE_SIZE));
  const requested = Number(query.page ?? "1");
  const page = Number.isInteger(requested) && requested >= 1 && requested <= pages ? requested : 1;
  const photos = await media.listVerified(event.id, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }, filter);

  const base = `/host/events/${event.id}/photos`;
  const href = (target: { filter?: GalleryFilter; page?: number }) => {
    const params = new URLSearchParams();
    const f = target.filter ?? filter;
    if (f !== "all") params.set("filter", f);
    if (target.page && target.page > 1) params.set("page", String(target.page));
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  };

  const tiles: GalleryTile[] = photos.map((photo, index) => ({
    id: photo.id,
    number: (page - 1) * PAGE_SIZE + index + 1,
    name: photo.originalName,
    href: `${base}/${photo.id}`,
    favorite: photo.favoritedAt !== null,
    hidden: photo.hiddenAt !== null,
    timeLabel: photo.verifiedAt ? formatShortDateTime(photo.verifiedAt, event.timeZone) : "",
    thumb: photo.thumb,
    derivativesStatus: photo.derivativesStatus,
    verifiedType: photo.verifiedType,
  }));
  const backgroundWork = counts.previewsPending + (counts.deleting - counts.cleanupFailed);

  return (
    <section aria-labelledby="gallery-title">
      <div className={styles.sectionHead}>
        <h2 id="gallery-title" className={styles.sectionTitle}>
          {counts.all} foto{counts.all > 0 && ` · ${formatBytes(stats.verifiedBytes)}`}
        </h2>
        <p className={`${styles.muted} ${styles.headHint}`}>Terbaru di atas. Hanya terlihat oleh kalian.</p>
      </div>

      {(counts.all > 0 || exportOptions.some((option) => option.latest)) && (
        <ExportPanel
          eventId={event.id}
          timeZone={event.timeZone}
          ttlHours={Math.round(config.exports.ttlMs / 3_600_000)}
          initial={exportOptions}
          unavailableNotice={query.arsip === "tidak-tersedia"}
        />
      )}
      <GalleryNotices eventId={event.id} counts={counts} />
      <RefreshWhilePending pending={backgroundWork} label={counts.previewsPending ? undefined : ""} />

      {counts.all === 0 ? (
        <div className={styles.emptyPanel}>
          <p className={styles.emptyPanelTitle}>Galeri masih kosong.</p>
          <p className={styles.muted}>
            Foto dari tamu muncul di sini setelah terverifikasi. Bagikan tautan dari halaman{" "}
            <Link href={`/host/events/${event.id}`}>Ringkasan</Link>, atau coba kirim satu foto sendiri.
          </p>
        </div>
      ) : (
        <>
          <GalleryManager
            key={`${filter}:${page}`}
            eventId={event.id}
            filter={filter}
            filters={(Object.keys(FILTERS) as GalleryFilter[]).map((key) => ({
              key,
              label: FILTERS[key],
              count: counts[key],
              href: href({ filter: key }),
            }))}
            tiles={tiles}
            totalInFilter={totalInFilter}
            emptyState={filter === "all" ? undefined : EMPTY_FILTER[filter]}
          />

          {pages > 1 && (
            <nav className={styles.pager} aria-label="Halaman galeri">
              {page > 1 ? (
                <Link href={href({ page: page - 1 })} className="button button-secondary">
                  Sebelumnya
                </Link>
              ) : (
                <span />
              )}
              <span className={styles.muted}>
                Halaman {page} dari {pages}
              </span>
              {page < pages ? (
                <Link href={href({ page: page + 1 })} className="button button-secondary">
                  Berikutnya
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
