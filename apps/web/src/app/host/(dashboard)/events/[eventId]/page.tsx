import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/features/host/dashboard.module.css";
import { CopyLink } from "@/features/host/forms";
import { GalleryThumb } from "@/features/host/GalleryThumb";
import { QrCode } from "@/features/host/QrCode";
import { RefreshWhilePending } from "@/features/host/RefreshWhilePending";
import { uploadStatus } from "@/features/host/status";
import { formatBytes, formatDateTime } from "@/lib/format";
import { getApp } from "@/server/app";
import { requireHostEvent } from "@/server/request-auth";

type Props = { params: Promise<{ eventId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { event } = await requireHostEvent((await params).eventId);
  return { title: `${event.partnerNames[0]} & ${event.partnerNames[1]}` };
}

export default async function EventOverviewPage({ params }: Props) {
  const { event } = await requireHostEvent((await params).eventId);
  const { config, media } = getApp();
  const [stats, recent] = await Promise.all([media.stats(event.id), media.listVerified(event.id, { limit: 6, offset: 0 })]);
  const captureUrl = `${config.publicBaseUrl}/e/${event.captureCode}`;
  const status = uploadStatus(event);
  const used = stats.verifiedCount + stats.inProgress;

  return (
    <div className={styles.overview}>
      <section className={styles.linkPanel} aria-labelledby="link-title">
        <QrCode value={captureUrl} label={`Kode QR untuk ${captureUrl}`} className={styles.qr} />
        <div className={styles.linkBody}>
          <h2 id="link-title" className={styles.sectionTitle}>
            Tautan untuk tamu
          </h2>
          <p className={styles.muted}>
            {status.detail} Tamu tidak perlu akun; cukup pindai kode ini atau buka tautannya.
          </p>
          <CopyLink url={captureUrl} />
          <div className="form-actions">
            <a href={`/e/${event.captureCode}`} target="_blank" rel="noopener" className="button button-secondary">
              Buka halaman tamu
            </a>
            <a href={`/api/host/events/${event.id}/qr`} className="button button-quiet" download>
              Unduh QR (SVG)
            </a>
          </div>
        </div>
      </section>

      <section aria-labelledby="facts-title">
        <h2 id="facts-title" className="visually-hidden">
          Ringkasan foto
        </h2>
        <dl className={styles.facts}>
          <div>
            <dt>Foto tersimpan</dt>
            <dd>{stats.verifiedCount}</dd>
          </div>
          <div>
            <dt>Ukuran file asli</dt>
            <dd>{stats.verifiedCount ? formatBytes(stats.verifiedBytes) : "—"}</dd>
          </div>
          <div>
            <dt>Foto terakhir</dt>
            <dd className={styles.factSmall}>
              {stats.lastVerifiedAt ? formatDateTime(stats.lastVerifiedAt, event.timeZone) : "Belum ada"}
            </dd>
          </div>
          <div>
            <dt>Kapasitas album</dt>
            <dd className={styles.factSmall}>
              {used} / {event.maxPhotos}
              {stats.inProgress > 0 && (
                // Reserved uploads that are not verified yet; they stop counting once they expire.
                <span className={styles.muted}> (termasuk {stats.inProgress} belum selesai)</span>
              )}
            </dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="recent-title">
        <div className={styles.sectionHead}>
          <h2 id="recent-title" className={styles.sectionTitle}>
            Foto terbaru
          </h2>
          {stats.verifiedCount > 0 && (
            <Link href={`/host/events/${event.id}/photos`} className="button button-quiet">
              Lihat semua foto
            </Link>
          )}
        </div>
        <RefreshWhilePending pending={stats.previewsPending} />
        {recent.length === 0 ? (
          <div className={styles.emptyPanel}>
            <p className={styles.emptyPanelTitle}>Belum ada foto masuk.</p>
            <p className={styles.muted}>
              Kirim satu foto dari halaman tamu untuk memastikan semuanya berjalan sebelum hari H. Foto hanya muncul di
              sini setelah server memastikan file tersimpan utuh.
            </p>
          </div>
        ) : (
          <ul className={styles.strip}>
            {recent.map((photo, index) => (
              <li key={photo.id}>
                <Link href={`/host/events/${event.id}/photos/${photo.id}`} className={styles.thumb} aria-label={`Foto ${index + 1}: ${photo.originalName}`}>
                  <GalleryThumb eventId={event.id} photo={photo} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
