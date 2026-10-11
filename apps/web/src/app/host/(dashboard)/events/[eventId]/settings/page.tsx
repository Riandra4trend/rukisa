import type { Metadata } from "next";
import { TIME_ZONES, utcToZoned } from "@/domain/time-zones";
import { rotateCaptureLinkAction, updateEventDetailsAction, updateUploadSettingsAction } from "@/features/host/actions";
import styles from "@/features/host/dashboard.module.css";
import { EventDetailsForm, RotateLinkForm, UploadSettingsForm } from "@/features/host/forms";
import { getApp } from "@/server/app";
import { requireHostEvent } from "@/server/request-auth";

export const metadata: Metadata = { title: "Pengaturan acara" };

export default async function SettingsPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { event } = await requireHostEvent((await params).eventId);
  const zone = TIME_ZONES[event.timeZone].label;
  const local = (iso: string | null) => (iso ? utcToZoned(new Date(iso), event.timeZone) : "");
  const captureUrl = `${getApp().config.publicBaseUrl}/e/${event.captureCode}`;

  return (
    <div className={styles.settings}>
      <section className={styles.settingsSection} aria-labelledby="details-title">
        <div className={styles.settingsIntro}>
          <h2 id="details-title" className={styles.sectionTitle}>
            Detail acara
          </h2>
          <p className={styles.muted}>Tampil di halaman tamu dan di dasbor.</p>
        </div>
        <EventDetailsForm
          action={updateEventDetailsAction.bind(null, event.id)}
          submitLabel="Simpan detail"
          initial={{
            partnerOne: event.partnerNames[0],
            partnerTwo: event.partnerNames[1],
            eventDate: event.eventDate,
            timeZone: event.timeZone,
            venue: event.venue ?? "",
          }}
        />
      </section>

      <section className={styles.settingsSection} aria-labelledby="uploads-title">
        <div className={styles.settingsIntro}>
          <h2 id="uploads-title" className={styles.sectionTitle}>
            Pengiriman foto
          </h2>
          <p className={styles.muted}>Atur kapan tamu bisa mengirim foto. Waktu mengikuti zona {zone} acara ini.</p>
        </div>
        <UploadSettingsForm
          action={updateUploadSettingsAction.bind(null, event.id)}
          zoneLabel={zone}
          initial={{
            uploadsEnabled: event.uploadsEnabled,
            uploadsOpenAt: local(event.uploadsOpenAt),
            uploadsCloseAt: local(event.uploadsCloseAt),
          }}
        />
      </section>

      <section className={styles.settingsSection} aria-labelledby="link-settings-title">
        <div className={styles.settingsIntro}>
          <h2 id="link-settings-title" className={styles.sectionTitle}>
            Tautan tamu
          </h2>
          <p className={styles.muted}>
            Jika tautan tersebar ke orang yang tidak diundang, buat tautan baru. Foto yang sudah masuk tidak terpengaruh.
          </p>
        </div>
        <div className="form-stack">
          <p className={styles.codeLine}>{captureUrl}</p>
          <RotateLinkForm action={rotateCaptureLinkAction.bind(null, event.id)} />
        </div>
      </section>

      <section className={styles.settingsSection} aria-labelledby="privacy-title">
        <div className={styles.settingsIntro}>
          <h2 id="privacy-title" className={styles.sectionTitle}>
            Privasi &amp; kapasitas
          </h2>
        </div>
        <dl className={styles.meta}>
          <div>
            <dt>Siapa yang bisa melihat</dt>
            <dd>Hanya kalian, lewat dasbor ini. Berbagi album ke tamu belum tersedia.</dd>
          </div>
          <div>
            <dt>Batas album</dt>
            <dd>{event.maxPhotos} foto, hingga 25 MB per foto (nilai uji coba)</dd>
          </div>
          <div>
            <dt>Penyimpanan</dt>
            <dd>File asli disimpan tanpa diubah. Saat ini di disk lokal (mode demo).</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
