import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/features/host/dashboard.module.css";
import { GalleryThumb } from "@/features/host/GalleryThumb";
import { RefreshWhilePending } from "@/features/host/RefreshWhilePending";
import { formatBytes, formatDateTime } from "@/lib/format";
import { getApp } from "@/server/app";
import { requireHostEvent } from "@/server/request-auth";

export const metadata: Metadata = { title: "Foto" };

const PAGE_SIZE = 48;

type Props = { params: Promise<{ eventId: string }>; searchParams: Promise<{ page?: string }> };

export default async function PhotosPage({ params, searchParams }: Props) {
  const { event } = await requireHostEvent((await params).eventId);
  const { media } = getApp();
  const stats = await media.stats(event.id);
  const pages = Math.max(1, Math.ceil(stats.verifiedCount / PAGE_SIZE));
  const requested = Number((await searchParams).page ?? "1");
  const page = Number.isInteger(requested) && requested >= 1 && requested <= pages ? requested : 1;
  const photos = await media.listVerified(event.id, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
  const base = `/host/events/${event.id}/photos`;

  if (stats.verifiedCount === 0) {
    return (
      <div className={styles.emptyPanel}>
        <p className={styles.emptyPanelTitle}>Galeri masih kosong.</p>
        <p className={styles.muted}>
          Foto dari tamu muncul di sini setelah terverifikasi. Bagikan tautan dari halaman{" "}
          <Link href={`/host/events/${event.id}`}>Ringkasan</Link>, atau coba kirim satu foto sendiri.
        </p>
      </div>
    );
  }

  return (
    <section aria-labelledby="gallery-title">
      <div className={styles.sectionHead}>
        <h2 id="gallery-title" className={styles.sectionTitle}>
          {stats.verifiedCount} foto · {formatBytes(stats.verifiedBytes)}
        </h2>
        <p className={styles.muted}>Terbaru di atas. Hanya terlihat oleh kalian.</p>
      </div>
      <RefreshWhilePending pending={stats.previewsPending} />
      <ul className={styles.grid}>
        {photos.map((photo, index) => {
          const number = (page - 1) * PAGE_SIZE + index + 1;
          return (
            <li key={photo.id} className={styles.tile}>
              <Link href={`${base}/${photo.id}`} className={styles.thumb} aria-label={`Foto ${number}: ${photo.originalName}`}>
                <GalleryThumb eventId={event.id} photo={photo} />
              </Link>
              <p className={styles.tileMeta}>
                <span>{String(number).padStart(2, "0")}</span>
                <span>{photo.verifiedAt ? formatDateTime(photo.verifiedAt, event.timeZone) : ""}</span>
              </p>
            </li>
          );
        })}
      </ul>
      {pages > 1 && (
        <nav className={styles.pager} aria-label="Halaman galeri">
          {page > 1 ? (
            <Link href={`${base}?page=${page - 1}`} className="button button-secondary">
              Sebelumnya
            </Link>
          ) : (
            <span />
          )}
          <span className={styles.muted}>
            Halaman {page} dari {pages}
          </span>
          {page < pages ? (
            <Link href={`${base}?page=${page + 1}`} className="button button-secondary">
              Berikutnya
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </section>
  );
}
