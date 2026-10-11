"use client";

import { Wordmark } from "@/components/Wordmark";
import { DashboardErrorView } from "@/features/host/DashboardErrorView";
import styles from "@/features/host/dashboard.module.css";

/** Errors thrown by the dashboard layout itself (e.g. the session check cannot reach the database). */
export default function HostError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <Wordmark />
      </header>
      <main className={styles.main}>
        <DashboardErrorView reset={reset} />
      </main>
    </div>
  );
}
