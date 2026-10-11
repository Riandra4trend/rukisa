# RUKISA — Market Research, Product Teardown & PRD v0.2

**Tanggal riset:** 10 Oktober 2026  
**Status:** Draft discovery + approved working brand; fitur tetap perlu divalidasi  
**Target pasar awal:** Pasangan yang menyelenggarakan pernikahan di Indonesia; ekspansi via WO/venue bila model B2C tervalidasi  
**Working tagline:** *The moments you missed. The memories they made.*  
**Working brand:** **Rukisa** (berasal dari asosiasi *ruang + kisah*; interpretasi kreatif, bukan etimologi resmi).  
**Positioning:** Premium, mobile-first wedding memory experience. Bukan pengganti fotografer profesional atau sekadar penyedia undangan digital.

> **Disiplin bukti:** "Terverifikasi" berarti tercantum pada situs resmi atau ulasan pihak ketiga yang disebutkan; "Hipotesis" harus divalidasi lewat wawancara/eksperimen; "Keputusan produk" adalah rekomendasi rancangan, bukan klaim kebutuhan pasar yang sudah terbukti. Angka KPI, harga, dan durasi adalah *target pengujian*.

---

## 0. Brand direction (keputusan 10 Oktober 2026)

- **Nama working brand:** **Rukisa**. Penulisan produk dalam teks: `Rukisa`; logo/wordmark boleh mengeksplorasi `rukisa.`. Titik bukan bagian yang wajib ada pada nama legal atau domain.
- **Janji brand:** Merekam momen perayaan yang luput dari perhatian tuan rumah melalui sudut pandang orang-orang yang hadir. Berangkat dari wedding; tidak dikunci secara penamaan agar kelak bisa digunakan untuk acara lain.
- **Positioning:** Premium, photography-led **wedding memory experience**. Bukan photo-editing AI, pengganti fotografer, atau all-in-one wedding planning SaaS.
- **Working copy:** `The moments you missed. The memories they made.` / `Momen yang terlewat, kisah yang mereka simpan.`
- **Visual direction yang dipilih:** *Quiet Evergreen / Ivory Film* — hijau forest, ivory, champagne, editorial photography, whitespace luas, ornamen minimal. Bukan dashboard SaaS generik.
- **Brand tokens:** lihat [`BRAND_GUIDE.md`](BRAND_GUIDE.md). Brand/palet **sudah disetujui**; agent boleh mengeksplorasi komposisi/tipografi tetapi jangan mengganti identitas merek tanpa instruksi baru.
- **Domain dan merek:** `rukisa.id` dan `rukisa.com` adalah **kandidat belum terverifikasi**, bukan domain yang sudah tersedia/dimiliki. Perlu cek registrar/WHOIS, DJKI dan handle sosial sebelum domain publik, payments, atau peluncuran. Jangan hard-code salah satu domain dalam aplikasi sampai keputusan final.
- **Catatan revisi:** v0.2 merupakan *branding alignment* dari riset dan PRD v0.1. Tidak menambah klaim riset baru atau mengubah definisi MVP.

---

## 1. Executive decision

### Masalah yang ingin diselesaikan

1. Foto candid tersebar di HP tamu, chat WhatsApp, dan cloud album berbeda.
2. QR photo-sharing tidak otomatis membuat tamu aktif; friksi login, upload lambat, serta tidak adanya pengingat adalah hambatan potensial.
3. Hasil banyak tidak selalu bermakna; foto blur, duplikat, atau tidak relevan mempersulit kurasi.
4. RSVP dan registrasi kehadiran sering memakai flow terpisah; ketika disatukan dengan foto, identitas tamu dapat memperkaya album, **jika** mereka menyetujui atribusi.
5. Risiko primer: foto hilang akibat kegagalan upload, kegagalan sinkronisasi, atau kebijakan retensi yang tidak transparan.

### Hipotesis produk

> *Jika* tamu mendapat jalur kontribusi foto yang dapat diselesaikan dengan cepat tanpa akun, dengan kualitas file terjaga dan pengingat yang tepat, *maka* lebih banyak tamu bersedia mengirim foto, dan pasangan memperoleh lebih banyak kenangan yang benar-benar ingin disimpan.

### Fokus diferensiasi yang realistis

- **Reliability as a feature:** status upload nyata, retry, notifikasi kegagalan, download original, kebijakan retensi transparan.
- **Thoughtful participation:** satu ajakan sederhana di waktu yang tepat; tantangan foto opsional, bukan gimmick wajib.
- **Memory storytelling:** setelah event, kumpulkan foto dalam urutan momen, bukan sekadar feed acak; *manual highlights* dulu.
- **End-to-end guest journey:** link undangan personal, RSVP, check-in usher, lalu QR umum untuk foto. Integrasi identitas bersifat opsional, tidak memaksa tamu login.

**Bukan USP:** RSVP saja; no-app QR photo upload saja; disposable filter saja; photo challenge saja. Semua sudah ditawarkan kompetitor.

---

## 2. Competitive teardown (10 pemain utama)

| Pemain | Fokus/fitur publik terverifikasi | Implikasi untuk Rukisa | Sumber |
|---|---|---|---|
| **Wedibox** | Original-quality guest photos, no account, RSVP, guestbook, voice notes, seating, slideshow, ZIP | All-in-one sudah crowded; hindari bersaing lewat checklist fitur | https://www.wedibox.com/features |
| **GUESTPIX** | QR tanpa akun, foto/video, digital guestbook, undangan + RSVP, gallery, ZIP full-res | Original fidelity + RSVP bukan pembeda unik | https://guestpix.com/digital-guestbook/ |
| **Lense** | Disposable-style camera, limit shots, live wall, film effects, instant/delayed reveal | Reveal dan estetika film sudah menjadi pola pasar | https://lense.app/disposable-camera-app-for-weddings |
| **POV** | QR/App Clips, disposable experience, limit jepretan, delayed reveal, upload dari camera roll | Pengalaman foto bisa menjadi ritual, tetapi jangan terkunci pada web-camera | https://pov.camera/use-cases/weddings |
| **Kululu** | QR/gallery, live photo wall, moderation, no app | Moderation + gallery saat acara menjadi baseline kategori | https://www.kululu.com/pricing |
| **WedUploader** | Upload original langsung ke Google Drive host, no guest login, QR, guestbook dan album premium | Ownership dan retensi data merupakan value; Google Drive bukan satu-satunya solusi | https://weduploader.com/llm-info |
| **TamuRapi (ID)** | Undangan personal, RSVP, tamuFoto melalui browser, batas 5/tamu dan 200/undangan, PDF photobook | Segmen lokal sensitif harga; kapasitas/retensi bisa diuji sebagai kebutuhan | https://tamurapi.com/ |
| **Meraki (ID)** | Undangan, RSVP, guest QR check-in, guest photo add-on Rp49rb/200 foto, upload perlu approval, batas 5 MB | Kombinasi RSVP + check-in + foto sudah dijual lokal | https://meraki.id/pricing |
| **Our Wedding Link (ID)** | Luxury Rp280rb memuat disposable camera 15 shots/tamu; buku tamu online termasuk QR check-in mulai Rp650rb | Price anchor lokal jelas; cek kebutuhan operasional usher | https://our-wedding.link/pricelist/ |
| **HeyGrats (ID)** | No-app photo+message upload, WhatsApp link, live photo wall, gallery | General event photo sharing juga tersedia lokal | https://heygrats.com/id |

**Kompetitor adjacency (jangan diklaim sebagai inovasi):** Photo Poodle, ConfettiCam, PhotoChallenge.wedding, Camdeed, dan wed.photo sudah menggunakan *photo challenges/missions*.  
Sumber: https://photopoodle.com/UseCaseWeddings , https://confetticam.com/ , https://photochallenge.wedding/ .

### Contoh evidence pengalaman nyata — bukan data representatif

- Di thread Reddit Juli 2025, ada laporan hanya 1 dari 82 tamu mengunggah foto meski QR tersebar di venue. Sumber: https://www.reddit.com/r/weddingplanning/comments/1m05xvl/qr_code_for_pictures_worth_it/
- Dalam ulasan POV Agustus 2026, wedding 85 tamu menghasilkan lebih dari 450 foto candid. Sumber: https://apps.apple.com/us/app/pov-disposable-camera-events/id1636032890?see-all=reviews
- Review Wedibox Mei 2026 mengeluhkan upload terlalu lambat sehingga tamu kembali memakai WhatsApp, sementara review lain menyebut foto tamu tidak selalu layak disimpan. Sumber: https://www.trustpilot.com/review/wedibox.com
- Reddit menunjukkan upload ulang sesudah acara melalui WhatsApp dapat membantu, tapi masih anekdotal. Sumber: https://www.reddit.com/r/weddingplanning/comments/1r77m8d/photo_qr_code/

**Kesimpulan kompetitif:** ruang masuk ada pada **kualitas pengalaman menyeluruh**, bukan monopoli sebuah fitur. Persaingan harga dan retensi file perlu divalidasi sebelum pricing final.

---

## 3. Personas dan jobs-to-be-done

### A. Couple (buyer dan owner)
- **Saat menyiapkan acara:** "Gue mau satu tempat untuk RSVP dan undangan, tanpa bikin tamu repot."
- **Saat hari H:** "Gue nggak mau jadi admin IT."
- **Setelah acara:** "Gue mau bangun besok, lihat momen candid yang kelewat, lalu bisa unduh semuanya."
- **Success:** tidak terjadi kehilangan foto, album terasa personal, pengaturan mudah.

### B. Guest (tidak membayar)
- "Gue mau berbagi foto dalam hitungan detik dan balik menikmati acara."
- Tidak ingin buat akun, isi form panjang, scan ulang berulang kali, atau diberi notifikasi berlebihan.
- Sebagian guest tidak mau foto orang lain dipublikasikan. Privasi harus mudah dipahami.

### C. Usher / panitia penerima tamu
- "Gue harus bisa menerima tamu cepat, termasuk yang tidak punya QR, dan tidak mau antrean gara-gara internet."
- Butuh search nama, manual check-in, angka sudah hadir, anti-double-tap.

### D. Wedding organizer (buyer/influencer tahap berikut)
- Setup harus bisa didelegasikan, ada dry-run dan support. Keandalan hari H lebih penting daripada efek animasi.

---

## 4. Prinsip UX

1. **No-login guest path:** pasangan/admin login; tamu bisa mengirim tanpa akun dan tanpa memaksa identitas.
2. **One screen, one job:** RSVP, check-in, upload tidak diletakkan sebagai tiga CTA setara di setiap halaman.
3. **Native photo first:** gunakan pemilihan foto/kamera bawaan perangkat melalui `<input type="file" accept="image/*">`; mode `capture` adalah enhancement, bukan asumsi lintas browser.
4. **Preserve received bytes:** original yang diterima server disimpan tanpa downscale/re-encode; preview terpisah. Tidak menjanjikan file yang diberikan OS/browser selalu bit-for-bit sama dengan master kamera perangkat.
5. **Privacy first:** galeri couple-only secara default; reveal ke tamu merupakan opsi eksplisit.
6. **Inclusive:** tombol besar, kontras aman, teks Indonesia yang jelas, tidak hanya ikon, uji tamu lansia.
7. **Never falsely confirm:** status 'Uploaded' hanya setelah server memverifikasi objek tersimpan.
8. **Optional attribution:** QR meja adalah publik bagi tamu acara; mengaitkan unggahan ke RSVP hanya bila ada sesi/link personal yang valid atau pilihan identifikasi sukarela.
9. **Ceremony-sensitive:** jangan dorong tamu memotret di prosesi yang meminta suasana tanpa ponsel.

---

## 5. Alur utama end-to-end

```text
COUPLE SETUP
Event dibuat ──> undangan dipublikasi ──> daftar tamu diimpor
                                              │
PRE-EVENT                                      ▼
Guest terima tautan personal ──> RSVP ──> personal guest pass
                                              │
DAY-OF                                        ▼
Usher scan QR *personal* ──> checked-in (atau search nama/manual)
                                              │
VENUE                                         ▼
QR *komunal* di meja/signage ──> capture landing ──> native photo/gallery
                                              │
UPLOAD                                        ▼
Pilih file ──> preflight ──> direct upload ──> verify ──> confirm success
                                              │
AFTER EVENT                                   ▼
Couple review, approve/hide, star favourites ──> optional album reveal
                                              │
ARCHIVE                                       ▼
Couple download originals ZIP + optional highlights / extension
```

**Dua QR berbeda, satu pengalaman:**
- QR **personal** adalah credential check-in: hanya untuk pemegang undangan/rombongan yang dituju, jangan dicetak publik.
- QR **komunal** untuk kontribusi foto tanpa akun dan tanpa janji identitas. Jangan menyimpan data identitas RSVP otomatis hanya berdasar nama yang diketik.

---

## 6. Screen-by-screen UX spec

### Guest: sebelum hari H

**G01 — Personal Invitation `/i/:token`**  
Konten: nama pasangan, waktu/lokasi, sapaan undangan *bila token valid*, CTA tunggal **Konfirmasi Kehadiran**; opsi lihat lokasi; link privacy.  
State: link tidak valid/expired → halaman aman tanpa membocorkan daftar tamu; invitation boleh dibuka berulang.

**G02 — RSVP `/i/:token/rsvp`**  
Konten: Akan hadir? Ya/Tidak/Belum pasti (opsional); jumlah orang dibatasi alokasi undangan; konfirmasi satu layar.  
Aksesibilitas: satu action utama; hindari field yang tidak dibutuhkan.  
State: editable sampai batas waktu; duplicate submit idempotent.

**G03 — Guest Pass `/i/:token/pass`**  
Konten: QR personal, nama rombongan, jumlah undangan/pax, event/datetime, tombol simpan atau buka lagi.  
State: aman dari screen-capture leakage (tidak memuat email/nomor telepon lengkap); tombol 'Tamu tanpa QR? Hubungi usher'.

### Guest: selama hari H

**G04 — Capture Entry `/e/:eventSlug`**  
Konten: nama pasangan; singkat "Ada momen yang mereka lewatkan? Bagikan fotomu"; CTA **Ambil Foto** dan **Pilih dari Galeri**; optional link informasi siapa yang bisa melihat.  
State: event belum mulai → lihat countdown; upload ditutup → tombol nonaktif + informasi tanggal; internal browser bermasalah → instruksi buka Safari/Chrome.

**G05 — Capture / Photo Picker**  
Flow: native file picker/kamera; izinkan 1–10 foto per batch (angka awal untuk uji); tampilkan thumbnail dan total ukuran; tidak mengubah original.  
State: unsupported type → pesan jelas; permission denied/cancel → kembali ke G04.

**G06 — Upload Progress**  
Flow: setiap foto memperlihatkan `pending → uploading → verifying → uploaded/failed`; hasil parsial dipertahankan; Retry untuk file gagal; satu foto sukses tidak mengulang semua file.  
Copy: "Jangan tutup halaman sampai semua foto selesai" saat transfer aktif, dan **jangan** mengklaim upload akan terus berjalan jika tab ditutup.

**G07 — Success + Optional Note**  
Konten: "4 foto sudah tersimpan ✨"; CTA **Tambah Foto**; tautan opsional "Tulis pesan"; opsi *"Tandai ini fotomu"* hanya jika user ingin atribusi.  
State: tampil setelah verifikasi server; jika 2 dari 4 gagal, tulis 2 berhasil + 2 belum.

**G08 — Album / Reveal**  
Default: tamu belum bisa melihat unggahan tamu lain. Pilihan couple: private, live after moderation, atau reveal sesuai waktu.  
State: reveal countdown vs gallery; guest report photo; guest request delete own upload memakai session/claim yang sah.

### Usher: hari H

**U01 — Scanner**: login panitia; kamera scanner; attendee detail dari token; konfirmasi jumlah hadir; idempotent; feedback besar hijau/amber/merah tanpa mengandalkan warna saja.  
**U02 — Manual Fallback**: pencarian nama/pihak keluarga, no-QR walk-in, duplicate handling, catatan sinkronisasi; jika offline, butuh SOP kertas/cache terotorisasi sebelum implementasi offline scanning yang sebenarnya.

### Couple dashboard

**C01 — Setup Event**: nama, tanggal, timezone, venue, gallery visibility dan retention.  
**C02 — Guests + RSVP**: CSV import, guests, household/party, undangan terpakai, export.  
**C03 — QR & Print Kit**: unduh personal pass per tamu; QR komunal + desain table card/standing sign; test link sebelum cetak.  
**C04 — Event Health**: upload success/fail, total peserta upload, kapasitas, warning storage, quick support.  
**C05 — Private Gallery**: thumbnail mosaic, filter timeline/uploaders (attributed/anonymous), star, hide/delete, export.  
**C06 — Album Reveal + Export**: choose live/reveal/private, schedule setelah event, generate ZIP original, kebijakan retensi tampil eksplisit.

### Essential unhappy paths

- Tamu menerima link undangan orang lain → tidak otomatis memperoleh identitas pemegang link saat membuka communal QR.
- QR personal diteruskan → QR diperlakukan sebagai bearer token; usher wajib mengonfirmasi dan mencegah double check-in.
- Upload terputus/halaman ditutup → hanya file verified yang dinyatakan aman; guest dapat retry file belum sukses selama masih tersedia di file picker.
- Tamu tidak RSVP → usher manual check-in sesuai aturan couple.
- Ukuran HEIC terlalu besar/previews gagal → original tetap di storage jika valid; derivative worker retry + fallback placeholder.
- Foto inappropriate/private → initial couple-only gallery; host hide/delete; report + moderation sebelum public live wall.
- Link umum bocor → upload throttling, event-specific quotas, rotating link/closing, optional PIN, audit.

---

## 7. Scope PRD dan prioritas

### P0: must ship untuk pilot yang menggabungkan RSVP + foto

- Couple login, create one event, invitee CSV import + invite tokens.
- RSVP sederhana, guest pass personal dan usher check-in/search nama.
- Event common QR + native-camera/photo-library picker di web mobile.
- Upload original (JPEG, PNG, WebP; HEIC diterima hanya setelah pipeline preview lolos uji) ke object storage private.
- Short-lived presigned upload URL; finalization & server-side object verification.
- Progress per-file, retry, dedupe idempotent berdasarkan upload-session/object ID.
- Private gallery, thumbnails, date timeline, delete/hide, favourites manual.
- Export ZIP original, batas/masa simpan eksplisit, copy penjelasan privasi.
- Basic stats: undangan, RSVP, checked-in, uploaders, verified photos, failure.
- Android/iOS browser matrix + regression tests.

### P1: setelah pilot berhasil

- Couple-configured reveal (next morning / live) dan shareable gallery access.
- Photo prompts opsional (3–5 per event, schedule manual), printed QR templates.
- Captions dan guest messages, share after-event via WhatsApp manual.
- Better resumable upload untuk file/video lebih besar; guest self-delete.
- Moderation queue untuk publikasi.

### P2: hanya jika ada evidence

- AI blur/duplicate scoring, grouping by moment, highlight curation.
- Video, audio guestbook, film filters, digital photobook print.
- Seating arrangement, table-based missions, vendor/WO multi-tenant portal.
- Public live wall & complex guest permissions; real-time feature overload.

### Explicit non-goals MVP

- Instagram/TikTok social feed, gamified leaderboard, native app, PWA push notification, face recognition, advanced AI upscaling, photobooth AI, e-angpao, wedding budgeting, vendor marketplace, countless invitation themes.

---

## 8. Capture fidelity & upload architecture

### Hal yang benar tentang kualitas foto browser

`<input type="file" accept="image/*">` memungkinkan pemilihan foto dan, di banyak ponsel, kamera perangkat. Atribut `capture` bukan fitur seragam semua browser. Sumber: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/capture .

**Quality promise yang sah:** "Foto yang kami terima disimpan pada kualitas file aslinya, tanpa kompresi paksa pada master."  
**Jangan menjanjikan:** "Web kami selalu menerima bit original sensor kamera", karena browser/OS bisa mengonversi berkas sebelum diserahkan.

Server membuat **derivative thumbnail** dan **display JPEG/WebP** untuk browsing. File master tetap disimpan; bila original HEIC, user tetap dapat download original HEIC.

### Upload lifecycle

1. Browser mengambil file dan menampilkan preview lokal; validasi ukuran/ekstensi awal hanya UX.
2. Backend mengeluarkan `upload_session_id`, reserved object key non-predictable, URL presigned yang berumur pendek.
3. Browser mengirim file langsung ke object storage (tidak melewati application server).
4. Setelah PUT sukses, client memanggil endpoint finalize dengan session ID.
5. Backend melakukan HEAD/cek ukuran, object exists, file signature/media-type validation, ownership by session, quota; tandai `verified` hanya setelah lulus.
6. Worker membuat thumbnail dan display derivative, menghapus EXIF/geotag dari **derivative** (bukan master), lalu menandai `ready`.
7. Couple gallery memuat derivative; download master hanya melalui authorization dan short-lived URL.

Sumber presigned URL dan caveat: https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html . URL bearer yang sama dapat digunakan ulang sampai kedaluwarsa; gunakan unique object keys dan status idempotent.

### Keputusan teknis v0

- Photos only. Batas awal pengujian **25 MB per file**, **10 file per batch**, adjustable. Tinjau lagi setelah uji iPhone HEIC, Android JPEG, dan foto 48MP.
- Retry 1–2 kali + tombol manual. Jangan background upload palsu.
- HEIC/HEIF dites pada pipeline libheif/Sharp di server sebelum didukung secara resmi.
- Hindari browser canvas untuk mengolah master photo; browser boleh membuat preview lokal terpisah.
- CDN hanya untuk derivative/public assets yang diotorisasi; master tetap private.
- Khusus event saat venue Wi-Fi buruk, angka performa harus diukur; tidak ada jaminan 5 MB akan selesai dalam N detik di semua koneksi.

---

## 9. Engineering architecture (solo developer, minimal dependencies)

### Rekomendasi default: modular monolith, satu repo

```text
                    Browser guest / couple / usher
                                |
                         Next.js web app
                                |
                     Route handlers / domain
                         /       |        \
                   PostgreSQL  S3-compatible   background jobs
                     database   object store       / worker
                                         thumbnails / zip / cleanup
```

**Stack kandidat:**
- Web/full-stack: **Next.js + TypeScript** (mobile-first SSR, route handlers, admin pages).
- DB: **PostgreSQL** (guest party, RSVP, check-in, upload states, audit).
- Storage: **S3-compatible object storage** (AWS S3 atau R2 — pilih berdasarkan lokasi pengguna, harga, dan operasional); bucket private.
- Background jobs: sederhana dengan Postgres job table + worker proses tunggal, atau platform-native queue jika dibutuhkan; **jangan instal Redis hanya untuk 10 event pilot**.
- Image processing: worker `sharp`/tool HEIC compatible **setelah** tes device/mime; ZIP dibuat secara streaming/async agar tidak memori tinggi.
- Auth: host dan usher pakai login aman; guest pakai scoped, expiring, random invite/capability token. Jangan gunakan slug+nama sebagai authenticator.
- Observability: structured logs + upload success/error metrics, client funnel (tanpa metadata foto sensitif).

**Kapan memakai NestJS:** jika kebutuhan business logic/ops makin kompleks, tim backend terpisah, API dipakai banyak client, atau background/event workflows bertambah. Familiaritas NestJS memang plus, tetapi memisahkan Next.js + NestJS sejak pilot meningkatkan deploy/maintenance. Tidak perlu microservices/Kubernetes awal.

### Struktur repo

```text
rukisa/
  apps/
    web/           # Guest experience + couple console + usher
    worker/        # Background image derivative/export/cleanup
  packages/
    domain/        # Validation, permissions, business rules
    db/            # Schema, migrations, queries
    ui/            # Reusable UI kit (optional until duplication)
  infra/           # Deployment docs, env examples, object-storage policy
  tests/           # E2E critical journeys, fixture photos
```

### Minimal domain model

- `users(id, email, role)` — couple/co-hosts/staff.
- `events(id, owner_id, slug, date_start, date_end, timezone, upload_opens_at, upload_closes_at, gallery_visibility, retention_until)`.
- `event_staff(event_id, user_id, role)`.
- `guest_parties(id, event_id, display_name, invited_pax, invite_token_hash, access_scope)` — satu undangan dapat berlaku untuk rombongan.
- `rsvps(id, guest_party_id, status, confirmed_pax, responded_at)`.
- `checkins(id, guest_party_id, event_id, checked_in_pax, checked_in_at, usher_id, source)`.
- `upload_sessions(id, event_id, participant_id_nullable, token_hash, state, created_at, expires_at)`.
- `media(id, event_id, session_id, contributor_guest_party_id_nullable, storage_key, original_name, declared_mime, verified_mime, bytes, sha256_nullable, upload_state, moderation_state, taken_at_nullable, created_at)`.
- `media_derivatives(id, media_id, kind, object_key, status)`.
- `event_audit(id, event_id, actor_id_nullable, action, entity_id, created_at)`.
- `guest_messages` dan `photo_prompts` setelah P0/pilot jika data membuktikan kebutuhan.

**Data protection:** phone/email opsional dan tidak disisipkan ke QR; jangan expose daftar tamu lewat pencarian publik. Log/check-in dan media punya access control berbeda. Simpan original EXIF hanya dalam ruang private; display derivative dibersihkan. Beri owner kebijakan retensi dan akses export sebelum penghapusan. Perhatikan UU 27/2022 PDP; perlu tinjauan legal sebelum peluncuran komersial.

### API outline

```text
POST   /api/events                     host create
POST   /api/events/:id/guest-parties   import/create
GET    /api/invitations/:token         personalized invite (scoped)
PUT    /api/invitations/:token/rsvp    idempotent RSVP
POST   /api/checkins                  usher-only idempotent
GET    /api/events/:slug/capture      public event capture info
POST   /api/events/:id/uploads/init   quota + presigned URL
POST   /api/uploads/:id/finalize      verify stored bytes
GET    /api/events/:id/media          auth-gated gallery
PATCH  /api/media/:id                 host favorite/hide/moderate
POST   /api/events/:id/exports        async ZIP job
GET    /api/events/:id/exports/:job   status/download authorized
```

**Security invariants:** image signature/MIME validation; object key server-generated; event quota/rate limits; storage lifecycle cleanup for incomplete uploads; origin/CORS policy; SQL scoping by event+role; block cross-event media references; no arbitrary public read; revoke invite token; no personally identifying data in telemetry.

---

## 10. North-star metric dan observability

**North-star (pilot):** `meaningful_contributor_rate = unique guest contributors / checked-in guest parties` (untuk contributor beridentitas); untuk peserta anonim laporkan kontribusi per sesi dan jangan mengklaimnya sebagai tamu unik.

| Funnel/event | Definisi yang perlu diukur |
|---|---|
| `capture_page_opened` | QR umum benar-benar membuka capture screen |
| `capture_action_clicked` | Tap Ambil Foto/Pilih Galeri |
| `upload_started` | PUT pertama dimulai |
| `upload_verified` | Backend telah memverifikasi file benar-benar tersimpan |
| `upload_failed` | Kode masalah (network/timeout/type/quota/storage) |
| `guest_returned` | Tamu kembali ke capture dengan anonymous session yang sama |
| `rsvp_submitted` | RSVP valid tersimpan |
| `checkin_completed` | Kehadiran diverifikasi usher |
| `photo_favorited` | Foto diberi star oleh pasangan |
| `export_completed` | ZIP original valid disediakan |

**Indikator belajar, bukan janji performance:**
- P0 go/no-go: tidak ada kehilangan file yang sudah ditandai uploaded; semua unhappy path diuji.
- Target eksperimen: upload completion >= 95% untuk file <= 10 MB dalam *device/network test matrix yang ditetapkan*, bukan semua kondisi dunia nyata.
- Target eksperimen: >= 20–30% dari tamu hadir berkontribusi minimal satu foto jika attribution tersedia, **hipotesis yang perlu diuji**, bukan benchmark industri.
- Ukur `favorite_rate = favorited photos / verified photos` sebagai proxy untuk *worth keeping*, tapi interpretasinya dipengaruhi perilaku couple.
- Catat `scans → capture intent → upload verified` untuk menguji apakah hambatan terbesar awareness, UX, atau networking.

---

## 11. Pricing discovery (belum harga final)

**Fakta anchor lokal yang dipublikasikan:** TamuRapi RSVP Basic Rp99.000; Meraki Plus Rp149.000, Premium Rp299.000 dan add-on foto tamu Rp49.000/200; Our Wedding Link Luxury Rp280.000 dengan disposable camera; layanan online check-in Our Wedding Link mulai Rp650.000. Harga bisa berubah; cek lagi saat launch. Sumber vendor pada tabel kompetitor.

**Jangan langsung pakai harga tetap.** Uji 3 hipotesis paket dalam interview/landing page:

- **Memories / photo-only:** simulasi Rp199.000; capture, private gallery, download original, kapasitas dan retensi jelas.
- **Wedding Experience:** simulasi Rp399.000; photo + guest invitation/RSVP + self-managed check-in.
- **Event Plus:** simulasi Rp699.000; higher quota/retention, print kit, co-host dan event support ringan.

Harga di atas **angka eksperimen**, bukan rekomendasi jual final. Hitung COGS per event: GB original + derivative + backup/retention + request/egress/download ZIP + support + payment fees. Contoh perhitungan kapasitas, bukan biaya: `500 foto x 6 MB = 3 GB` originals, sebelum derivative dan export. Wajib cegah abuse biaya storage dan egress pada QR publik.

**Distribution test:** couple B2C lewat Instagram/TikTok + demonstrasi; partnership WO, venue, photobooth/dekor, dan undangan digital sebagai add-on (belum dibangun portal resell).

---

## 12. Pilot dan research plan

### Discovery interviews (dua minggu; sample kecil, bukan market survey)
- 8–12 pasangan menikah dalam 12 bulan berikutnya.
- 5 pasangan yang baru selesai menikah, fokus foto tamu dan pengalaman QR.
- 10–15 calon tamu lintas usia/OS; include minimal 3 tamu yang kurang nyaman teknologi.
- 3 WO/usher/vendor untuk proses check-in dan kesiapan venue.

**Pertanyaan couple (hindari leading):**
1. Setelah menikah, dari mana foto tamu biasanya terkumpul? Tunjukkan contoh cara yang pernah dipakai.
2. Seberapa repot mengumpulkan foto dan berapa banyak yang benar-benar dicetak/disimpan?
3. Pernah pakai QR photo upload? Yang berhasil/gagal apa, dan bagaimana venue internetnya?
4. Undangan digital, RSVP, dan check-in saat ini pakai apa? Apakah berpindah vendor itu masalah?
5. Kalau cuma boleh pilih: lebih banyak foto, original quality, kurasi cepat, atau RSVP satu platform — kenapa?
6. Berapa yang pernah dibayar untuk solusi yang ada, dan siapa yang memutuskan membeli?

**Usability task tamu:** berikan QR umum tanpa tutorial lalu minta unggah dua foto, salah satunya HEIC jika tersedia. Ukur waktu dan drop-off; ulangi dengan mode RSVP personal dan usher QR pass. Jangan tanyakan "suka desainnya?" terlebih dahulu — observasi tindakan.

### Pilot bertahap

**Sprint 0 (4–7 hari):** interview awal, clickable prototype G04–G07, technical upload spike lintas OS.  
**Sprint 1 (1–2 minggu):** event creation, photo-only QR, direct-to-storage original, private gallery, thumbnail.  
**Sprint 2 (1–2 minggu):** RSVP personal + guest pass + usher check-in + operational fallback.  
**Sprint 3 (1 minggu):** end-to-end export, moderation, event copy, print kit, pilot rehearsal.  
**Pilot (2–3 event):** kumpulkan data performa dan pengalaman couple; jangan ada janji 24/7 support jika belum punya operasi.

Estimasi bersifat kasar untuk developer berpengalaman dan bisa berubah oleh kendala HEIC/upload serta observability.

### Acceptance/regression test minimum

1. iPhone Safari: HEIC/JPEG photo picker, capture, transfer, open derivative, download original.
2. Android Chrome: photo picker/camera, 10-file upload, retry dua gagal, satu sukses.
3. Samsung Internet dan in-app WhatsApp/Instagram webview: fallback URL/browser help ketika picker gagal.
4. Test dengan network throttling/terputus setelah 60% upload; upload tidak diakui selesai.
5. Upload 2 kali finalize session yang sama → 1 media record.
6. Satu undangan RSVP 2 pax lalu usher check-in 1 pax (atau dua kali scan): jumlah hadir tidak mengganda.
7. Akses QR undangan A tidak boleh membuka data private B atau daftar semua tamu.
8. User anonymous tidak bisa baca original media di bucket.
9. Guest upload URL expired/reused setelah verification → tidak menciptakan media baru/overwrite hasil.
10. Host export ZIP valid, file count cocok dengan media terverifikasi, bytes/hash original utuh.
11. Event upload closed/quota exhausted → error ramah dan konsisten.
12. Delete media → akses gallery hilang; purge storage sesuai lifecycle yang diumumkan.
13. Tamu menolak permission kamera tetap bisa pilih file dari galeri.
14. Foto sensitif yang belum dimoderasi tidak tampil pada public/live gallery.

---

## 13. Desain visual (direction, belum mockup)

**Karakter:** editorial wedding album, bukan dashboard SaaS; elegan dan hangat, banyak whitespace, rounded secukupnya, transisi ringan dan hormati `prefers-reduced-motion`.

**Konsep tema pertama:** `Ivory Film` — background warm ivory, ink charcoal, accent sage/terracotta lembut, large editorial serif hanya untuk nama pasangan/headline, sans serif yang kontras untuk tombol dan form. Tidak memaksakan film filter pada foto master.

**Gallery:** masonry adaptif pada desktop, 2 kolom di mobile jika thumbnail cukup jelas; media tersembunyi sampai ready; lazy-load; image aspect-ratio tetap untuk menghindari layout shift.

**Microcopy:**
- Scan signage: **"Ada momen yang kami lewatkan? Bagikan dari sudut pandangmu."**
- Guest capture CTA: **"Ambil foto" / "Pilih dari galeri"** (hindari "Start mission" sebagai CTA wajib).
- Partial upload: **"3 foto tersimpan, 1 belum berhasil. Coba lagi?"**
- Success: **"Makasih! 4 foto kamu sudah aman tersimpan."**
- Guest privacy: **"Foto kamu hanya bisa dilihat pasangan sampai mereka memilih membagikan albumnya."**
- Next-morning reveal: **"Kemarin, lewat mata orang-orang yang hadir."**

**Gunakan dua artefak fisik:** invitation/guest pass personal dan table QR untuk foto; jangan satu QR cetak yang membingungkan.

---

## 14. Decisions needed sebelum coding produksi

- [ ] Pilih nama produk/branding dan target market (premium B2C wedding atau white-label untuk WO).
- [ ] Tetapkan apakah MVP komersial perlu **check-in sejak v1**, atau photo-only pilot lebih dulu.
- [ ] Tetapkan kuota media per event dan durasi retensi setelah menghitung unit economics.
- [ ] Tentukan siapa yang boleh melihat foto dan bagaimana consent diekspresikan.
- [ ] Putuskan cara export dan backup; jangan klaim "selamanya" tanpa strategi biaya.
- [ ] Test HEIC support serta batas ukuran sebelum membuat janji original file fidelity.
- [ ] Run 2–3 pilot acara nyata dan ukur funnel daripada menambah AI/film filter.

### Top 5 risiko

| Risiko | Mitigasi pertama |
|---|---|
| Upload gagal di venue / browser | Presigned direct upload, retry, truthful status, venue/device test |
| Partisipasi rendah | Bukan hanya QR: print kit + MC mention + thank-you link sesudah event |
| QR publik disalahgunakan | Quota, throttle, optional PIN, moderation, close/rotate link |
| Privasi dan kesalahan atribusi | Couple-only default, anonymized session, token scope yang jelas |
| COGS tinggi dari original/ZIP | Kuota/retensi jelas, usage dashboard, asynchronous export |

---

## 15. Sumber tambahan dan catatan

- Reddit partisipasi QR: https://www.reddit.com/r/weddingplanning/comments/1m05xvl/qr_code_for_pictures_worth_it/
- Reddit perbandingan QR vs after-event upload: https://www.reddit.com/r/weddingplanning/comments/1r77m8d/photo_qr_code/
- Reddit guest photo realism: https://www.reddit.com/r/weddingplanning/comments/1tnmoic/for_those_whove_already_had_your_wedding_how_did/
- POV App Store user reviews: https://apps.apple.com/us/app/pov-disposable-camera-events/id1636032890?see-all=reviews
- Wedibox Trustpilot (slow upload, browser issues, positives): https://www.trustpilot.com/review/wedibox.com
- MDN HTML capture: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/capture
- AWS S3 presigned URL security: https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html
- AWS S3 multipart upload: https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html

**Rekomendasi build:** mulai dengan *photo upload vertical slice* yang kualitasnya bisa dibuktikan di device asli. RSVP dan check-in adalah pendamping kuat, bukan alasan untuk menunda tes upload. Jika foto gagal di hari H, branding dan seluruh fitur lain tidak menyelamatkan produk.
