import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { retryPreviewAction } from "@/features/host/actions";
import styles from "@/features/host/dashboard.module.css";
import { HeicNativePreview } from "@/features/host/HeicNativePreview";
import { PhotoActions } from "@/features/host/PhotoActions";
import { PhotoImage } from "@/features/host/PhotoImage";
import { RefreshWhilePending } from "@/features/host/RefreshWhilePending";
import { formatBytes, formatDateTime } from "@/lib/format";
import { getApp } from "@/server/app";
import { requireHostEvent } from "@/server/request-auth";

export const metadata: Metadata = { title: "Detail foto" };

type Props = { params: Promise<{ eventId: string; mediaId: string }> };

export default async function PhotoDetailPage({ params }: Props) {
  const { eventId, mediaId } = await params;
  const { event } = await requireHostEvent(eventId);
  const { media, storage } = getApp();
  const photo = await media.findVerifiedMedia(event.id, mediaId);
  if (!photo) notFound();

  const [neighbors, stored, preview] = await Promise.all([
    media.neighbors(event.id, photo.id),
    storage.stat(photo.storageKey),
    photo.derivativesStatus === "ready" ? media.findDerivative(photo.id, "preview") : Promise.resolve(null),
  ]);
  const base = `/host/events/${event.id}/photos`;
  const src = `/api/host/events/${event.id}/media/${photo.id}`;
  const format = (photo.verifiedType ?? photo.declaredType).split("/")[1]?.toUpperCase();
  const missing = !stored;
  const status = photo.derivativesStatus;

  return (
    <article className={styles.detail} aria-labelledby="photo-title">
      <div className={styles.detailStage}>
        {missing ? (
          <div className={styles.missing} role="alert">
            <p className={styles.emptyPanelTitle}>File asli tidak ditemukan di penyimpanan.</p>
            <p className={styles.muted}>
              Catatan foto ini ada, tetapi filenya hilang dari disk. Jangan hapus folder data lokal; periksa cadangan
              jika ada.
            </p>
          </div>
        ) : preview ? (
          <PhotoImage
            src={`${src}?v=preview`}
            alt={`Foto ${neighbors?.position ?? ""} dari tamu`}
            width={preview.width}
            height={preview.height}
            lazy={false}
          />
        ) : status === "pending" ? (
          <div className={styles.missing}>
            <p className={styles.emptyPanelTitle}>Pratinjau sedang disiapkan.</p>
            <RefreshWhilePending pending={1} />
            <p className={styles.muted}>File aslinya sudah tersimpan dan bisa diunduh sekarang.</p>
          </div>
        ) : status === "unsupported" ? (
          <HeicNativePreview src={src} alt={`Foto ${neighbors?.position ?? ""} dari tamu (file asli)`}>
            <div className={styles.missing}>
              <p className={styles.emptyPanelTitle}>Pratinjau {format} belum bisa dibuat.</p>
              <p className={styles.muted}>
                Server ini belum bisa membaca format ini untuk membuat pratinjau. File aslinya tersimpan utuh dan bisa
                diunduh.
              </p>
            </div>
          </HeicNativePreview>
        ) : (
          <div className={styles.missing}>
            <p className={styles.emptyPanelTitle}>Pratinjau gagal dibuat.</p>
            <p className={styles.muted}>File aslinya tetap aman dan bisa diunduh. Kalian bisa mencoba membuat pratinjau lagi.</p>
            <form action={retryPreviewAction.bind(null, event.id, photo.id)}>
              <button type="submit" className="button button-secondary">
                Coba buat ulang pratinjau
              </button>
            </form>
          </div>
        )}
      </div>

      <aside className={styles.detailInfo}>
        <Link href={base} className={styles.backLink}>
          ← Semua foto
        </Link>
        <h2 id="photo-title" className={styles.sectionTitle}>
          Foto {neighbors?.position} dari {neighbors?.total}
        </h2>
        {photo.hiddenAt && (
          <p className={styles.hiddenNote}>
            <span className={styles.hiddenBadge}>Tersembunyi</span> Tidak akan ikut dibagikan ke tamu. Hanya kalian yang
            melihatnya.
          </p>
        )}
        <PhotoActions
          eventId={event.id}
          mediaId={photo.id}
          name={photo.originalName}
          favorite={photo.favoritedAt !== null}
          hidden={photo.hiddenAt !== null}
          galleryHref={base}
        />
        <dl className={styles.meta}>
          <div>
            <dt>Nama file</dt>
            <dd>{photo.originalName}</dd>
          </div>
          <div>
            <dt>Diterima</dt>
            <dd>{photo.verifiedAt && formatDateTime(photo.verifiedAt, event.timeZone)}</dd>
          </div>
          <div>
            <dt>File asli</dt>
            <dd>
              {format} · {formatBytes(photo.bytes ?? 0)}
            </dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>{missing ? "File hilang dari penyimpanan" : "Terverifikasi, file asli utuh"}</dd>
          </div>
          {preview && (
            <div>
              <dt>Pratinjau</dt>
              <dd>
                WebP {preview.width} × {preview.height}, tanpa metadata lokasi
              </dd>
            </div>
          )}
          {photo.sha256 && (
            <div>
              <dt>SHA-256 file asli</dt>
              <dd className={styles.hash} title={photo.sha256}>
                {photo.sha256.slice(0, 16)}…
              </dd>
            </div>
          )}
        </dl>
        {!missing && (
          <a href={`${src}?download=1`} className="button button-primary" download>
            Unduh file asli
          </a>
        )}
        <nav className={styles.detailNav} aria-label="Foto lain">
          {neighbors?.newerId ? (
            <Link href={`${base}/${neighbors.newerId}`} className="button button-secondary">
              ← Lebih baru
            </Link>
          ) : (
            <span />
          )}
          {neighbors?.olderId ? (
            <Link href={`${base}/${neighbors.olderId}`} className="button button-secondary">
              Lebih lama →
            </Link>
          ) : (
            <span />
          )}
        </nav>
        <p className={styles.muted}>Tamu yang mengirim tidak dicatat namanya; hanya kalian yang bisa melihat foto ini.</p>
      </aside>
    </article>
  );
}
