# Rukisa: QA Matrix

Legend: ✅ verified, with what verified it · ⬜ **not tested**

## Milestone 2.3: original photo export (11 Oct 2026)

**`pnpm test`:** 94 of 94 passed against PostgreSQL 18. The new cases are:

- **Names:** no traversal, reserved or control characters; ASCII-only (accents folded); extension follows the verified type; duplicates from different phones stay distinct and ordered.
- **ZIP writer** (checked with an independent reader):
  - STORE method and CRC-32 on every entry; byte-identical data; root folder and checksum list.
  - Forced ZIP64 records, with the size estimate still an upper bound.
  - A 48 MB entry streamed in 64 KB chunks.
  - A same-size corrupted original, a truncated original and a read error each abort the archive and leave no file.
- **All vs favourites:** hidden photos included; deleted, pending and other events' photos excluded; HEIC exported byte-for-byte; repeated requests reuse the queued export; an unchanged ready archive is reused; cross-event status and download → not found.
- **Validation:** unknown scope → 400; nothing to export → 409; malformed ids never reach the database.
- **Deletion → invalidation:** for ready and in-progress builds; also without the immediate hook (download re-check plus the cleanup job); only the archive is removed, the other photos' originals and previews stay.
- **Failures:** a missing original → `failed missing_originals`; a corrupted original → `failed corrupted_original`; not enough disk → `failed insufficient_space` before writing; transient storage errors retry 4 times, then `failed error`, with no temp files left.
- **Recovery:** a worker crash mid-build is reclaimed after the lease and completes (attempt 2), and the state survives a new database connection.
- **Concurrency:** a second build is deferred while a slot is busy, without using an attempt, then completes.
- **Expiry and cleanup:** a past-TTL archive is shown expired and refused at once, then the task plus cleanup delete it; originals and previews are untouched; a newer archive supersedes the older one.
- **Downloads:** Range / If-Range / 416; range parsing.
- **Storage:** export keys can only be written by `putFile`, never mix with `events/`, and support ranged reads.

**Browser run:** a headless Chromium 1243 production build (`next start`), with 30 photos seeded through the guest protocol (including a real HEVC HEIC, a 4032×3024 JPEG, duplicate names and the name `../../evil:name?.jpg`), passed **53 of 53 checks** with no console errors.

| Case | Result |
|---|---|
| Empty gallery: no export panel. No favourites: explained, no button | ✅ |
| Panel collapsed by default; Enter on the summary opens it; counts "25 foto · 11,6 MB · termasuk yang disembunyikan" and "4 foto" | ✅ |
| **Real progress:** with one original locked by Windows (`FileShare.None`), the UI showed "Menyiapkan 17 dari 25 foto…". The read failed and the attempt was retried (job `2 done`), never shipped incomplete | ✅ |
| Ready: "Siap · 25 foto · 11,6 MB. Tersedia sampai 12 Okt 2026, 18.52 WIB." Browser download named `Rukisa_Laras-Bima_semua-foto_2026-12-05.zip` | ✅ |
| **Extracted with Windows `tar` and with `Expand-Archive`:** 25/25 (all) and 4/4 (favourites) originals byte-identical to storage and to the upload SHA-256; one root folder; `SHA256SUMS.txt` matches | ✅ |
| Hidden photos included; deleted photos and the other event's photos excluded; HEIC byte-for-byte | ✅ |
| Names `0021_IMG_0001.JPG` / `0022_IMG_0001.JPG` (duplicates), `0025__.._evil_name_.jpg` (hostile name neutralised; nothing extracted outside the root folder) | ✅ |
| No session → 401 (download and status); another event's path → 404; malformed id → 404; cross-origin POST → 403 | ✅ |
| Headers `private, no-store`, `application/zip`, attachment, `Accept-Ranges`; `Range: bytes=0-99` → 206 with exactly those bytes | ✅ |
| Status API contains no storage keys or paths; the archive lives under `objects/exports/`, outside `public/` | ✅ |
| Repeated request with nothing changed → same ready export (200) | ✅ |
| Delete a photo → that export `invalidated` at once (the favourites export stays ready); stale link → 410 (API) or back to the gallery with an explanation (browser); archive file deleted by the cleanup job | ✅ |
| Past expiry → shown "sudah kedaluwarsa", download 410, file deleted; originals and previews untouched | ✅ |
| Original removed from disk outside the app → `failed missing_originals`, explained with "Coba lagi", no archive left | ✅ |
| **Restart:** app and the PostgreSQL container restarted → export still `ready`, archive SHA-256 identical | ✅ |
| 375 px: processing, ready, collapsed and failed states without horizontal overflow; export controls ≥ 44 px tall | ✅ |
| Regression: gallery thumbnails render; a guest upload verifies; a new photo marks the ready archive as outdated | ✅ |

**ZIP64 interoperability** (scratch script using the app's writer):

- Forced-ZIP64 archive: Windows `tar` 3/3 and `Expand-Archive` 3/3 byte-identical.
- Non-ASCII names: `tar` skipped 2 of 3 entries ("unreadable filename"), `Expand-Archive` extracted 3/3. This led to the ASCII-only naming rule.
- **Real 4.30 GiB archive:** 176 × 25 MiB generated entries, written in 21 s at 95 MiB RSS.
  - bsdtar 3.8.8 listed 177 entries and streamed all 176 photos to a matching SHA-256 ✅
  - .NET `ZipFile` hashed 176/176 entries identical, including those past the 4 GiB offset ✅
  - The file was deleted after the check.

### Physical device checklist (Milestone 2.3)

None of these were performed: **no physical iPhone, Android device or screen reader was available.** Every row is **NOT TESTED**.

**Setup:**

1. Run `pnpm dev` with `RUKISA_DEV_ORIGINS=<LAN IP>` and `RUKISA_PUBLIC_BASE_URL=http://<LAN IP>:3000` (see README).
2. Create an event and open its QR on a laptop.
3. Use real photos taken on each phone just before the test, not downloaded images.
4. Note the device model, OS and browser version for every row.

**Integrity check, used by the ZIP rows:**

1. Extract the archive on a computer.
2. Run `shasum -a 256 -c SHA256SUMS.txt` (macOS/Linux) or the README's PowerShell line inside the folder.
3. For a few photos, compare the listed checksum with "SHA-256 file asli" on the photo's detail page in the dashboard (the first 16 characters are shown; hover for the full value).

| # | Device / browser | Steps | Expect | Status |
|---|---|---|---|---|
| D1 | iPhone Safari (iOS 17+) | Scan QR → **Ambil Foto** → take a photo → send | Camera opens; photo verified in the dashboard; stored type noted (HEIC or JPEG, depends on Camera → Formats) | ⬜ NOT TESTED |
| D2 | iPhone Safari | **Pilih dari Galeri** → multi-select 5 photos, including Live Photo, Portrait and an older HEIC | All 5 verified; no duplicates; per-file progress | ⬜ NOT TESTED |
| D3 | iPhone Safari, Camera set to "High Efficiency" | Upload 2 HEIC photos | Stored type `image/heic`; gallery tile shows the HEIC fallback (no broken image); detail page: native HEIC display or fallback, note which; "Unduh asli" gives the original bytes | ⬜ NOT TESTED |
| D4 | iPhone Safari, Camera set to "Most Compatible" | Upload 2 photos | Stored type `image/jpeg`; previews generated | ⬜ NOT TESTED |
| D5 | Android Chrome (Pixel or Samsung) | Scan QR → camera capture → send; then multi-select 10 from Photos | Camera opens; 10/10 verified; per-file progress | ⬜ NOT TESTED |
| D6 | Android Chrome | Upload JPEG photos; if the device saves HEIF (some Samsung models), upload one | JPEG previews generated; a HEIF stays original with the fallback | ⬜ NOT TESTED |
| D7 | iPhone + Android | Start a 10-photo batch, enable airplane mode at about 50%, wait, disable it, use retry | No false "Tersimpan"; failed files retry; final dashboard count equals the files actually sent | ⬜ NOT TESTED |
| D8 | iPhone + Android | Lock the screen or switch apps mid-upload, then return | Upload resumes or offers retry honestly; no duplicate photos | ⬜ NOT TESTED |
| D9 | iPhone Safari + Android Chrome (dashboard) | Gallery: scroll 300+ photos, tap the favourite star, **Pilih** → select by tapping tiles → bulk hide/delete; open the detail page and swipe or use the arrows | Taps hit the intended tile; sticky bulk bar not hidden by the browser toolbar; no accidental deletion (confirmation dialog) | ⬜ NOT TESTED |
| D10 | iPhone VoiceOver | Guest flow; then dashboard gallery, selection mode, delete dialog, **Unduh foto asli** panel | Buttons and checkboxes announced with labels; upload progress and "Menyiapkan k dari n foto…" announced (live regions); dialog traps focus and Batal is the default | ⬜ NOT TESTED |
| D11 | Android TalkBack | Same as D10 | Same as D10 | ⬜ NOT TESTED |
| D12 | iPhone Safari (dashboard) | **Unduh foto asli** → Semua foto → Siapkan ZIP → wait for "Siap" → **Unduh ZIP** → open Files → Downloads → tap the ZIP | Download completes; the Files app extracts one folder "<Nama> & <Nama> - Semua foto"; photo count equals the dashboard count; HEIC opens in Photos/Files; integrity check passes | ⬜ NOT TESTED |
| D13 | Android Chrome (dashboard) | Same as D12; extract with Files by Google | Same as D12; note whether the device's extractor handles a large ZIP | ⬜ NOT TESTED |
| D14 | iPhone + Android, weak Wi-Fi or mobile data | Start downloading a large archive (≥ 300 MB), toggle the network mid-download, then resume from the browser's download list | Download resumes (Range) or restarts cleanly; the final file passes the integrity check; no corrupted ZIP accepted silently | ⬜ NOT TESTED |
| D15 | Desktop Windows Explorer "Extract All", macOS Archive Utility | Extract a real archive | Same file names and bytes as `SHA256SUMS.txt` lists | ⬜ NOT TESTED (Windows `tar` and `Expand-Archive` were tested; Explorer and macOS were not) |
| D16 | Any device, after 24 h | Open an old "Unduh ZIP" link | Gallery with "sudah tidak tersedia"; **Siapkan lagi** works | ⬜ NOT TESTED on a device (verified in Chromium with a moved expiry) |

## Milestone 2.2: gallery management (11 Oct 2026)

**`pnpm test`:** 74 of 74 passed. The new cases are:

- favourite/hide persistence and filters
- guest-visible view excludes hidden photos
- bulk validation
- partial failure, plus cross-event ids reported `not_found`
- double deletion
- reads revoked at once
- cleanup removes the original and derivatives and scrubs the tombstone
- filesystem delete failure: retries → `failed` → host retry → `deleted`
- a delete that silently leaves the file is not counted as success
- crashed cleanup reclaimed after the lease
- preview render racing a deletion (no resurrected files)
- cleanup waits for a running preview job
- abandoned uploads expire (bytes removed, verified photos untouched)
- reconcile: dry run vs apply; unknown originals never removed
- temp-file listing is path-safe

**Browser run:** a headless Chromium production build with 320 + 4 photos seeded through the guest protocol passed all 33 checks.

| Case | Result |
|---|---|
| Large gallery: 48 tiles/page, 7 pages, counts; page load ~0.5 s; lazy thumbnails only (36 of 48 on first view, 34 KB) | ✅ |
| Thumbnails `private, no-cache` + ETag: repeat views cost ~300 bytes of headers | ✅ |
| Empty gallery and empty "Favorit" filter states | ✅ |
| Favourite star: instant, persisted after reload; with the API blocked it rolls back and says "Gagal disimpan" (DB unchanged) | ✅ |
| Keyboard: Space on a focused tile selects it; dialog focuses "Batal"; Escape cancels without deleting | ✅ |
| Bulk favourite (3), bulk hide (2) with dimmed + badged tiles; guest-visible view drops them | ✅ |
| Partial failure: a selected photo deleted elsewhere → "2 foto disembunyikan … 1 foto tidak bisa diubah" | ✅ |
| Select all across 7 pages → bulk favourite/unfavourite of 319 photos (~0.3 s) | ✅ |
| Bulk delete: thumbnails 404 immediately; original + thumb + preview verified gone from disk; "sudah dihapus permanen" only afterwards | ✅ |
| Double delete → `already_deleting`, still one cleanup job | ✅ |
| **Real file lock (Windows `FileShare.None`)**: cleanup gets EBUSY, stays `deleting`, retries; UI says still in progress; forced `failed` → "Coba hapus lagi" → verified deletion | ✅ |
| No session → 401; cross-origin → 403; A's photos via event B → per-photo `not_found`; unknown event → 404; bad action → 400 | ✅ |
| Detail page: hide badge persists; delete → back to gallery, photo page 404 | ✅ |
| HEIC detail in Chromium: no native decoder → fallback text, no broken image | ✅ |
| 375 px: gallery and selection mode without horizontal overflow; screenshots reviewed (mobile toolbar reworked after review) | ✅ |

**Not tested:** Safari/iOS (including HEIC native display), real touch devices, and screen readers (VoiceOver/TalkBack).

## Milestone 2.1: image pipeline (11 Oct 2026)

**`pnpm test`** ran 61 tests (`sharp` 0.35.5, PostgreSQL 18.6), and all 61 passed. They use real encoded images: JPEG with EXIF orientation 6 and GPS, PNG with alpha, WebP, corrupt and truncated JPEG, plus the committed real HEVC HEIC. They cover:

- Orientation, checked by pixel colours after rotation.
- 400/1600 px bounds with no upscaling, and alpha preserved.
- No EXIF, GPS or camera make in derivatives, while the private original keeps its EXIF.
- Original bytes and sha256 unchanged after processing.
- One job per photo, with duplicate execution harmless.
- `SKIP LOCKED` exclusivity.
- A transient failure retried after backoff, then succeeding; exhausted retries ending as `failed`.
- A corrupt image giving `failed` with no retry and the original kept.
- HEIC giving `unsupported` with the original kept.
- A crashed worker's lease being reclaimed.
- Host retry, scoped to the photo's own event.
- Storage key restrictions: originals can never be written server-side.

**Browser run:** a headless Chromium production build with the inline worker passed 23 checks: 19 in the upload phase, then 4 after a server restart.

| Case | Result |
|---|---|
| Guest uploads 7 files (oriented JPEG + GPS, PNG alpha, WebP, HEVC HEIC, corrupt JPEG, two ~1 MB JPEGs) → all 7 verified in ~0.3–0.6 s | ✅ |
| Gallery shows "Menyiapkan pratinjau", refreshes itself, then shows thumbnails; tiles request only `?v=thumb` | ✅ |
| HEIC tile "Pratinjau belum didukung"; corrupt tile "Pratinjau gagal dibuat"; HEIC thumbnail URL → 404 | ✅ |
| Detail preview is the orientation-corrected 800×1600 WebP; preview bytes contain no EXIF/make/GPS; original download byte-identical with EXIF intact | ✅ |
| HEIC detail explains, and the original download is byte-identical | ✅ |
| "Coba buat ulang pratinjau" re-runs the job and settles back to failed for an undecodable file | ✅ |
| Derivatives: other event's media → 404, unknown variant → 400, no session → 401, unknown id → 404 | ✅ |
| **Restart:** server stopped → 12 legacy photos imported (12 jobs queued, no worker) → server started → backlog processed: 11 thumbnails + the 14-byte JPEG shell marked failed | ✅ |
| Legacy gallery transferred **60 KB of thumbnails vs 11.1 MB of originals** | ✅ |
| Gallery at 375px: no horizontal overflow; screenshots reviewed at 375/1440 | ✅ |

**Not tested:** real iPhone HEIC (beyond the tiled-grid HEVC check), real camera EXIF variants (HDR gain maps, Display-P3), and processing time for hundreds of 48 MP photos.

## Milestone 2 (11 Oct 2026)

**`pnpm test`** ran 46 tests against PostgreSQL 18.6, and all 46 passed. They cover:

- Concurrent finalize from two service instances.
- Concurrent init calls staying within the quota.
- The pause switch and the upload window.
- Event create/update/rotate, plus a stranger host being unable to read or change an event.
- Persistence across a new connection pool.
- Migrations: idempotent re-runs and detection of edited files.
- Legacy import: dry run, idempotency and missing-file report.
- Host session v2, origin checks and the safe post-login redirect.
- Domain validation (event input, time zones, capture codes).

**Browser run:** a headless Chromium production build against an isolated `rukisa_qa` database passed all 46 checks. Screenshots at 375px and 1440px were reviewed.

| Case | Result |
|---|---|
| Landing: no overflow at 375/1440; mobile menu opens and closes with Escape; one h1; nav anchors resolve | ✅ |
| Dashboard without session: `/host` → `/host/login`; media and QR routes → 401; cross-origin login POST → 403 | ✅ |
| Wrong key shows error; correct key → empty state ("Belum ada acara.") on desktop and mobile | ✅ |
| Create event: empty submit shows field errors; valid submit → event page with capture link and QR; QR SVG download | ✅ |
| Guest upload on the new event: injected PUT failure → 1 auto retry → partial → "Coba Lagi" → 3 verified | ✅ |
| Overview counts, recent strip, gallery, detail ("Foto 2 dari 3"), download is the byte-identical original (sha256) as an attachment | ✅ |
| Settings: pause → guest page explains, init 403; window validation error; resume → init 201 | ✅ |
| Rotate link: confirmation required; old link 404, new link 200 | ✅ |
| Isolation: A's media via event B → 404 (API and detail page); finalize of A's upload via B's link → 404; unknown event → not found | ✅ |
| Legacy `media.json` import: 15 records, second run inserts 0; 12 legacy photos render from original files | ✅ |
| Broken resource: original deleted from disk → gallery fallback; detail says file missing, no download; media route 404 | ✅ |
| `docker compose restart` and `down` + `up`: same events and counts afterwards (named volume) | ✅ |
| DB stopped: dashboard and guest page show branded, recoverable errors; after restart the dashboard recovers | ✅ |
| Logout → media route 401 | ✅ |

**Not tested yet:** real iOS/Android devices for the dashboard and landing page, screen readers, Safari/Firefox rendering of the native date/datetime inputs, and dashboard performance with hundreds of full-size originals (no thumbnails yet).

## Milestone 1 (10 Oct 2026)

## Automated (verified)

| Case | How verified | Result |
|---|---|---|
| Signature detection (JPEG/PNG/WebP/HEIC/HEIF; rejects AVIF, video, text, truncated) | `pnpm test` | ✅ |
| Signed PUT: exact bytes stored; tampered/expired URL refused; no overwrite on replay; oversize/undersize body discarded; path traversal refused | `pnpm test` | ✅ |
| Happy path init → PUT → finalize, sha256 recorded | `pnpm test` + browser run | ✅ |
| Finalize idempotent, including concurrent calls (1 record) | `pnpm test` + HTTP check | ✅ |
| Finalize before bytes → `object_missing`, never success | `pnpm test` + HTTP check | ✅ |
| Non-photo bytes named `.jpg` → rejected + deleted | `pnpm test` + browser run | ✅ |
| Quota exhausted / upload window closed / unsupported type / too large at init | `pnpm test` | ✅ |
| Expired upload cannot be finalized | `pnpm test` | ✅ |
| Cross-event finalize/read blocked; pending media unreadable | `pnpm test` + HTTP check | ✅ |
| Host session: tamper, foreign secret, expiry; login limiter | `pnpm test` | ✅ |
| Client queue: preflight skips, partial failure, retry only retryable, success only after verify | `pnpm test` | ✅ |

## Browser run (headless Chromium 1243 over CDP, production build, local demo storage)

| Case | Result |
|---|---|
| 375×812 (touch emulated): landing, picker, preview, per-file progress, partial, retry, completed | ✅ screenshots reviewed |
| Injected network failure on one PUT: 1 automatic retry, then "Coba lagi"; other photos unaffected | ✅ |
| Offline during send: honest failure + offline copy; retry after reconnect succeeds | ✅ |
| Stored originals byte-identical to picked files (sha256) | ✅ |
| Skipped files explained (non-photo, > 25 MB) | ✅ |
| beforeunload guard while sending | ✅ (event-level check, not a real tab close) |
| 1440×900: landing, selection, completed; host login error; host gallery | ✅ screenshots reviewed |
| Host gallery 375px; no horizontal overflow at 375/1440 | ✅ |
| Media read without session → 401; forged cookie → 401; rejected/pending → 404 | ✅ |

## Manual device matrix (none of these tested yet)

To test from a phone on the same Wi-Fi, run the dev server and set `RUKISA_DEV_ORIGINS` (see README).

| # | Device / browser | Steps | Expect | Status |
|---|---|---|---|---|
| 1 | iPhone Safari (iOS 17+) | Pilih dari Galeri → 3 photos incl. one shot as HEIC | All saved; note whether the stored type is JPEG or HEIC (check host gallery label) | ⬜ |
| 2 | iPhone Safari | Ambil Foto → take photo → Kirim | Camera opens, photo saved | ⬜ |
| 3 | iPhone Safari | Deny/cancel camera | Returns to landing, gallery still works | ⬜ |
| 4 | Android Chrome | 10-photo batch | 10 saved, progress per file | ⬜ |
| 5 | Android Chrome | Airplane mode at ~50% of a batch, then back | Partial + retry; no false "Tersimpan" | ⬜ |
| 6 | Samsung Internet | Gallery pick + send | Saved | ⬜ |
| 7 | WhatsApp in-app browser (iOS + Android) | Open link from chat | Picker works, or in-app hint helps | ⬜ |
| 8 | Instagram in-app browser | Open link from DM/bio | Hint shown; picker behaviour noted | ⬜ |
| 9 | Older low-RAM Android | 10 × 12 MP previews | No crash/tab reload during preview | ⬜ |
| 10 | Real venue-like weak Wi-Fi | 5 × ~5 MB photos | Stall → retry path works; record timing | ⬜ |
| 11 | Screen reader (VoiceOver / TalkBack) | Full flow | Status heading focus + live counts announced | ⬜ |
| 12 | 200% text zoom / large font setting | Landing + selection | No clipped labels; actions reachable | ⬜ |
| 13 | HEIC original in host gallery on Safari vs Chrome | Open + "Unduh asli" | Placeholder tile; download is original bytes | ⬜ |
