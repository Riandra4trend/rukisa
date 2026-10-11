"use client";

import { Wordmark } from "@/components/Wordmark";
import styles from "../../simple-page.module.css";

export default function CaptureError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className={styles.page}>
      <main className={styles.main} role="alert">
        <Wordmark />
        <h1 className={styles.title}>Halaman ini sedang bermasalah</h1>
        <p className={styles.text}>Foto yang sudah tersimpan tetap aman. Tunggu sebentar, lalu coba muat ulang.</p>
        <div className={styles.links}>
          <button type="button" className="button button-primary" onClick={reset}>
            Muat ulang
          </button>
        </div>
      </main>
    </div>
  );
}
