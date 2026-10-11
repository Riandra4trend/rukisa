"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import styles from "./dashboard.module.css";

const INTERVAL_MS = 3_000;
const MAX_ROUNDS = 40; // stop after ~2 minutes without progress

/** While previews are being generated in the background, re-fetch the page so they appear. */
export function RefreshWhilePending({ pending }: { pending: number }) {
  const router = useRouter();

  useEffect(() => {
    if (pending === 0) return;
    let rounds = 0;
    const timer = setInterval(() => {
      rounds += 1;
      if (rounds > MAX_ROUNDS) clearInterval(timer);
      else router.refresh();
    }, INTERVAL_MS);
    return () => clearInterval(timer);
  }, [pending, router]);

  if (pending === 0) return null;
  return (
    <p className={styles.processing} role="status">
      Menyiapkan pratinjau untuk {pending} foto…
    </p>
  );
}
