import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/features/host/dashboard.module.css";
import { uploadStatus } from "@/features/host/status";
import { formatBytes, formatDateTime } from "@/lib/format";
import { getApp } from "@/server/app";
import { formatEventDate } from "@/server/events";
import { requireHost } from "@/server/request-auth";

export const metadata: Metadata = { title: "Acara" };

export default async function EventsPage() {
  const host = await requireHost();
  const events = await getApp().events.listForHost(host.hostId);

  if (events.length === 0) {
    return (
      <section className={styles.emptyHero} aria-labelledby="empty-title">
        <p className={styles.eyebrow}>Dasbor</p>
        <h1 id="empty-title" className={styles.emptyTitle}>
          Belum ada acara.
        </h1>
        <p className={styles.emptyLead}>
          Buat acara untuk mendapatkan tautan dan kode QR yang bisa dipindai tamu. Foto mereka masuk ke galeri pribadi
          kalian, dalam kualitas file aslinya.
        </p>
        <Link href="/host/events/new" className="button button-primary">
          Buat acara pertama
        </Link>
        <ol className={styles.steps}>
          <li>
            <span>01</span>Isi nama dan tanggal acara.
          </li>
          <li>
            <span>02</span>Cetak kode QR untuk meja tamu.
          </li>
          <li>
            <span>03</span>Foto dari tamu masuk ke sini, terverifikasi.
          </li>
        </ol>
      </section>
    );
  }

  return (
    <>
      <div className={styles.pageHead}>
        <div>
          <p className={styles.eyebrow}>Dasbor</p>
          <h1 className={styles.pageTitle}>Acara kalian</h1>
        </div>
        <Link href="/host/events/new" className="button button-primary">
          Buat acara
        </Link>
      </div>

      <ul className={styles.eventList}>
        {events.map((event) => {
          const status = uploadStatus(event);
          return (
            <li key={event.id}>
              <Link href={`/host/events/${event.id}`} className={styles.eventRow}>
                <span className={styles.eventDate}>{formatEventDate(event)}</span>
                <span className={styles.eventNames}>
                  {event.partnerNames[0]} <em>&amp;</em> {event.partnerNames[1]}
                </span>
                <span className={styles.eventMeta}>
                  <span className="chip" data-tone={status.tone}>
                    {status.label}
                  </span>
                  <span>
                    {event.photoCount} foto
                    {event.photoCount > 0 && ` · ${formatBytes(event.photoBytes)}`}
                  </span>
                  {event.lastPhotoAt && <span>Terakhir {formatDateTime(event.lastPhotoAt, event.timeZone)}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
