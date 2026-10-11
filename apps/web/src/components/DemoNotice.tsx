import type { ReactNode } from "react";
import styles from "./DemoNotice.module.css";

/** Explicit demo boundary: shown whenever originals go to local demo storage, never production storage. */
export function DemoNotice({ children }: { children?: ReactNode }) {
  return (
    <div className={styles.notice}>
      <p className={styles.inner}>
        <strong>Mode demo</strong>
        <span>{children ?? "Foto disimpan di komputer pengembang, bukan penyimpanan produksi."}</span>
      </p>
    </div>
  );
}
