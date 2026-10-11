import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DemoNotice } from "@/components/DemoNotice";
import { Wordmark } from "@/components/Wordmark";
import styles from "@/features/host/dashboard.module.css";
import { getApp } from "@/server/app";
import { safeNextPath } from "@/server/host-auth";
import { getHost } from "@/server/request-auth";

export const metadata: Metadata = { title: "Masuk ke dasbor" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  invalid: "Kunci akses tidak cocok. Periksa lagi, lalu coba ulang.",
  limited: "Terlalu banyak percobaan. Tunggu 10 menit, lalu coba lagi.",
};

/** Plain HTML form (works without JavaScript). Local demo access, not a couple account. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { config } = getApp();
  const query = await searchParams;
  const next = safeNextPath(query.next);
  if (config.hostAccessKey && (await getHost())) redirect(next);
  const error = query.error ? ERRORS[query.error] : undefined;

  return (
    <div className={styles.shell}>
      <DemoNotice>Dasbor lokal untuk pengembangan. Akun pasangan yang sebenarnya belum tersedia.</DemoNotice>
      <main className={styles.login}>
        <Link href="/" aria-label="Rukisa, ke beranda">
          <Wordmark />
        </Link>
        <h1 className={styles.loginTitle}>Dasbor pasangan</h1>
        {config.hostAccessKey ? (
          <>
            <p className={styles.muted}>
              Masukkan kunci akses lokal (<code>RUKISA_HOST_ACCESS_KEY</code>) untuk mengelola acara dan melihat foto.
            </p>
            <form method="post" action="/api/host/login" className="form-stack">
              <input type="hidden" name="next" value={next} />
              <div className="field">
                <label htmlFor="accessKey" className="field-label">
                  Kunci akses
                </label>
                <input
                  id="accessKey"
                  name="accessKey"
                  type="password"
                  required
                  autoComplete="current-password"
                  className="input"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? "login-error" : undefined}
                />
                {error && (
                  <p id="login-error" className="field-error" role="alert">
                    {error}
                  </p>
                )}
              </div>
              <button type="submit" className="button button-primary">
                Masuk
              </button>
            </form>
          </>
        ) : (
          <p className={styles.muted}>
            Dasbor belum diaktifkan. Isi <code>RUKISA_HOST_ACCESS_KEY</code> (minimal 16 karakter) di{" "}
            <code>apps/web/.env.local</code>, lalu jalankan ulang server.
          </p>
        )}
      </main>
    </div>
  );
}
