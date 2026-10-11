"use client";

import "./globals.css";
import { Wordmark } from "@/components/Wordmark";
import styles from "./simple-page.module.css";

/** Last-resort boundary (replaces the root layout), kept on-brand and in Indonesian. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="id">
      <body>
        <div className={styles.page}>
          <main className={styles.main} role="alert">
            <Wordmark />
            <h1 className={styles.title}>Ada kendala di sisi kami</h1>
            <p className={styles.text}>Data yang sudah tersimpan tetap aman. Coba muat ulang sebentar lagi.</p>
            <div className={styles.links}>
              <button type="button" className="button button-primary" onClick={reset}>
                Muat ulang
              </button>
            </div>
          </main>
        </div>
      </body>
    </html>
  );
}
