import { CheckIcon } from "@/components/icons";
import styles from "./landing.module.css";

/**
 * Illustrations built from the product's own visual language. No photographs:
 * tonal frames stand in for guest photos and are labelled as examples.
 */

type Tone = "forest" | "champagne" | "sage" | "ink" | "parchment";

const MOMENTS: Array<{ area: string; tone: Tone; time: string; caption: string }> = [
  { area: "a", tone: "forest", time: "19.42", caption: "Nenek ikut turun ke lantai dansa." },
  { area: "b", tone: "champagne", time: "18.05", caption: "Ayah merapikan dasi pengantin pria." },
  { area: "c", tone: "sage", time: "20.31", caption: "Tawa di meja nomor tujuh." },
  { area: "d", tone: "ink", time: "21.17", caption: "Sahabat lama akhirnya bertemu lagi, di antrean prasmanan." },
];

export function MomentSheet() {
  return (
    <figure className={styles.momentFigure}>
      <ol className={styles.moments}>
        {MOMENTS.map((moment, index) => (
          <li key={moment.area} className={`${styles.moment} ${styles.tone}`} style={{ gridArea: moment.area }} data-tone={moment.tone}>
            <span className={styles.momentTop}>
              <span>{String(index + 1).padStart(2, "0")}</span>
              <span>{moment.time}</span>
            </span>
            <span className={styles.momentCaption}>{moment.caption}</span>
          </li>
        ))}
      </ol>
      <figcaption className={styles.figcaption}>
        Contoh momen. Di acara kalian, ruang ini diisi foto asli dari tamu.
      </figcaption>
    </figure>
  );
}

const GUEST_FRAMES: Array<{ tone: Tone; state: "done" | "sending" | "waiting"; label: string }> = [
  { tone: "sage", state: "done", label: "Tersimpan" },
  { tone: "forest", state: "done", label: "Tersimpan" },
  { tone: "champagne", state: "sending", label: "Mengirim 64%" },
  { tone: "ink", state: "waiting", label: "Menunggu" },
];

export function GuestPreview() {
  return (
    <figure className={styles.previewFigure}>
      <div className={styles.phone} aria-hidden="true">
        <div className={styles.phoneScreen}>
          <span className={styles.miniWordmark}>
            rukisa<span>.</span>
          </span>
          <span className={styles.miniEyebrow}>Pernikahan · 14 Nov</span>
          <span className={styles.miniNames}>
            Nadia <em>&amp;</em> Raka
          </span>
          <span className={styles.miniTitle}>Mengirim 4 foto</span>
          <span className={styles.miniSheet}>
            {GUEST_FRAMES.map((frame, index) => (
              <span key={index} className={styles.miniFrame} data-state={frame.state}>
                <span className={`${styles.miniPhoto} ${styles.tone}`} data-tone={frame.tone}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                </span>
                <span className={styles.miniCaption}>
                  {frame.state === "done" && <CheckIcon />}
                  {frame.label}
                </span>
                <span className={styles.miniTrack}>
                  <span style={{ width: frame.state === "done" ? "100%" : frame.state === "sending" ? "64%" : "0%" }} />
                </span>
              </span>
            ))}
          </span>
          <span className={styles.miniBar}>Jangan tutup halaman ini sampai selesai.</span>
        </div>
      </div>
      <figcaption className={styles.figcaption}>Contoh tampilan halaman tamu di ponsel.</figcaption>
    </figure>
  );
}

const GALLERY_TONES: Tone[] = ["forest", "champagne", "sage", "parchment", "ink", "sage", "champagne", "forest"];

export function CouplePreview() {
  return (
    <figure className={styles.previewFigure}>
      <div className={styles.dashboard} aria-hidden="true">
        <span className={styles.dashBar}>
          <span className={styles.miniWordmark}>
            rukisa<span>.</span>
          </span>
          <span className={styles.dashLabel}>Dasbor</span>
        </span>
        <span className={styles.dashBody}>
          <span className={styles.miniEyebrow}>Sabtu, 14 November 2026</span>
          <span className={styles.dashTitle}>
            Nadia <em>&amp;</em> Raka
          </span>
          <span className={styles.dashTabs}>
            <span>Ringkasan</span>
            <span data-active="true">Foto</span>
            <span>Pengaturan</span>
          </span>
          <span className={styles.dashGrid}>
            {GALLERY_TONES.map((tone, index) => (
              <span key={index} className={`${styles.miniPhoto} ${styles.tone}`} data-tone={tone}>
                <span>{String(index + 1).padStart(2, "0")}</span>
              </span>
            ))}
          </span>
        </span>
      </div>
      <figcaption className={styles.figcaption}>Contoh tampilan galeri pribadi pasangan.</figcaption>
    </figure>
  );
}
