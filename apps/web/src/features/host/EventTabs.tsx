"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import styles from "./dashboard.module.css";

const TABS = [
  { segment: null, path: "", label: "Ringkasan" },
  { segment: "photos", path: "/photos", label: "Foto" },
  { segment: "settings", path: "/settings", label: "Pengaturan" },
] as const;

export function EventTabs({ eventId, photoCount }: { eventId: string; photoCount: number }) {
  const active = useSelectedLayoutSegment();
  return (
    <nav className={styles.tabs} aria-label="Bagian acara">
      {TABS.map((tab) => (
        <Link
          key={tab.path}
          href={`/host/events/${eventId}${tab.path}`}
          className={styles.tab}
          aria-current={active === tab.segment ? "page" : undefined}
        >
          {tab.label}
          {tab.segment === "photos" && <span className={styles.tabCount}>{photoCount}</span>}
        </Link>
      ))}
    </nav>
  );
}
