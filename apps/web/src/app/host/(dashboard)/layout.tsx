import Link from "next/link";
import type { ReactNode } from "react";
import { DemoNotice } from "@/components/DemoNotice";
import { Wordmark } from "@/components/Wordmark";
import styles from "@/features/host/dashboard.module.css";
import { getApp } from "@/server/app";
import { requireHost } from "@/server/request-auth";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  await requireHost();
  return (
    <div className={styles.shell}>
      {getApp().storage.isDemo && (
        <DemoNotice>Akses lokal dengan kunci bersama, bukan akun pasangan. Foto asli disimpan di disk mesin ini.</DemoNotice>
      )}
      <header className={styles.topbar}>
        <Link href="/host" className={styles.brand}>
          <Wordmark />
          <span className={styles.brandLabel}>Dasbor</span>
        </Link>
        <form method="post" action="/api/host/logout" className={styles.logout}>
          <button type="submit" className="button button-quiet">
            Keluar
          </button>
        </form>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}
