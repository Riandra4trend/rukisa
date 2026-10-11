"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import styles from "./dashboard.module.css";

const INTERVAL_MS = 3_000;
const MAX_ROUNDS = 40; // stop after ~2 minutes without progress

/**
 * While background work is pending (previews, deletion cleanup), re-fetch the page so results
 * appear. `label` overrides the default preview message; an empty label renders nothing.
 */
export function RefreshWhilePending({ pending, label }: { pending: number; label?: string }) {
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

  const text = label ?? `Menyiapkan pratinjau untuk ${pending} foto…`;
  if (pending === 0 || !text) return null;
  return (
    <p className={styles.processing} role="status">
      {text}
    </p>
  );
}
