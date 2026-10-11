"use client";

import { useEffect, useReducer, useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";
import { DemoNotice } from "@/components/DemoNotice";
import { CameraIcon, CheckIcon, CloseIcon, PhotosIcon, RetryIcon } from "@/components/icons";
import { Wordmark } from "@/components/Wordmark";
import { PICKER_ACCEPT, UPLOAD_LIMITS, type UploadWindowState } from "@/domain/upload-policy";
import { formatBytes } from "@/lib/format";
import styles from "./capture.module.css";
import { ERROR_SHORT, SKIP_TEXT, statusCopy } from "./copy";
import {
  initialQueue,
  planAdd,
  queueReducer,
  summarize,
  type QueueItem,
  type QueueSummary,
  type SkippedFile,
} from "./upload-queue";
import { useUploadRunner } from "./use-upload-runner";

export type CaptureEvent = {
  captureCode: string;
  partnerNames: readonly [string, string];
  dateLabel: string;
  windowState: UploadWindowState;
};

let idCounter = 0;
// Not crypto.randomUUID: unavailable on plain-http LAN origins used for phone testing.
const nextId = () => `f${++idCounter}`;

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

const IN_APP_BROWSER = /Instagram|FBAN|FBAV|FB_IAB|Line\/|TikTok|musical_ly|Snapchat/i;
const subscribeNever = () => () => {};

const pad = (n: number) => String(n).padStart(2, "0");

const CLOSED_COPY: Record<UploadWindowState, string> = {
  open: "",
  closed: "Pengiriman foto untuk acara ini sudah ditutup. Terima kasih sudah ikut merayakan.",
  not_open: "Pengiriman foto belum dibuka. Silakan kembali saat acara dimulai.",
  paused: "Pengiriman foto sedang ditutup sementara oleh pasangan. Coba lagi nanti.",
};

export function CaptureFlow({ event, isDemo }: { event: CaptureEvent; isDemo: boolean }) {
  const [state, dispatch] = useReducer(queueReducer, initialQueue);
  const summary = summarize(state.items);
  const { phase } = summary;
  const partners = `${event.partnerNames[0]} & ${event.partnerNames[1]}`;
  const isOpen = event.windowState === "open";
  const canAddMore = state.items.filter((item) => item.status !== "done").length < UPLOAD_LIMITS.maxFilesPerBatch;

  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const copy = statusCopy(summary, state.items, partners, online);
  const inAppBrowser = useSyncExternalStore(subscribeNever, () => IN_APP_BROWSER.test(navigator.userAgent), () => false);

  const galleryInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const statusTitle = useRef<HTMLHeadingElement>(null);

  useUploadRunner(event.captureCode, state.items, dispatch);

  // Release preview object URLs when the page goes away.
  const latestItems = useRef(state.items);
  useEffect(() => {
    latestItems.current = state.items;
  }, [state.items]);
  useEffect(
    () => () => {
      for (const item of latestItems.current) URL.revokeObjectURL(item.previewUrl);
    },
    [],
  );

  // Move focus to the status heading when the step changes, so screen readers follow along.
  const lastPhase = useRef(phase);
  useEffect(() => {
    if (phase !== lastPhase.current && phase !== "empty" && phase !== "uploading") statusTitle.current?.focus();
    lastPhase.current = phase;
  }, [phase]);

  // Closing the tab mid-upload loses unsent photos: ask the browser to confirm.
  useEffect(() => {
    if (phase !== "uploading") return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [phase]);

  function onFilesPicked(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.currentTarget.files ?? []);
    e.currentTarget.value = ""; // allow picking the same file again later
    if (files.length === 0) return; // picker cancelled

    const plan = planAdd(state.items, files);
    if (plan.accepted.length > 0) {
      for (const item of state.items) if (item.status === "done") URL.revokeObjectURL(item.previewUrl);
    }
    dispatch({
      type: "add",
      skipped: plan.skipped,
      items: plan.accepted.map(({ file, type }) => ({
        id: nextId(),
        file,
        type,
        previewUrl: URL.createObjectURL(file),
        status: "selected",
        progress: 0,
        uploadId: null,
        error: null,
      })),
    });
  }

  function remove(item: QueueItem) {
    URL.revokeObjectURL(item.previewUrl);
    dispatch({ type: "remove", id: item.id });
  }

  const openGallery = () => galleryInput.current?.click();
  const openCamera = () => cameraInput.current?.click();
  const dismissSkipped = () => dispatch({ type: "dismissSkipped" });

  return (
    <div className={styles.page} data-phase={phase}>
      {isDemo && <DemoNotice />}
      <header className={styles.masthead}>
        <Wordmark />
      </header>

      <main className={styles.layout}>
        <section className={styles.intro} aria-labelledby="event-title">
          <p className={styles.eyebrow}>Pernikahan · {event.dateLabel}</p>
          <h1 id="event-title" className={styles.names}>
            <span className={styles.nameLine}>{event.partnerNames[0]}</span>{" "}
            <span className={styles.nameLine}>
              <span className={styles.amp}>&amp;</span> {event.partnerNames[1]}
            </span>
          </h1>
          <div className={styles.rule} aria-hidden="true" />
          <p className={styles.question}>Ada momen yang mereka lewatkan?</p>
          <p className={styles.lead}>Bagikan fotomu untuk mereka.</p>

          {!isOpen && (
            <p className={styles.closed} role="status">
              {CLOSED_COPY[event.windowState]}
            </p>
          )}

          {isOpen && phase === "empty" && (
            <div className={styles.actions}>
              <button type="button" className="button button-primary" onClick={openGallery}>
                <PhotosIcon />
                <span className={styles.coarseOnly}>Pilih dari Galeri</span>
                <span className={styles.fineOnly}>Pilih Foto</span>
              </button>
              <button type="button" className={`button button-secondary ${styles.coarseOnly}`} onClick={openCamera}>
                <CameraIcon />
                Ambil Foto
              </button>
              <p className={styles.limit}>Hingga {UPLOAD_LIMITS.maxFilesPerBatch} foto sekali kirim.</p>
            </div>
          )}

          {phase === "empty" && <SkippedNotice skipped={state.skipped} onDismiss={dismissSkipped} />}

          {isOpen && inAppBrowser && (
            <p className={styles.hint}>Jika tombol tidak membuka galeri, buka halaman ini di Chrome atau Safari.</p>
          )}

          <ul className={styles.assurances}>
            <li>Tanpa akun dan tanpa aplikasi.</li>
            <li>Foto disimpan sesuai file aslinya, tanpa dikompres.</li>
            <li>Hanya {partners} yang bisa melihat fotomu.</li>
          </ul>
        </section>

        {phase === "empty" ? (
          <section className={styles.work} aria-label="Lembar foto">
            <EmptySheet />
          </section>
        ) : (
          <section className={styles.work} aria-labelledby="status-title">
            <div className={styles.status}>
              <h2 id="status-title" ref={statusTitle} tabIndex={-1} className={styles.statusTitle}>
                {copy.title}
              </h2>
              <p className={styles.statusDetail} aria-live="polite">
                {copy.detail}
              </p>
              <SkippedNotice skipped={state.skipped} onDismiss={dismissSkipped} />
            </div>

            <ol className={styles.sheet}>
              {state.items.map((item, index) => (
                <Frame
                  key={item.id}
                  item={item}
                  number={index + 1}
                  onRemove={() => remove(item)}
                  onRetry={() => dispatch({ type: "retry", id: item.id })}
                />
              ))}
            </ol>

            <ActionBar
              summary={summary}
              canAddMore={canAddMore}
              onSend={() => dispatch({ type: "send" })}
              onRetryAll={() => dispatch({ type: "retry" })}
              onGallery={openGallery}
              onCamera={openCamera}
            />
          </section>
        )}
      </main>

      <input
        ref={galleryInput}
        type="file"
        accept={PICKER_ACCEPT}
        multiple
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={onFilesPicked}
      />
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={onFilesPicked}
      />
    </div>
  );
}

function frameLabel(item: QueueItem): string {
  switch (item.status) {
    case "selected":
      return formatBytes(item.file.size);
    case "queued":
      return "Menunggu";
    case "uploading":
      return `Mengirim ${Math.round(item.progress * 100)}%`;
    case "verifying":
      return "Memeriksa…";
    case "done":
      return "Tersimpan";
    case "failed":
      return item.error ? ERROR_SHORT[item.error.code] : "Gagal";
  }
}

function Frame({
  item,
  number,
  onRemove,
  onRetry,
}: {
  item: QueueItem;
  number: number;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const [previewFailed, setPreviewFailed] = useState(false);
  const removable = item.status === "selected" || item.status === "failed";
  const retryable = item.status === "failed" && item.error?.retryable;
  const inFlight = item.status === "queued" || item.status === "uploading" || item.status === "verifying";
  const extension = item.file.name.split(".").pop()?.toUpperCase() ?? "FOTO";

  return (
    <li className={styles.frame} data-status={item.status}>
      <div className={styles.photo}>
        {previewFailed ? (
          <span className={styles.noPreview}>
            <span>{extension}</span>
            <small>tanpa pratinjau</small>
          </span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- local blob: preview, not optimizable
          <img src={item.previewUrl} alt={`Foto ${number}`} decoding="async" onError={() => setPreviewFailed(true)} />
        )}
        {retryable && (
          // The whole frame is the retry target: large and easy to hit.
          <button type="button" className={styles.retryOverlay} onClick={onRetry} aria-label={`Kirim ulang foto ${number}`}>
            <span className={styles.retryPill}>
              <RetryIcon />
              Coba lagi
            </span>
          </button>
        )}
        <span className={styles.number} aria-hidden="true">
          {pad(number)}
        </span>
        {removable && (
          <button type="button" className={styles.remove} onClick={onRemove} aria-label={`Hapus foto ${number} dari pilihan`}>
            <span>
              <CloseIcon />
            </span>
          </button>
        )}
      </div>
      <p className={styles.caption}>
        {item.status === "done" && <CheckIcon />}
        <span>{frameLabel(item)}</span>
      </p>
      <div className={styles.track} data-visible={inFlight} aria-hidden="true">
        <span style={{ transform: `scaleX(${item.status === "verifying" ? 1 : item.progress})` }} />
      </div>
    </li>
  );
}

function ActionBar({
  summary,
  canAddMore,
  onSend,
  onRetryAll,
  onGallery,
  onCamera,
}: {
  summary: QueueSummary;
  canAddMore: boolean;
  onSend: () => void;
  onRetryAll: () => void;
  onGallery: () => void;
  onCamera: () => void;
}) {
  const sendable = summary.selected + summary.retryable;

  return (
    <div className={styles.actionBar}>
      {summary.phase === "selecting" && (
        <>
          <button type="button" className="button button-primary" onClick={onSend}>
            Kirim {sendable} Foto
          </button>
          <button type="button" className="button button-secondary" onClick={onGallery} disabled={!canAddMore}>
            Tambah Foto
          </button>
        </>
      )}

      {summary.phase === "uploading" && (
        <p className={styles.keepOpen}>
          <strong>Jangan tutup halaman ini sampai selesai.</strong>
          <span>
            {summary.done} dari {summary.total} tersimpan
          </span>
        </p>
      )}

      {(summary.phase === "partial" || summary.phase === "failed") && (
        <>
          {summary.retryable > 0 && (
            <button type="button" className="button button-primary" onClick={onRetryAll}>
              <RetryIcon />
              {summary.retryable > 1 ? `Coba Lagi (${summary.retryable})` : "Coba Lagi"}
            </button>
          )}
          <button
            type="button"
            className={summary.retryable > 0 ? "button button-secondary" : "button button-primary"}
            onClick={onGallery}
            disabled={!canAddMore}
          >
            {summary.retryable > 0 ? "Tambah Foto" : "Pilih Foto Lain"}
          </button>
        </>
      )}

      {summary.phase === "completed" && (
        <>
          <button type="button" className="button button-primary" onClick={onGallery}>
            Kirim Foto Lagi
          </button>
          <button type="button" className={`button button-secondary ${styles.coarseOnly}`} onClick={onCamera}>
            <CameraIcon />
            Ambil Foto
          </button>
        </>
      )}
    </div>
  );
}

function SkippedNotice({ skipped, onDismiss }: { skipped: readonly SkippedFile[]; onDismiss: () => void }) {
  if (skipped.length === 0) return null;
  const shown = skipped.slice(0, 4);
  return (
    <div className={styles.notice} role="status">
      <p className={styles.noticeTitle}>{skipped.length} file tidak ditambahkan</p>
      <ul className={styles.noticeList}>
        {shown.map((file, index) => (
          <li key={`${file.name}-${index}`}>
            <span className={styles.fileName}>{file.name}</span>: {SKIP_TEXT[file.reason]}
          </li>
        ))}
        {skipped.length > shown.length && <li>dan {skipped.length - shown.length} file lainnya</li>}
      </ul>
      <button type="button" className="button button-quiet" onClick={onDismiss}>
        Tutup
      </button>
    </div>
  );
}

function EmptySheet() {
  return (
    <div className={styles.emptySheet}>
      <ol className={styles.emptyFrames} aria-hidden="true">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <li key={n}>
            <span>{pad(n)}</span>
          </li>
        ))}
      </ol>
      <p className={styles.emptyCaption}>Foto yang kamu pilih muncul di sini. Kamu bisa memeriksanya dulu sebelum dikirim.</p>
    </div>
  );
}
