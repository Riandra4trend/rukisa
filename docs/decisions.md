# Rukisa — Decision Log

*Initialized 10 October 2026. Keep entries factual, concise, dated, and distinguish approved choices from hypotheses.*

## Approved/accepted project choices

- **Name:** Rukisa (approved **working brand**, not trademark/domain clearance).
- **Art direction:** Quiet Evergreen / Ivory Film; Forest `#232A24`, Ivory `#F5F0E7`, Champagne `#D8C7A9`. See `BRAND_GUIDE.md`.
- **Product focus:** Guest-contributed authentic moments around a wedding, with RSVP/check-in integration planned later.
- **Engineering style:** Solo-developer-friendly, TypeScript, pnpm, modular monolith, minimal dependency changes, no unnecessary platform complexity.
- **First implementation milestone:** Reliable photo contribution vertical slice + minimal protected host verification gallery if credentials/integration exist.
- **Privacy:** Host gallery private by default, communal contributions no login and no forced identity, original received bytes preserved.

## Milestone 1: guest photo upload slice (10 Oct 2026)

**Status:** working prototype in **demo mode**. No production storage, database or couple accounts exist yet.

### Accepted for this slice (reversible)

- **Baseline:** pnpm workspace with `apps/web` only, running Next.js 16.4 (App Router), React 19.3 and TypeScript 6.0. TypeScript 7 is the current "latest" release, but typescript-eslint supports only versions below 6.1. Linting uses ESLint 9 with `eslint-config-next`, because `eslint-plugin-react` does not support ESLint 10 yet. There are **no other dependencies**.
- **Tests:** built-in `node:test` with Node's native TypeScript stripping (Node 22.18 or later), so there are no test dependencies. Modules under test use relative `.ts` imports and erasable-only syntax.
- **Upload protocol:**
  1. `init` validates the claimed type and size and the event quota, generates the object key on the server, and returns a signed PUT URL valid for 15 minutes.
  2. The browser PUTs the bytes directly to storage. Uploads never overwrite an existing object.
  3. `finalize` checks that the object exists, has the exact declared size and has a photo signature (magic bytes), then records its sha256. It is idempotent and locked per upload.
  4. Only after finalize does the UI say **Tersimpan**. Bytes that fail verification are deleted.
- **Limits (PRD test values, not validated):** 25 MB per file, 10 files per batch (enforced client-side), and an event quota of 500. The quota counts verified uploads plus pending uploads that haven't expired.
- **Client reliability:**
  - 2 uploads run in parallel.
  - Transient errors get 1 automatic retry.
  - An upload with no progress for 45 s counts as stalled.
  - Finalize is retried up to 3 times without re-sending the bytes.
  - Guests can retry one photo or all failed photos.
  - A beforeunload prompt warns before closing the tab while photos are sending.
  - Nothing claims that uploads continue in the background.
- **Communal link `/e/<captureCode>`:** the code is a rotatable, contribute-only capability and never grants read access. Pages are `noindex` and sent with `Referrer-Policy: same-origin`.
- **Demo boundary (`RUKISA_STORAGE_DRIVER=local`):**
  - Originals go to `<dataDir>/objects` through `/api/demo-storage`, a signed and expiring PUT endpoint that mirrors a presigned S3 PUT. Records went to `<dataDir>/media.json` (*superseded by PostgreSQL in Milestone 2*).
  - Every guest and host screen shows a "Mode demo" strip.
  - This is not production storage: there is no replication, backup or lifecycle cleanup, and it assumes a single process.
- **Host access (demo):**
  - One shared `RUKISA_HOST_ACCESS_KEY` is exchanged for an HMAC-signed, HttpOnly, event-scoped session cookie that lasts 12 hours (*host-scoped since Milestone 2*).
  - Rotating the key or the secret ends every session.
  - The gallery is disabled when no key is set.
  - Media reads return 401 without a session and 404 for media outside the event or not verified.
  - This does **not** replace couple accounts.

### Design: composition (brand identity unchanged)

Three layout directions were considered within Quiet Evergreen / Ivory Film:

1. **Journal Page (selected).** A single-column editorial page with large serif names, one prompt, and two actions in thumb reach. The guest's own photos become the hero in a numbered contact sheet (01, 02…). On desktop the intro sits as a sticky left column with the sheet on the right. It is the simplest option, has no hero-image dependency and suits weak connections.
2. **Full-bleed Cover.** A host photo as the full-screen hero, with ivory names over it and actions in a forest bottom sheet. Rejected for now: it needs a host photo (none in this slice, and stock is not allowed), costs bandwidth on venue Wi-Fi, gives unreliable overlay contrast, and makes the page dark-dominant.
3. **Darkroom Contact Strip.** A forest "darkroom" with a horizontal film strip, frame counters and sprocket details. Rejected: horizontal scrolling is hard for older guests, the guide warns against skeuomorphic film props, and heavy dark surfaces suit admin screens rather than guest flows.

Reference observations came from a text-only research pass, so no screenshots were reviewed:

- Wedibox offers an upload-only page with a single main button, tells guests to keep the page open, and warns that Instagram and Facebook in-app browsers can block the picker. Rukisa adds a hint for in-app browsers.
- Wedibox and GUESTPIX ask guests for a name. Rukisa deliberately doesn't.
- Magnum's contact sheets show the shooting order as numbered frames, which inspired the sheet numbering.
- Kinfolk pairs uppercase labels with a "1 / 10"-style counter, which inspired the eyebrow and counters.

Tokens and type:

- Colour roles come from `BRAND_GUIDE.md` and are set as CSS variables in `apps/web/src/app/globals.css`.
- Display type uses the platform serif stack (`ui-serif`, Iowan Old Style, Palatino Linotype, Georgia, serif). The UI uses the system sans.
- Body text is 16px and the lead is 18px. Primary controls are 52px tall, and every touch target is at least 44px.
- Spacing uses a 4px unit. Motion is limited to short transitions and respects `prefers-reduced-motion`.

### Deviations and open questions for the owner

- **HEIC/HEIF is accepted and stored** after signature verification. **Resolved 11 Oct 2026: approved by the owner** (see Milestone 2.1).
- **The picker uses `accept="image/*"`.** iOS may hand the browser a JPEG instead of HEIC. This is not verified on a device.
- **Size and batch limits and the event quota.** **Resolved 11 Oct 2026: approved as provisional MVP defaults** (see Milestone 2.1).

### Pending approval (nothing installed or contracted)

| Need | Candidates | Notes |
|---|---|---|
| Private object storage | AWS S3 (ap-southeast-3 Jakarta) or Cloudflare R2 | Account + cost. Driver must use presigned PUT with signed Content-Type/Length and a conditional write (`If-None-Match: *`) so replayed URLs can't overwrite verified objects; HEAD + ranged GET for finalize; presigned GET for host reads; lifecycle rule for abandoned uploads. |
| S3 client | `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`, or a small SigV4 module on `node:crypto` | SDK is standard but heavy; hand-rolled SigV4 is ~100 lines but security-sensitive. |
| Database | ~~PostgreSQL host + `postgres` (porsager) or `pg`~~ | **Done in Milestone 2** (local Docker Postgres + `postgres` 3.4.9, approved 11 Oct 2026). Hosting still undecided. |
| Couple auth | Email magic link (self-built on Postgres) or a hosted provider | Replaces the shared demo key. |
| Image derivatives | ~~`sharp` (libvips/libheif) in a worker~~ | **Done in Milestone 2.1** (`sharp` 0.35.5 approved 11 Oct 2026). HEIC previews are *not* possible with it; see below. |
| Browser E2E | `@playwright/test` (dev only) | QA currently uses a throwaway CDP script outside the repo. |
| Display font | Self-hosted serif via `next/font/local` | Licence + performance review first. |

### Known gaps (not production-ready)

- The only abuse backstop for `init` is the event quota. There is no per-device rate limit yet, and the host login limiter is in-memory per process.
- There is no cleanup job for expired pending uploads or orphaned objects.
- The host gallery loads full originals as thumbnails, which is heavy for real events. (*Fixed in Milestone 2.1.*)
- There is no Content-Security-Policy header yet, because Next.js inline scripts would need nonces.
- Device behaviour is untested: iOS Safari, Android Chrome, HEIC, in-app webviews and real weak Wi-Fi. See `docs/qa-matrix.md`.

## Milestone 2: product foundation and couple experience (11 Oct 2026)

**Status:** a locally functional platform with a landing page, couple dashboard, PostgreSQL persistence and the unchanged upload protocol. Original photos still live on the local disk, and dashboard access is still a shared local key. Neither is production-ready.

### Approved by the owner (11 Oct 2026)

- **`postgres` 3.4.9** (porsager) as the PostgreSQL driver. It has no transitive dependencies, and its tagged-template queries are always parameterized. `pg` and an ORM were rejected because they add complexity without a clear benefit at this size.
- **`uqr` 0.1.3** for server-rendered QR codes (SVG). It has no dependencies.
- No other packages were added. Migrations use a ~60-line runner (`apps/web/src/server/db/migrations.ts`) instead of a library.

### Accepted for this milestone (reversible)

- **Local infrastructure:**
  - `compose.yaml` runs `postgres:18-alpine` with the named volume `rukisa_pgdata`, a `pg_isready` healthcheck and `restart: unless-stopped`.
  - It is bound to **127.0.0.1:5433**, because port 5432 was already taken on the dev machine by another project's Postgres.
  - An init script creates `rukisa_test`.
  - The app itself runs on the host and is not containerized.
- **Migrations:**
  - Files are `apps/web/db/migrations/NNNN_name.sql`, each applied in its own transaction under an advisory lock.
  - Each one is recorded in `schema_migrations` with a sha256, so editing an applied file is refused.
  - Migrations run explicitly with `pnpm db:migrate`, never at app start.
- **Schema (0001):**
  - `hosts`: currently only the single `demo_shared_key` principal.
  - `events`: owner, a unique capture code checked by regex, names, date, WIB/WITA/WIT time zone, optional venue, an `uploads_enabled` switch, an optional open/close window, and `max_photos`.
  - `media`: the Milestone 1 record fields plus a foreign key to its event. A check constraint makes `verified` imply verified type, bytes and timestamp.
  - Byte sizes are stored as `integer` (25 MB fits). Timestamps are `timestamptz`, and the event date is a `date`.
- **Reliability carried over and strengthened:**
  - Quota checks lock the event row (`SELECT … FOR UPDATE`) before counting and inserting.
  - Finalize and reject are conditional `UPDATE … WHERE state = 'pending'`, so two app processes cannot double-verify the same upload. The in-process lock is kept.
  - The upload protocol, client queue and guest UI are unchanged, apart from a new "paused" message.
- **Event isolation:**
  - Every dashboard query is scoped by `host_id`.
  - Media reads go through `/api/host/events/[eventId]/media/[mediaId]`, which checks host, then event, then that the media is verified and belongs to the event.
  - Anything outside that chain returns 404, and requests without a session get 401.
  - A guest capture link can only finalize uploads of its own event.
- **Auth boundary (still demo):**
  - The shared key now yields a **host-scoped** session (payload v2). Milestone 1 cookies are rejected.
  - The login and logout route handlers check `Origin`. Server Actions rely on Next's built-in origin check, and every action re-runs `requireHost()`.
  - The login page and the dashboard strip both say it is local access, not a couple account.
- **Capture codes:** the names slug plus 8 characters from a 32-letter alphabet (40 random bits). They can be rotated from Settings after a confirmation checkbox, and the old link stops working immediately.
- **Time zones:** only WIB, WITA and WIT, all fixed offsets, so no tz database is needed. Upload-window inputs are entered in the event's own zone.
- **Legacy migration:**
  - `pnpm db:import-legacy [--dry-run]` imports `media.json` into a recreated *Laras & Bima* event that keeps capture code `demo-laras-bima`.
  - It is idempotent and keeps storage keys, so files are not moved. It reports verified records whose file is missing.
  - It never deletes the JSON file.
- **Landing page:** an editorial "journal spread".
  - With no licensed photography available, the hero is a contact sheet of *described* moments: tonal print frames with frame number, time and caption, labelled "Contoh momen".
  - The product previews reuse the real guest and dashboard visual language and are labelled "Contoh tampilan".
  - There are no testimonials, metrics or stock photos.
  - The footer says Rukisa is in development and not taking real events.
  - The site stays `noindex`.
- **Dashboard design:** the same tokens and type as the guest flow.
  - Serif is used for names and headings, hairlines replace cards, and the guest link sits on a single parchment surface.
  - Only real counts are shown (verified photos, bytes, last photo, quota use). No analytics are invented.
- **Error states:**
  - Dashboard pages and the dashboard layout, where the session check hits the database, have branded, recoverable error boundaries. The guest page and the app root (`global-error`) do too.
  - Missing originals show "Gambar tidak dapat dimuat" in the gallery, and a "File asli tidak ditemukan" notice with no download on the detail page.

### Deviations and notes

- The PostgreSQL port default is **5433**, not 5432. It can be overridden with `RUKISA_PG_PORT`.
- `pnpm test` now **requires** Postgres (`pnpm db:up`). Each DB test creates and drops its own schema in `rukisa_test`.
- In a production build, outage tests log React's minified error #441 in the browser console. That is the expected client-side placeholder for a server-render error, and it is caught by the boundaries above.

### Known limitations (Milestone 2)

- Original photos are still on the local disk (`RUKISA_DATA_DIR`), with no backup or replication. S3/R2 is deferred; the `ObjectStorage` interface, which now includes `stat`, is the seam.
- One shared host key. There are no couple accounts, co-hosts or recovery, and no per-user event ownership beyond the single demo host.
- ~~The gallery and detail pages load full originals~~ (*fixed in Milestone 2.1*: thumbnails and previews). Bulk ZIP export doesn't exist yet; downloads are one file at a time.
- There is no deletion or hiding of photos, no event archive or delete, and no retention policy.
- Abandoned pending uploads only stop counting after expiry. There is still no cleanup job for their records or orphaned files.
- The login rate limit is in-memory. There is no per-device upload rate limit and no CSP header.
- The settings form uses React 19's automatic form reset with echoed values. This was verified in Chromium only.
- Device testing on real iOS/Android is still pending (see `docs/qa-matrix.md`).

## Milestone 2.1: image processing pipeline (11 Oct 2026)

### Approved by the owner (11 Oct 2026)

- **`sharp` 0.35.5** as a production dependency of `apps/web`, for server-side image processing. It was already in the lockfile as an optional dependency of Next.js, so nothing new was downloaded. No other image libraries, services or infrastructure.
- **HEIC/HEIF uploads stay accepted** under the existing validation. Originals are preserved byte-for-byte. Previews are generated only where the installed decoder supports the file. Otherwise the verified original is kept, and the host gets a "preview unavailable" state with an authorized original download.
- **Upload limits are approved as provisional MVP defaults, not commercial limits:**
  - 25 MB per file.
  - 10 photos per selection.
  - 500 verified photos per event. Unexpired pending uploads hold a reservation until they are finalized or expire.

### Upload limits: where they are enforced

- **25 MB per file:** enforced on the server three times: at init, in the signed PUT (exact size), and at finalize (stored size equals the declared size).
- **Event capacity:**
  - New events copy `UPLOAD_LIMITS.defaultEventCapacity` (500) into `events.max_photos`, the per-event and per-tier override.
  - The quota counts verified uploads plus unexpired pending ones under `SELECT … FOR UPDATE` on the event row. A test with 8 concurrent inits against a capacity of 3 confirms it.
  - Finalize stays idempotent and safe across processes.
- **10 photos per selection:** enforced by the guest UI only, *by design*. Guests are anonymous and each file is its own request, so the server has no "batch" to count. The per-file size limit and event capacity are the server-side backstops. A per-device rate limit would need a guest session token; that is deferred.
- **All defaults live in one place,** `apps/web/src/domain/upload-policy.ts`, ready for future tiers.

### HEIC decoding: tested result

Evidence comes from `apps/web/test/fixtures/hevc-1200x800.heic`. It is a real HEVC-coded HEIC (`ftyp heic`, `hvcC` box), made from a synthetic image with Windows' HEIF + HEVC codec extensions.

- The prebuilt `sharp` 0.35.5 bundles libheif 1.23.5 with **only the AV1 (aom) decoder**. `sharp.format.heif.input` lists only `.avif`.
- It **reads HEIC metadata** (dimensions, `compression: hevc`) but **cannot decode HEVC pixels**. The error is *"Support for this compression format has not been built in: HEVC (a suitable decoder plugin is libde265)"*.
- The same happens with a 4032×3024 tiled-grid HEIC, the layout iPhones use (checked manually).
- **Consequence:** every HEVC-coded HEIC/HEIF (all iPhone HEICs) gets `derivatives_status = 'unsupported'`. The original is kept and downloadable, the gallery says "Pratinjau belum didukung", and the detail page explains.
- AV1-coded HEIF is AVIF, which upload validation already rejects.
- **To enable HEIC previews:** use a custom libvips/libheif build with libde265, or a separate decoder. That is a new native dependency with HEVC patent and licensing implications. **Not introduced. It needs a decision.**

### Pipeline architecture (accepted, reversible)

- **Atomic hand-off:** finalize marks the photo verified, sets `derivatives_status = 'pending'` and inserts the job in **one transaction**. A crash cannot leave a verified photo without queued work. The guest's success response never waits for processing; in QA, 7 files were verified in about 325–600 ms.
- **Queue:**
  - The `jobs` table holds one row per `(kind, subject_id)`, so enqueueing is idempotent.
  - Claims use `FOR UPDATE SKIP LOCKED`, under a 5-minute lease. Jobs left `running` by a dead worker are reclaimed after the lease.
  - Transient errors retry with backoff of 10 s, 1 min and 5 min, up to 4 attempts.
  - Permanent errors stop immediately: an undecodable image (`unsupported` or `corrupt`) or a missing original.
  - A job reclaimed more often than allowed also stops. That is crash-loop protection.
- **Worker:**
  - One job at a time, started in the Next.js server process by `src/instrumentation.ts`, polling every 5 s and nudged right after each finalize.
  - It is skipped during `next build`. Setting `RUKISA_INLINE_WORKER=false` disables it.
  - `pnpm media:process` drains due jobs once, for backfills or as an external worker.
  - There is no Redis, external queue or extra service.
- **Rendering (`src/server/media/derivatives.ts`):**
  - The preview is at most 1600 px, rendered from the original in a single decode. The thumbnail is at most 400 px, rendered from the preview.
  - Both are WebP: it keeps transparency, works in every current browser and is small on weak connections.
  - EXIF orientation is applied, aspect ratio is kept and nothing is upscaled.
  - No metadata is copied. EXIF (including GPS), XMP and IPTC are dropped, which tests and QA verify.
  - Safeguards: `failOn: "error"`, a 200 MP input cap and a 60 s timeout.
- **Storage:**
  - Derivatives live under `events/<eventId>/derivatives/<mediaId>/{thumb,preview}.webp` in the same private storage.
  - The storage driver only lets server-side writes reach derivative keys and signed uploads reach original keys, so an original is never written, replaced or deleted by processing. Derivative writes are atomic (temp file, then rename).
- **Serving:**
  - `/api/host/events/[eventId]/media/[mediaId]?v=thumb|preview` goes through the same host → event → verified-media checks. It returns 401 without a session, 404 across events, and 400 for an unknown variant.
  - Derivatives are cached as `private, max-age=600` (*changed in Milestone 2.2 to `private, no-cache` + ETag so deletions take effect immediately*). Originals stay `no-store`, and `?download=1` downloads the untouched original.
- **UI:**
  - Galleries and the recent-photos strip use thumbnails, with `width`/`height` set. The detail page uses the preview.
  - Pending, unsupported and failed states are explicit. Failed previews offer "Coba buat ulang pratinjau".
  - Pages refresh on their own while previews are pending, stopping after about 2 minutes.
- **Backfill:** migration `0002` queues jobs for every already-verified photo, and the legacy import queues jobs for imported photos.

### Remaining limitations

- **HEIC previews are unavailable** with the approved decoder (see above).
- One worker per web process, one job at a time. Large events will process sequentially (seconds per photo). Separate or parallel workers come later.
- Derivatives are not deleted with their photo, because photo deletion does not exist yet. There is no cleanup job for orphaned files or old `done`/`failed` job rows.
- Previews are WebP only (Safari 14+ / iOS 14+). There is no JPEG fallback.
- Not tested on real devices or with real iPhone and Android camera files, including their EXIF variants, HDR gain maps and Display-P3 profiles. The P3 → sRGB conversion is sharp's default, not checked visually.
- **Still explicitly deferred:** S3/R2 object storage, couple accounts, ZIP export, moderation (hide/delete), and a production retention policy.

## Milestone 2.2: gallery management and cleanup (11 Oct 2026)

**Status:** couples can favourite, hide and permanently delete photos, one at a time or in bulk, with verified storage cleanup. Nothing new was installed. It uses the existing stack: Next.js, PostgreSQL, `sharp`, the storage adapter and the job queue.

### Photo states (migration `0003`, adapted from the existing schema)

| Concern | Where it lives | Values |
|---|---|---|
| Upload/storage lifecycle | `media.state` | `pending → verified \| rejected` (unchanged); **`verified → deleting → deleted`** (new) |
| Preview processing | `media.derivatives_status` (verified only) | `pending` (= processing) → `ready \| unsupported \| failed` |
| Curation flags | `media.favorited_at`, `media.hidden_at` | null / timestamp; only on stored photos (check constraint) |
| Deletion audit | `deletion_requested_at`, `deleted_at` | enforced consistent with `state` by a check constraint |

**Every read** (gallery, detail, original and derivative routes, stats, neighbours, quota) only looks at `state = 'verified'`. As soon as a deletion is accepted, nothing is readable any more.

Hidden photos stay `verified`, so hosts still see them. **Guest-visible reads must use the `guest_visible_media` view.** It filters out hidden, deleting, deleted and unverified photos inside the database. No guest-facing gallery exists yet; the view and its tests are the guard for future sharing.

### Deletion (accepted, reversible design)

1. **Request.** One SQL statement moves the photos from `verified` to `deleting`, scoped by `event_id`, and inserts or re-arms one `media.cleanup` job per photo. Double requests are reported as `already_deleting` and don't add a second job. Ids from another event are reported as `not_found` and nothing is touched.
2. **Cleanup job.**
   - It deletes the original, both deterministic derivative keys and any recorded derivative keys, then **re-`stat`s every key**.
   - Only when all are gone does the row become `deleted`. The tombstone keeps no file name and no checksum, and the derivative rows are removed.
   - Any error (EBUSY, EPERM, a delete that silently leaves the file) keeps the row `deleting` and retries after 10 s, 1 min and 5 min, up to 4 attempts.
   - After the last attempt the job is `failed`. The dashboard then shows "Penghapusan … belum selesai" with **Coba hapus lagi**, which re-queues it.
3. **Race with preview processing.**
   - Preview jobs skip any photo that isn't `verified`.
   - Saving previews re-checks the state under `SELECT … FOR UPDATE`. If the photo was deleted meanwhile, the job deletes the files it just wrote.
   - Cleanup waits (retries) while a preview job for the same photo is running under a valid lease.
   - Together these mean deleted previews can never be recreated.
4. **What the host sees.**
   - Right away: "N foto dihapus dari galeri … sedang dibersihkan dari penyimpanan."
   - **"sudah dihapus permanen" appears only after cleanup verified the files are gone.**
   - Deletion is irreversible. The dialog says so, defaults focus to "Batal", and suggests "Sembunyikan" as the reversible alternative.
5. **No trash or recovery.** Deferred as unnecessary for the MVP: hiding already covers "not sure yet". Revisit if couples ask for undo.
6. **Quota:** deleting a photo frees its capacity as soon as the deletion is accepted.

### Other accepted choices

- **Mutations go through one route handler,** `POST /api/host/events/[eventId]/media/actions`. Bulk actions are favourite, unfavourite, hide, unhide and delete. Event-level actions are retry-cleanup and retry-previews.
  - Requests are checked in this order: same-origin (403), session (401), the host owns the event (404).
  - Up to 500 ids per request (the event capacity), de-duplicated and validated as UUIDs.
  - The response lists `succeeded`, `skipped` and `failed` per id, so the UI reports partial failures exactly.
  - A route handler was chosen over Server Actions so the unauthorized and cross-event cases are testable over plain HTTP.
- **"Select all":** `GET …/media/selection?filter=` returns every id in the filtered view across pages, with its flags, so the bulk bar shows the right labels ("Favoritkan" or "Hapus favorit", "Sembunyikan" or "Tampilkan").
- **Optimistic UI** only for the single-photo favourite star. If the server doesn't confirm that exact id, the star rolls back and shows "Gagal disimpan". The component is keyed by the server value, so a refresh always re-syncs it. Bulk actions, hide and delete wait for the server.
- **Caching:** previews and thumbnails are now `private, no-cache` with an ETag (it was `max-age=600`). Browser QA found that a deleted photo's cached thumbnail kept showing for up to 10 minutes. Unchanged thumbnails revalidate with a 304 (about 300 bytes).
- **Housekeeping in the existing worker** (no new infrastructure):
  - Every 10 minutes, pending uploads past their finalize deadline become `rejected` (`upload_expired`) and any bytes they left are deleted. These were never confirmed to the guest, and verified originals are never touched.
  - Failed previews can be re-queued per photo or with "Coba buat ulang" for the event. Unsupported HEIC isn't bulk-retried.
- **`pnpm media:reconcile`** is a dry run unless given `--apply`.
  - It removes derivatives whose photo is missing, pending, rejected or deleted.
  - It removes originals whose row is rejected or deleted.
  - It removes `.part`/`.tmp` leftovers older than 24 hours.
  - **Originals without a database row are only reported, never removed,** because they could be legacy data that hasn't been imported.
  - Verified originals are never touched, whatever their preview status.
- **Gallery UX:**
  - Filters (Semua, Favorit, Tersembunyi) show counts and share one row with "Pilih"; on phones the filters scroll sideways.
  - Tiles stay clean: number, short time, star. Hidden tiles are dimmed with a "Tersembunyi" badge.
  - Selection mode uses real checkboxes: Space selects, Escape exits, and the bulk bar sticks to the bottom.
  - The confirmation is a native modal `<dialog>`.
  - There are explicit empty states for each filter, plus notices for background work.

### HEIC in this milestone

- Nothing changed on the server: originals are kept, and the existing fallback stays. No libde265, custom libvips, conversion libraries or services.
- **Browser-native display, investigated and implemented narrowly:**
  - On the photo **detail** page only, for HEIC originals marked `unsupported`, the browser is asked whether it can decode HEIC.
  - It does this by loading `public/heic-probe.heic`, a 10.7 KB synthetic, non-private image.
  - If it can, the original is shown through the authorized route. Otherwise the existing fallback stays.
  - Galleries never load originals.
  - **Verified only in Chromium,** where the probe fails and the fallback shows with no broken image. **Not verified on Safari or iOS:** no Apple device is available here.
- **Follow-up experiment (documented, NOT implemented): a browser-made JPEG from HEIC on supported iPhones.**
  - On iOS Safari, after the original HEIC upload is verified, the guest's browser would decode the HEIC it already has (`createImageBitmap`), draw a downscaled copy (≤ 1600 px) to a canvas, and upload `canvas.toBlob('image/jpeg')` to a *separate, signed derivative slot*.
  - The server would accept it only as a display preview. It would re-encode it through `sharp` (stripping metadata), check that the dimensions are plausible, and never touch the original.
  - Open risks:
    - The preview is client-supplied, so it could differ from the original. It would be labelled and shown to the host only.
    - iOS canvas size limits.
    - Colour management (Display-P3).
    - Extra upload time and battery on weak venue Wi-Fi.
    - It needs iPhone device testing before any commitment.

### Remaining limitations

- No undo or trash for deletion (by design). No ZIP export, no couple accounts, no sharing.
- One worker per web process. Bulk deletion of hundreds of photos cleans up sequentially, in seconds per photo.
- `media:reconcile` is manual. It isn't scheduled, because it walks the whole storage tree.
- Deleted tombstones and old `done` job rows accumulate. There's no pruning yet, and the volume is small at MVP scale.
- Not tested on real touch devices or with screen readers; keyboard and focus were checked in Chromium only.

## Milestone 2.3: original photo export and device QA (11 Oct 2026)

**Status:** couples can download ZIP archives of their original photos (all photos, or favorites), built in the background by the existing PostgreSQL job system and served only to the authorized host. Verified with automated tests and a local browser run. **Not tested on physical phones** (see `docs/qa-matrix.md`). Not production-ready: local demo storage, shared-key host access.

### Approved by the owner (11 Oct 2026)

- **`yazl` 3.3.1** (runtime) and **`@types/yazl` 3.3.1** (dev), for streaming ZIP generation only.
  - Compatibility: pure JavaScript, one dependency (`buffer-crc32`), no native build. Works on Node 22.19 (tests and production build pass).
  - Why: Node has no ZIP writer. yazl streams entries from disk without buffering whole files, supports STORE mode and writes ZIP64 automatically.
- Nothing else was added: no new services, no Redis, no extra worker processes.

### What an archive contains

| Option | Photos |
|---|---|
| Semua foto (`all`) | Every `verified` photo of the event, **hidden ones included** |
| Favorit (`favorites`) | Every `verified` favourite, hidden ones included |

- Never included: pending, rejected, deleting or deleted photos, or photos of another event. Every query is scoped by `event_id`.
- **Snapshot:** the photo list is fixed when the build starts (`export_items`). Uploads after that are not added; the dashboard says "Ada perubahan foto sejak arsip ini disiapkan" and offers **Siapkan ulang**.
- **Format:**
  - STORE (no compression), original bytes unchanged, HEIC stays HEIC. No conversion, resizing or EXIF edits.
  - ZIP64 when needed (yazl decides per entry and for the directory).
  - One root folder, e.g. `Laras & Bima - Semua foto/`, so extraction never scatters files.
  - Entries are named `0001_IMG_1234.HEIC` in upload order. The sequence prefix keeps duplicates from different phones distinct; a case-insensitive check adds ` (2)` if anything still collides.
  - `SHA256SUMS.txt` lists every original's checksum. It works with `shasum -a 256 -c` / `sha256sum -c`; the README has a PowerShell equivalent. Both were checked against a real archive.
  - Entry time = when the upload was verified. Capture time isn't parsed.
  - Download name: `Rukisa_Laras-Bima_semua-foto_<wedding date>.zip` (ASCII).
- **Names are ASCII-only (decision from QA evidence).**
  - Windows `tar` (bsdtar) **skipped** entries whose names contain characters outside the system code page (emoji, CJK), even with the ZIP UTF-8 flag set. `Expand-Archive` extracted them.
  - A silently skipped photo is exactly what an export must not allow. So accents are folded ("Éléonore" → "Eleonore"), other characters become `_`, and a name with nothing readable left becomes `foto`.
  - Path separators, `..`, control characters, Windows-reserved characters and names are neutralised; base names are capped at 80 characters.
  - The extension follows the **verified** type: a HEIC uploaded as `x.jpg` is exported as `x.heic`.

### Integrity: never a silently incomplete archive

1. Before writing, every original is `stat`ed against its verified size. If any is missing → export `failed` with `missing_originals` (the dashboard names the problem and offers **Coba lagi**).
2. While streaming, each original is hashed and checked against the size and SHA-256 recorded at upload. Any mismatch aborts the whole archive → `failed` with `corrupted_original`. Legacy rows without a checksum are size-checked only.
3. After writing, the file size must equal yazl's calculated size. After moving it into storage it is `stat`ed again.
4. Any failure removes the partial file. Nothing is marked `ready` unless all of the above passed.

### Jobs, concurrency and recovery (existing PostgreSQL job system)

- New job kinds `export.build` and `export.cleanup` (migration `0004`). The `exports` table stores state, real progress (`processed_count` of `photo_count`), sizes, failure reason and timestamps.
- **Export lane.** The web process now runs two workers on the same queue: the media lane (previews, deletion cleanup, export cleanup, housekeeping) and the export lane (`export.build`). Each runs one job at a time.
  - A long ZIP build never delays guests' previews.
  - Workers now claim only the job kinds they have handlers for (before, any kind).
- **Concurrency limit:** at most `RUKISA_EXPORT_MAX_CONCURRENT` (default 1) builds across all processes. It is checked under a PostgreSQL advisory lock and counts only builds with a live heartbeat. A build that finds no free slot is **deferred 30 s without using a retry attempt** and shows "Menunggu giliran…".
- **Long jobs:** the build renews its job lease every 15 s, so the 5-minute lease doesn't expire mid-build.
  - If the worker dies, the lease expires, another worker reclaims the job, removes the partial file, re-snapshots and rebuilds from scratch.
  - Transient errors retry after 10 s, 1 min and 5 min, up to 4 attempts, then the export is `failed` (`error`).
  - Progress restarts from 0 on a retry. It is shown as it is.
- **Idempotent requests:** a partial unique index allows only one queued/processing export per event and scope, so repeated clicks return it. A ready, unexpired archive whose photos still exactly match the current set is reused instead of rebuilt. "Coba lagi" after a failure creates a new export.
- **Disk check:** before writing, the estimated archive size (an upper bound, tested) plus `RUKISA_EXPORT_RESERVE_MB` (default 1 GB) must be free on the temp disk, checked with `fs.statfs`. Otherwise → `failed` with `insufficient_space` before anything is written.
- Archives are written to `<data dir>/tmp/exports/<id>.zip.part`, then moved into storage with `storage.putFile`. That is a rename on the same disk; an S3 driver would do a multipart upload.

### Storage, download and expiry

- **Key:** `exports/<eventId>/<exportId>.zip`, outside `events/`. The local driver only lets `putFile` write export keys. Export cleanup refuses any key that isn't an export key, so it can never touch an original or a preview.
- **Download:** `GET /api/host/events/[eventId]/exports/[exportId]/download`, a protected endpoint. **Every request, including each resumed byte range, re-checks:** the host session (401), event ownership (404), state `ready`, not expired, and no photo inside deleted (410).
  - `Cache-Control: private, no-store`.
  - Single byte ranges with `If-Range`, so interrupted mobile downloads can resume.
  - No storage keys or filesystem paths in any response.
  - A stale link opened in the browser goes back to the gallery with "Arsip yang ingin diunduh sudah tidak tersedia".
  - Short-lived *signed* download URLs are left for the S3 driver (presigned GET). Locally, the session-protected endpoint is the boundary.
- **Expiry:** 24 hours by default (`RUKISA_EXPORT_TTL_HOURS`).
  - A periodic task (every 5 min, media lane) marks due archives `expired` and queues `export.cleanup`, which deletes the archive, re-`stat`s it and records `archive_deleted_at`.
  - The dashboard and the download route treat a past-expiry archive as expired immediately, even before the task runs.
  - When a newer archive of the same option becomes ready, the older one is expired and deleted.
- **Deleted photos never remain downloadable:**
  1. Bulk delete invalidates every export containing the photos at once.
  2. The `media.cleanup` job does it again before removing files. That copy is durable, in case the process died between the two.
  3. Finalize refuses to publish if any snapshot photo is no longer verified.
  4. The download route re-checks on every request.
  - The snapshot reads photo rows `FOR SHARE`, so a concurrent deletion either excludes the photo or sees the snapshot and invalidates it.
  - Invalidated archives are deleted by `export.cleanup`.

### Dashboard UX

- "Unduh foto asli" is a disclosure at the top of the **Foto** tab. It is collapsed until there is something to show, so the gallery stays first on phones. It opens automatically while an archive is being prepared, ready or failed.
- Each option shows its photo count and size ("termasuk yang disembunyikan" for all photos) and one state:

  | State | What the host sees |
  |---|---|
  | Waiting | "Menunggu giliran…" |
  | Building | "Menyiapkan k dari n foto…" with a progress bar |
  | Ready | Size, expiry in the event's time zone, and **Unduh ZIP** |
  | Failed | The reason in plain Indonesian, with **Coba lagi** |
  | Expired / cancelled | Explained, with **Siapkan lagi** |

- Empty states: no panel for an empty gallery; "Belum ada foto favorit…" with no button.
- While a build is active the panel polls only its own status API every 2.5 s (not the whole page) and stops after 5 minutes without change.
- A short tip about Wi-Fi and the phone's Files app is included. That copy is untested on devices.

### Test evidence (11 Oct 2026)

- `pnpm test`: **94 of 94 passed** (20 new export, ZIP and storage cases, listed in `docs/qa-matrix.md`). `pnpm typecheck`, `pnpm lint` and `pnpm build` are clean.
- **Browser run:** a headless Chromium production build passed **53 of 53 checks**, with no console errors. Downloaded archives were extracted with Windows `tar` and `Expand-Archive`, and all 25 + 4 originals were byte-identical to storage and to the upload checksums.
- **ZIP64:**
  - Forced-ZIP64 archives from the app's writer were extracted byte-identically by both Windows tools.
  - **A real 4.30 GiB archive** (176 generated, unique 25 MiB entries, the realistic shape of a full event) was written by `writeZip` in 21 s (207 MiB/s) with the process at **95 MiB RSS**, and the size estimate held as an upper bound.
  - Every byte of it was verified by two independent readers without extracting to disk: bsdtar 3.8.8 (libarchive) streamed all entries to a matching SHA-256, and .NET `System.IO.Compression.ZipFile` hashed 176/176 entries identical, including those past the 4 GiB offset.
  - The file was deleted afterwards.

### Known limitations

- The > 4 GiB archive test used generated streams written to a local SSD. A full-size export from real photo files through the job, the dashboard and a phone download was not run (disk space). Download speed and stability for multi-GB files on mobile networks are untested.
- An archive temporarily doubles the disk used by the photos inside it, until it expires (24 h) or is superseded. A full event (500 × 25 MB) needs about 12.5 GB free plus the reserve.
- Progress counts photos, not bytes. A retried build restarts its count. Nobody is notified when an archive is ready: the host must keep the page open or come back.
- One host per event and the shared demo key: no per-person download audit.
- `pnpm media:reconcile` doesn't scan `exports/`. Cleanup jobs and the temp-file removal at the start of each build cover the normal paths.
- Export history rows and `done` jobs accumulate (small at MVP scale).
- Not tested on any physical phone, tablet or screen reader. Mobile was emulated in Chromium at 375 px only.

## Recommendations pending technical validation (NOT approved external commitments)

- PostgreSQL for structured data; private S3-compatible object storage (see table above).
- Storage provider, payment/auth vendors, DB hosting, upload quotas and file-size defaults.
- Type pairing beyond license-free fallback fonts, and final wordmark.
- Final retention policy, deletion/export terms and user-facing privacy language.
- Proposed public domain `rukisa.id` or `rukisa.com`: availability/registration/trademark status **unverified**.

## Milestone decision rule

Current user instruction overrides this log. Any scope/architecture/palette change beyond the approved direction should be logged with rationale and explicit approval where required. Do not describe blocked or simulated work as production-ready.
