import styles from "./Wordmark.module.css";

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={className ? `${styles.wordmark} ${className}` : styles.wordmark}>
      rukisa<span className={styles.dot} aria-hidden="true">.</span>
    </span>
  );
}
