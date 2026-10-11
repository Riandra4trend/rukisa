import Link from "next/link";
import type { ReactNode } from "react";
import styles from "@/features/host/dashboard.module.css";
import { EventTabs } from "@/features/host/EventTabs";
import { uploadStatus } from "@/features/host/status";
import { getApp } from "@/server/app";
import { formatEventDate } from "@/server/events";
import { requireHostEvent } from "@/server/request-auth";

export default async function EventLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ eventId: string }>;
}) {
  const { event } = await requireHostEvent((await params).eventId);
  const stats = await getApp().media.stats(event.id);
  const status = uploadStatus(event);

  return (
    <>
      <Link href="/host" className={styles.backLink}>
        ← Semua acara
      </Link>
      <header className={styles.eventHead}>
        <p className={styles.eyebrow}>
          {formatEventDate(event)}
          {event.venue && ` · ${event.venue}`}
        </p>
        <h1 className={styles.eventTitle}>
          {event.partnerNames[0]} <em>&amp;</em> {event.partnerNames[1]}
        </h1>
        <span className="chip" data-tone={status.tone}>
          {status.label}
        </span>
      </header>
      <EventTabs eventId={event.id} photoCount={stats.verifiedCount} />
      <div className={styles.eventBody}>{children}</div>
    </>
  );
}
