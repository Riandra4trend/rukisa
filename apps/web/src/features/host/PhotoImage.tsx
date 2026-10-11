"use client";

import { useState } from "react";
import styles from "./dashboard.module.css";

/**
 * Authorized image with a visible fallback when the file is missing or unreadable.
 * The ref check also catches failures that happened before hydration attached onError.
 */
export function PhotoImage({
  src,
  alt,
  width,
  height,
  lazy = true,
}: {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  lazy?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return (
      <span className={styles.broken} role="img" aria-label={`${alt}: gambar tidak dapat dimuat`}>
        Gambar tidak dapat dimuat
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- private image behind an authorized route; must not enter the image optimizer cache
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={lazy ? "lazy" : "eager"}
      decoding="async"
      onError={() => setBroken(true)}
      ref={(node) => {
        if (node?.complete && node.naturalWidth === 0) setBroken(true);
      }}
    />
  );
}
