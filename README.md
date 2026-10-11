# Rukisa

A mobile-first wedding memory experience. Guests scan a communal QR, send photos without an app or account, and the couple reviews verified originals in a private dashboard.

**Current state (Milestone 2):** this is a working product foundation for local use:
- public landing page
- couple dashboard (events, guest link and QR, gallery, photo detail and download, settings)
- PostgreSQL persistence
- the guest upload flow, which records a photo only after the server verifies the file

Original photos are stored on the **local disk**, and dashboard access uses a **shared local key**. Neither is production-ready.

Product and brand context: [AGENTS.md](AGENTS.md), [BRAND_GUIDE.md](BRAND_GUIDE.md), [RUKISA_PRD_v0.2.md](RUKISA_PRD_v0.2.md). Decisions and limitations: [docs/decisions.md](docs/decisions.md). QA status: [docs/qa-matrix.md](docs/qa-matrix.md).

## Run locally

Requirements: Node.js ≥ 22.18 (tests and scripts use native TypeScript stripping), pnpm on PATH, and Docker Desktop.

```sh
corepack enable                                # once, so `pnpm` is on PATH
pnpm install
cp apps/web/.env.example apps/web/.env.local   # set RUKISA_HOST_ACCESS_KEY (>= 16 chars)
pnpm db:up                                     # PostgreSQL 18 on 127.0.0.1:5433, waits until healthy
pnpm db:migrate                                # applies apps/web/db/migrations/*.sql
pnpm dev                                       # http://localhost:3000 (Next picks another port if 3000 is busy)
```

- Landing page: `/`
- Couple dashboard: `/host` (enter `RUKISA_HOST_ACCESS_KEY`), then **Buat acara**.
- Guest page: the link or QR shown on the event's **Ringkasan** tab (`/e/<capture-code>`).

On Windows, `corepack enable` can fail with EPERM when Node.js lives under `C:\Program Files`. Either run it once from an elevated terminal or use `npm i -g pnpm@10`.

### Upgrading from Milestone 1 demo data

If `apps/web/.data/media.json` exists from the first milestone, run `pnpm --filter web db:import-legacy --dry-run` first, then `pnpm db:import-legacy`. The import:
- recreates the *Laras & Bima* demo event with its old capture code
- imports every record idempotently
- reports any verified photo whose file is missing
- never moves or deletes files or `media.json`

### Thumbnails and previews

Verified photos are queued for a background job, which writes a 400 px thumbnail and a 1600 px preview. Both are WebP, auto-rotated and stripped of EXIF/GPS. The original is never changed.

The worker runs inside the Next.js server (`pnpm dev` / `pnpm start`). Queued work survives restarts.

`pnpm media:process` processes everything that is due, once. Use it for backfills, or as the worker when the web app runs with `RUKISA_INLINE_WORKER=false`.

HEIC (HEVC) photos are kept and downloadable, but the bundled decoder can't make previews for them. See `docs/decisions.md`.

### Managing photos

In the dashboard's **Foto** tab you can favourite and hide photos, and **permanently delete** them, one at a time or in bulk with **Pilih**.

- Hidden photos stay stored and visible to you, but are excluded from anything guests could ever see.
- **Deletion cannot be undone.** Photos disappear immediately. The original and its previews are then removed from storage by a background job, and the dashboard only reports them as permanently deleted once that removal has been verified. If storage refuses, for example because a file is locked, the dashboard shows a retry.
- `pnpm media:reconcile` reports orphaned files, such as previews of deleted photos, stale temp files, or originals without a database record. `pnpm media:reconcile --apply` removes the safe ones. Originals without a record are never removed automatically.

### Downloading originals (ZIP)

**Unduh foto asli** at the top of the **Foto** tab prepares a ZIP of **all photos** (hidden ones included) or of **favorites**.

- The archive holds the originals exactly as uploaded: no conversion, no resizing, no recompression (HEIC stays HEIC), plus `SHA256SUMS.txt` for checking them.
- It is built in the background by the export worker, never inside a request. The dashboard shows real progress, then a download button and the expiry time.
- Each ready archive can be downloaded for 24 hours (`RUKISA_EXPORT_TTL_HOURS`), then it is deleted. Deleting a photo cancels and deletes every archive that contains it.
- If an original is missing or no longer matches its upload checksum, the export **fails with a reason** instead of producing an incomplete archive.
- An archive temporarily takes as much disk as the originals inside it. A build only starts when the estimated size plus `RUKISA_EXPORT_RESERVE_MB` is free.

To check an extracted archive, run this inside its folder. macOS/Linux: `shasum -a 256 -c SHA256SUMS.txt`. Windows PowerShell:

```powershell
Get-Content SHA256SUMS.txt | % { $h, $n = $_ -split '  ', 2; if ((Get-FileHash -LiteralPath $n).Hash -ne $h) { "MISMATCH: $n" } }
```

### Checks

```sh
pnpm check        # typecheck + lint + tests (tests need `pnpm db:up`)
pnpm build        # needs RUKISA_SIGNING_SECRET
```

### Database

| Command | Effect |
|---|---|
| `pnpm db:up` | Start Postgres (named volume `rukisa_rukisa_pgdata`, healthcheck). |
| `pnpm db:down` | Stop and remove the container. **Data stays** in the volume. |
| `docker compose down -v` | Also deletes the volume, which means **all event and photo records**. Only do this deliberately. |

The first start also creates the `rukisa_test` database used by automated tests. If port 5433 is taken, set `RUKISA_PG_PORT` for compose and adjust `DATABASE_URL`/`TEST_DATABASE_URL`.

**Phone testing on the same Wi-Fi:** set `RUKISA_DEV_ORIGINS=<LAN IP>` and `RUKISA_PUBLIC_BASE_URL=http://<LAN IP>:3000` in `.env.local`, restart `pnpm dev`, then scan the event's QR with the phone.

## Environment

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | production | PostgreSQL. Dev default: `postgres://rukisa:rukisa_local_dev@127.0.0.1:5433/rukisa`. |
| `TEST_DATABASE_URL` | tests | Defaults to the compose `rukisa_test` database. |
| `RUKISA_SIGNING_SECRET` | production | HMAC for upload URLs and host sessions (≥ 32 chars). |
| `RUKISA_HOST_ACCESS_KEY` | for `/host` | Shared local key (≥ 16 chars). If unset, the dashboard is disabled. |
| `RUKISA_PUBLIC_BASE_URL` | no | Base URL used in capture links and QR codes. |
| `RUKISA_DATA_DIR` | no | Local originals; default `apps/web/.data` (git-ignored, outside `public/`). |
| `RUKISA_STORAGE_DRIVER` | no (`local`) | `s3` is deferred. |
| `RUKISA_DEMO_EVENT_CODE` | no | Used only by the legacy import. |
| `RUKISA_INLINE_WORKER` | no (`true`) | `false` stops the in-process workers (previews, cleanup, exports); use `pnpm media:process` instead. |
| `RUKISA_EXPORT_TTL_HOURS` | no (`24`) | How long a ready ZIP stays downloadable. |
| `RUKISA_EXPORT_RESERVE_MB` | no (`1024`) | Free disk that must remain after the estimated archive size. |
| `RUKISA_EXPORT_MAX_CONCURRENT` | no (`1`) | Archives built at the same time, across processes. |
| `RUKISA_DEV_ORIGINS` | no | LAN hosts for phone testing in dev. |

## Structure

```text
compose.yaml                 PostgreSQL 18 (dev only)
apps/web/
  db/migrations/             versioned SQL (0001_initial … 0004_exports)
  scripts/                   migrate.ts, import-legacy-media.ts, process-media.ts, reconcile-storage.ts
  public/heic-probe.heic     synthetic file used to ask a browser whether it can display HEIC
  test/fixtures/             real HEVC HEIC test file (+ how it was made)
  src/app/                   routes: / (landing), /e/[code] (guest), /host/** (dashboard), /api/**
  src/features/landing/      landing page + product previews
  src/features/capture/      guest upload flow (queue, transport, UI)
  src/features/host/         dashboard forms, actions, gallery pieces
  src/domain/                pure rules: upload policy, signatures, event input, time zones, capture codes
  src/server/                config, Postgres repositories, media service, storage driver, host auth
  src/server/jobs/           Postgres job queue + worker
  src/server/media/          derivative rendering (sharp) + job handler
  src/server/exports/        ZIP export: names, streaming writer (yazl), jobs, repository, download service
  src/instrumentation.ts     starts the in-process workers (media lane + export lane)
```
