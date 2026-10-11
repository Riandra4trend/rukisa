import { Wordmark } from "@/components/Wordmark";
import styles from "./simple-page.module.css";

export default function NotFound() {
  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <Wordmark />
        <h1 className={styles.title}>Tautan ini tidak dikenali</h1>
        <p className={styles.text}>Coba pindai ulang kode QR di meja, atau minta tautan yang benar kepada panitia.</p>
      </main>
    </div>
  );
}
