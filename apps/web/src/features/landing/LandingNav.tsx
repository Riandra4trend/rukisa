"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "./landing.module.css";

export type NavLink = { href: string; label: string };

export function LandingNav({ links, ctaHref }: { links: readonly NavLink[]; ctaHref: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <nav className={styles.navDesktop} aria-label="Navigasi utama">
        {links.map((link) => (
          <a key={link.href} href={link.href}>
            {link.label}
          </a>
        ))}
      </nav>
      <div className={styles.navActions}>
        <Link href="/host" className={styles.signIn}>
          Masuk
        </Link>
        <Link href={ctaHref} className="button button-primary">
          Buat acara
        </Link>
      </div>
      <button
        type="button"
        className={styles.menuButton}
        aria-expanded={open}
        aria-controls="mobile-menu"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Tutup" : "Menu"}
      </button>
      <div id="mobile-menu" className={styles.mobileMenu} hidden={!open}>
        <nav aria-label="Navigasi utama (seluler)">
          {links.map((link) => (
            <a key={link.href} href={link.href} onClick={() => setOpen(false)}>
              {link.label}
            </a>
          ))}
          <Link href="/host" onClick={() => setOpen(false)}>
            Masuk ke dasbor
          </Link>
        </nav>
        <Link href={ctaHref} className="button button-primary" onClick={() => setOpen(false)}>
          Buat acara
        </Link>
      </div>
    </>
  );
}
