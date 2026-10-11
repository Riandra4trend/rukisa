# Rukisa: QA Matrix

Legend: ✅ verified, with what verified it · ⬜ **not tested**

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
