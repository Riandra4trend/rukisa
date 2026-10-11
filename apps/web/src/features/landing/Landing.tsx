import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";
import styles from "./landing.module.css";
import { LandingNav } from "./LandingNav";
import { CouplePreview, GuestPreview, MomentSheet } from "./previews";

const NAV = [
  { href: "#cara-kerja", label: "Cara kerja" },
  { href: "#tamu", label: "Untuk tamu" },
  { href: "#pasangan", label: "Untuk pasangan" },
  { href: "#janji", label: "Janji kami" },
] as const;

// Signed-out visitors land on the login page, which forwards to event creation.
const CREATE_HREF = "/host/login?next=/host/events/new";

const STEPS = [
  {
    title: "Buat acara",
    body: "Isi nama dan tanggal. Rukisa menyiapkan tautan khusus dan kode QR untuk dicetak di meja tamu.",
  },
  {
    title: "Tamu memindai",
    body: "Tamu memotret atau memilih dari galeri ponselnya sendiri. Tanpa aplikasi, tanpa akun, tanpa wajib isi nama.",
  },
  {
    title: "Foto masuk ke galeri kalian",
    body: "Setiap file diperiksa server sebelum ditandai tersimpan, lalu masuk ke galeri pribadi yang hanya kalian buka.",
  },
];

const PROMISES = [
  {
    title: "File asli, apa adanya.",
    body: "Foto yang kami terima disimpan tanpa kompresi atau filter paksa, dan bisa kalian unduh kembali utuh.",
  },
  {
    title: "Pribadi sejak awal.",
    body: "Tidak ada feed publik. Tidak ada foto yang dibagikan tanpa keputusan kalian.",
  },
  {
    title: "Tamu tidak dilacak.",
    body: "Tamu tidak perlu akun atau nama. Kami tidak mencatat siapa mengirim foto yang mana.",
  },
  {
    title: "Jujur soal status.",
    body: "Kalau foto belum terkirim, kami bilang belum. Tersimpan berarti benar-benar sudah tersimpan.",
  },
];

export function Landing() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/" className={styles.brand} aria-label="Rukisa, beranda">
            <Wordmark />
          </Link>
          <LandingNav links={NAV} ctaHref={CREATE_HREF} />
        </div>
      </header>

      <main>
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.heroText}>
            <p className={styles.eyebrow}>Kenangan pernikahan dari sudut pandang tamu</p>
            <h1 id="hero-title" className={styles.heroTitle}>
              Momen yang terlewat, <em>kisah yang mereka simpan.</em>
            </h1>
            <p className={styles.heroLead}>
              Rukisa mengumpulkan foto dari orang-orang yang hadir di pernikahan kalian. Tamu cukup memindai kode QR,
              tanpa aplikasi dan tanpa akun. Fotonya masuk ke galeri pribadi kalian dalam kualitas aslinya.
            </p>
            <div className={styles.ctas}>
              <Link href={CREATE_HREF} className="button button-primary">
                Buat acara
              </Link>
              <a href="#cara-kerja" className="button button-secondary">
                Lihat cara kerjanya
              </a>
            </div>
          </div>
          <MomentSheet />
        </section>

        <section className={styles.statement} aria-labelledby="statement-title">
          <h2 id="statement-title" className={styles.statementTitle}>
            Fotografer merekam acara. <em>Tamu merekam hal-hal kecil di sekelilingnya.</em>
          </h2>
          <p className={styles.statementBody}>
            Tawa di meja belakang, sepupu kecil yang tertidur di kursi, sahabat yang menangis diam-diam. Momen seperti
            ini biasanya tersebar di puluhan ponsel dan grup WhatsApp, lalu hilang. Rukisa mengumpulkannya di satu
            tempat, langsung dari tamu, tanpa merepotkan siapa pun di hari H.
          </p>
        </section>

        <section id="cara-kerja" className={styles.section} aria-labelledby="steps-title">
          <p className={styles.eyebrow}>Cara kerja</p>
          <h2 id="steps-title" className={styles.sectionTitle}>
            Tiga langkah, tanpa aplikasi.
          </h2>
          <ol className={styles.steps}>
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span className={styles.stepNumber}>{String(index + 1).padStart(2, "0")}</span>
                <h3 className={styles.stepTitle}>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="tamu" className={`${styles.section} ${styles.split}`} aria-labelledby="guest-title">
          <GuestPreview />
          <div className={styles.splitText}>
            <p className={styles.eyebrow}>Untuk tamu</p>
            <h2 id="guest-title" className={styles.sectionTitle}>
              Semudah mengirim foto ke grup keluarga.
            </h2>
            <ul className={styles.points}>
              <li>Dua tombol saja: Ambil Foto atau Pilih dari Galeri.</li>
              <li>Status per foto yang jujur. Tersimpan baru muncul setelah server memastikan file sampai utuh.</li>
              <li>Sinyal putus di gedung? Foto tetap di layar dan bisa dikirim ulang dengan satu ketukan.</li>
              <li>Bahasa Indonesia yang jelas dan tombol besar, nyaman untuk semua usia.</li>
            </ul>
          </div>
        </section>

        <section id="pasangan" className={`${styles.section} ${styles.split} ${styles.splitReverse}`} aria-labelledby="couple-title">
          <CouplePreview />
          <div className={styles.splitText}>
            <p className={styles.eyebrow}>Untuk pasangan</p>
            <h2 id="couple-title" className={styles.sectionTitle}>
              Satu galeri pribadi, keesokan paginya.
            </h2>
            <ul className={styles.points}>
              <li>Hanya kalian yang bisa melihat. Tidak ada yang dipublikasikan otomatis.</li>
              <li>Unduh setiap file asli persis seperti yang dikirim tamu.</li>
              <li>Buka atau tutup pengiriman foto kapan saja, dan ganti tautan jika tersebar.</li>
              <li>Kode QR siap cetak untuk meja tamu.</li>
            </ul>
          </div>
        </section>

        <section id="janji" className={styles.promise} aria-labelledby="promise-title">
          <div className={styles.promiseInner}>
            <p className={styles.eyebrowDark}>Janji kami</p>
            <h2 id="promise-title" className={styles.promiseTitle}>
              Kenangan orang lain dititipkan pada kami. Kami menjaganya dengan serius.
            </h2>
            <ul className={styles.promises}>
              {PROMISES.map((promise) => (
                <li key={promise.title}>
                  <h3>{promise.title}</h3>
                  <p>{promise.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={styles.closing} aria-labelledby="closing-title">
          <h2 id="closing-title" className={styles.closingTitle}>
            Simpan sudut pandang semua orang yang hadir.
          </h2>
          <p className={styles.closingBody}>Buat acara, cetak kode QR-nya, dan biarkan tamu mengisi galeri kalian.</p>
          <div className={styles.ctas}>
            <Link href={CREATE_HREF} className="button button-primary">
              Buat acara
            </Link>
            <Link href="/host" className="button button-quiet">
              Masuk ke dasbor
            </Link>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <Wordmark />
          <p>Momen yang terlewat, kisah yang mereka simpan.</p>
          <p className={styles.footerNote}>
            Rukisa masih dalam tahap pengembangan dan belum menerima acara sungguhan.
          </p>
        </div>
      </footer>
    </div>
  );
}
