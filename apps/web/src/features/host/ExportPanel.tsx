"use client";

import { useEffect, useRef, useState } from "react";
import { DownloadIcon } from "@/components/icons";
import type { IndonesianTimeZone } from "@/domain/time-zones";
import { formatBytes, formatDateTime } from "@/lib/format";
import type { ExportFailure } from "@/server/exports/export-repository";
import type { ExportOption, ExportSummary } from "@/server/exports/export-service";
import styles from "./dashboard.module.css";

const POLL_MS = 2_500;
const MAX_IDLE_POLLS = 120; // stop after ~5 minutes without any change

const TITLE: Record<ExportOption["scope"], string> = { all: "Semua foto", favorites: "Favorit" };

const FAILURE: Record<ExportFailure, string> = {
  empty: "Tidak ada foto untuk diunduh saat arsip disiapkan.",
  missing_originals:
    "Beberapa file asli tidak ditemukan di penyimpanan. Arsip tidak dibuat supaya tidak ada foto yang terlewat tanpa disadari.",
  corrupted_original: "Ada file asli yang isinya tidak lagi sama dengan saat diunggah, jadi arsip tidak dibuat.",
  insufficient_space: "Ruang penyimpanan server sedang tidak cukup untuk menyiapkan arsip ini.",
  error: "Arsip gagal disiapkan karena kendala teknis.",
};

const isActive = (summary: ExportSummary | null) => summary?.state === "queued" || summary?.state === "processing";

/**
 * "Download originals" for the couple: ZIPs of all photos or favorites, prepared by the worker.
 * Shows only real states and real progress (photos written so far), never an invented percentage.
 */
export function ExportPanel({
  eventId,
  timeZone,
  ttlHours,
  initial,
  unavailableNotice,
}: {
  eventId: string;
  timeZone: IndonesianTimeZone;
  ttlHours: number;
  initial: ExportOption[];
  unavailableNotice: boolean;
}) {
  const [options, setOptions] = useState(initial);
  const [source, setSource] = useState(initial);
  const [busy, setBusy] = useState<ExportOption["scope"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = options.some((option) => isActive(option.latest));
  const signature = useRef("");

  // The page re-rendered on the server (e.g. after photos were deleted): take its fresher data.
  if (initial !== source) {
    setSource(initial);
    setOptions(initial);
  }

  useEffect(() => {
    if (!active) return;
    let idle = 0;
    const timer = setInterval(async () => {
      try {
        const response = await fetch(`/api/host/events/${eventId}/exports`, { cache: "no-store" });
        if (!response.ok) return;
        const next = ((await response.json()) as { options: ExportOption[] }).options;
        const nextSignature = JSON.stringify(next.map((o) => [o.latest?.id, o.latest?.state, o.latest?.processedCount]));
        idle = nextSignature === signature.current ? idle + 1 : 0;
        signature.current = nextSignature;
        setOptions(next);
        if (idle > MAX_IDLE_POLLS) clearInterval(timer);
      } catch {
        // Offline for a moment: keep the last known state and try again on the next tick.
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [active, eventId]);

  async function prepare(scope: ExportOption["scope"]) {
    setBusy(scope);
    setError(null);
    try {
      const response = await fetch(`/api/host/events/${eventId}/exports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope }),
      });
      if (response.status === 401) setError("Sesi sudah berakhir. Masuk lagi untuk melanjutkan.");
      else if (response.status === 409) setError("Belum ada foto untuk diunduh di pilihan ini.");
      else if (!response.ok) setError("Arsip belum bisa disiapkan. Coba lagi sebentar lagi.");
      else {
        const { export: summary } = (await response.json()) as { export: ExportSummary };
        setOptions((current) => current.map((o) => (o.scope === scope ? { ...o, latest: summary } : o)));
      }
    } catch {
      setError("Permintaan belum terkirim. Periksa koneksi, lalu coba lagi.");
    }
    setBusy(null);
  }

  const needsAttention =
    unavailableNotice || options.some((o) => o.latest && o.latest.state !== "expired" && o.latest.state !== "invalidated");

  return (
    <details className={styles.exportPanel} id="unduh-arsip" open={needsAttention || undefined}>
      <summary className={styles.exportSummary}>
        <DownloadIcon />
        <span>Unduh foto asli</span>
        <span className={styles.exportSummaryHint}>
          {active ? "Sedang disiapkan…" : options.some((o) => o.latest?.state === "ready") ? "ZIP siap diunduh" : "ZIP · kualitas penuh"}
        </span>
      </summary>

      <div className={styles.exportBody}>
        <p className={styles.muted}>
          File asli persis seperti yang dikirim tamu, dalam kualitas penuh (termasuk HEIC dari iPhone). Arsip ZIP disiapkan
          di latar belakang, lalu bisa diunduh selama {ttlHours} jam.
        </p>

        {unavailableNotice && (
          <p className={styles.notice} role="status">
            Arsip yang ingin diunduh sudah tidak tersedia. Siapkan arsip baru di bawah.
          </p>
        )}

        <ul className={styles.exportOptions}>
          {options.map((option) => (
            <li key={option.scope} className={styles.exportOption}>
              <div className={styles.exportOptionHead}>
                <p className={styles.exportOptionTitle}>{TITLE[option.scope]}</p>
                <p className={styles.muted}>
                  {option.eligibleCount === 0
                    ? option.scope === "favorites"
                      ? "Belum ada foto favorit. Tandai foto dengan bintang untuk mengunduhnya terpisah."
                      : "Belum ada foto."
                    : `${option.eligibleCount} foto · ${formatBytes(option.eligibleBytes)}${
                        option.scope === "all" ? " · termasuk yang disembunyikan" : ""
                      }`}
                </p>
              </div>
              <ExportStatus
                option={option}
                timeZone={timeZone}
                busy={busy === option.scope}
                disabled={busy !== null}
                onPrepare={() => prepare(option.scope)}
              />
            </li>
          ))}
        </ul>

        {error && (
          <p className={styles.notice} data-tone="error" role="alert">
            {error}
          </p>
        )}
        <p className={styles.exportTip}>
          Arsip besar sebaiknya diunduh lewat Wi-Fi. Di ponsel, file ZIP masuk ke folder Unduhan; buka lewat aplikasi File
          untuk mengekstraknya.
        </p>
      </div>
    </details>
  );
}

function ExportStatus({
  option,
  timeZone,
  busy,
  disabled,
  onPrepare,
}: {
  option: ExportOption;
  timeZone: IndonesianTimeZone;
  busy: boolean;
  disabled: boolean;
  onPrepare: () => void;
}) {
  const latest = option.latest;
  const canPrepare = option.eligibleCount > 0;
  const prepareButton = (label: string, quiet = false) =>
    canPrepare && (
      <button
        type="button"
        className={`button ${quiet ? "button-quiet" : "button-secondary"}`}
        onClick={onPrepare}
        disabled={disabled}
      >
        {busy ? "Mengirim…" : label}
      </button>
    );

  if (!latest) return <div className={styles.exportStatus}>{prepareButton("Siapkan ZIP")}</div>;

  switch (latest.state) {
    case "queued":
      return (
        <div className={styles.exportStatus}>
          <p role="status">Menunggu giliran…</p>
        </div>
      );
    case "processing": {
      const total = latest.photoCount ?? 0;
      return (
        <div className={styles.exportStatus}>
          <p role="status">
            Menyiapkan {latest.processedCount} dari {total} foto…
          </p>
          <progress
            className={styles.exportProgress}
            value={latest.processedCount}
            max={Math.max(total, 1)}
            aria-label={`Arsip ${TITLE[option.scope].toLowerCase()}`}
          />
        </div>
      );
    }
    case "ready": {
      const changed = latest.photoCount !== option.eligibleCount;
      return (
        <div className={styles.exportStatus}>
          <p>
            Siap · {latest.photoCount} foto · {formatBytes(latest.archiveBytes ?? 0)}. Tersedia sampai{" "}
            <time dateTime={latest.expiresAt ?? undefined} suppressHydrationWarning>
              {latest.expiresAt ? formatDateTime(latest.expiresAt, timeZone) : ""}
            </time>
            .
          </p>
          {changed && <p className={styles.muted}>Ada perubahan foto sejak arsip ini disiapkan.</p>}
          <div className={styles.exportActions}>
            <a className="button button-primary" href={latest.downloadUrl ?? undefined}>
              <DownloadIcon />
              Unduh ZIP
            </a>
            {changed && prepareButton("Siapkan ulang", true)}
          </div>
        </div>
      );
    }
    case "failed":
      return (
        <div className={styles.exportStatus}>
          <p className={styles.exportError} role="alert">
            {FAILURE[latest.failureReason ?? "error"]}
          </p>
          {prepareButton("Coba lagi")}
        </div>
      );
    case "expired":
      return (
        <div className={styles.exportStatus}>
          <p className={styles.muted}>Arsip sebelumnya sudah kedaluwarsa dan dihapus.</p>
          {prepareButton("Siapkan lagi")}
        </div>
      );
    case "invalidated":
      return (
        <div className={styles.exportStatus}>
          <p className={styles.muted}>Arsip sebelumnya dibatalkan karena ada foto di dalamnya yang dihapus.</p>
          {prepareButton("Siapkan lagi")}
        </div>
      );
  }
}
