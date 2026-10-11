"use client";

import { useEffect, useState, type ReactNode } from "react";
import styles from "./dashboard.module.css";
import { PhotoImage } from "./PhotoImage";

let probe: Promise<boolean> | null = null;

/** Asks the browser itself whether it can decode HEVC HEIC, using a tiny synthetic public file. */
function browserDecodesHeic(): Promise<boolean> {
  probe ??= new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image.naturalWidth > 0);
    image.onerror = () => resolve(false);
    image.src = "/heic-probe.heic";
  });
  return probe;
}

/**
 * Detail page only: when the server cannot make a preview for a HEIC original, browsers that
 * decode HEIC natively (Safari on recent Apple OSes) can show the original directly. Everyone
 * else keeps the existing fallback. No libraries, no conversion; galleries are unaffected.
 */
export function HeicNativePreview({ src, alt, children }: { src: string; alt: string; children: ReactNode }) {
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    let active = true;
    void browserDecodesHeic().then((ok) => {
      if (active) setSupported(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!supported) return children;
  return (
    <figure className={styles.nativeHeic}>
      <PhotoImage src={src} alt={alt} lazy={false} />
      <figcaption className={styles.muted}>Ditampilkan langsung dari file HEIC asli oleh browser ini.</figcaption>
    </figure>
  );
}
