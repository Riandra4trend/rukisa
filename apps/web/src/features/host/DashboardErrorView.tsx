"use client";

import styles from "./dashboard.module.css";

/** Shown when dashboard data cannot load (e.g. the local database is down). Nothing is lost; offer a retry. */
export function DashboardErrorView({ reset }: { reset: () => void }) {
  return (
    <section className={styles.emptyHero} aria-labelledby="err-title" role="alert">
      <h1 id="err-title" className={styles.emptyTitle}>
        Data belum bisa dimuat.
      </h1>
      <p className={styles.emptyLead}>
        Foto dan catatan kalian tidak terhapus. Pastikan database lokal berjalan (<code>pnpm db:up</code>) dan sudah
        dimigrasi (<code>pnpm db:migrate</code>), lalu coba lagi.
      </p>
      <button type="button" className="button button-primary" onClick={reset}>
        Coba lagi
      </button>
    </section>
  );
}
