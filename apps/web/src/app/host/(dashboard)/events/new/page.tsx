import type { Metadata } from "next";
import { createEventAction } from "@/features/host/actions";
import styles from "@/features/host/dashboard.module.css";
import { EventDetailsForm } from "@/features/host/forms";
import { requireHost } from "@/server/request-auth";

export const metadata: Metadata = { title: "Acara baru" };

export default async function NewEventPage() {
  await requireHost();
  return (
    <div className={styles.narrow}>
      <p className={styles.eyebrow}>Acara baru</p>
      <h1 className={styles.pageTitle}>Siapa yang merayakan?</h1>
      <p className={styles.lead}>
        Nama dan tanggal ini tampil di halaman tamu. Semuanya bisa diubah nanti; tautan tamu dibuat otomatis.
      </p>
      <EventDetailsForm action={createEventAction} submitLabel="Buat acara" cancelHref="/host" />
    </div>
  );
}
