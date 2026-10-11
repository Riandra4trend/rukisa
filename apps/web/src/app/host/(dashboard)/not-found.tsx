import Link from "next/link";
import styles from "@/features/host/dashboard.module.css";

export default function DashboardNotFound() {
  return (
    <section className={styles.emptyHero} aria-labelledby="nf-title">
      <h1 id="nf-title" className={styles.emptyTitle}>
        Tidak ditemukan.
      </h1>
      <p className={styles.emptyLead}>Acara atau foto ini tidak ada, atau bukan milik akun yang sedang masuk.</p>
      <Link href="/host" className="button button-primary">
        Kembali ke daftar acara
      </Link>
    </section>
  );
}
