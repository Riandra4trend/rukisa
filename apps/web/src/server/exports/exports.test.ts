import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { CLEANUP_JOB, DERIVATIVES_JOB, createMediaRepository } from "../db/media-repository.ts";
import { DEFAULT_LEASE_MS, createJobQueue } from "../jobs/job-queue.ts";
import { createWorker } from "../jobs/worker.ts";
import { createCleanupHandler } from "../media/cleanup-job.ts";
import { createDerivativesHandler, derivativeKey } from "../media/derivatives-job.ts";
import { createMediaService } from "../media-service.ts";
import { createLocalStorage, type LocalObjectStorage } from "../storage/local-storage.ts";
import type { ExportConfig } from "../config.ts";
import { HEIC_FIXTURE, jpegImage } from "../test-images.ts";
import { createTestEvent, putToTarget, reopenTestDatabase, tempDir, testDatabase } from "../test-helpers.ts";
import type { EventRecord } from "../events.ts";
import { MANIFEST_NAME, SLOT_RETRY_MS, createExportBuildHandler, createExportCleanupHandler, createExportExpiry } from "./export-jobs.ts";
import { EXPORT_BUILD_JOB, EXPORT_CLEANUP_JOB, createExportRepository, exportArchiveKey } from "./export-repository.ts";
import { createExportService, isExportId, parseRange, type DownloadResult } from "./export-service.ts";
import { readZip } from "./zip-reader.ts";

const silent = { warn: () => {}, error: () => {} };
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const DAY = 24 * 60 * 60_000;

async function setup(
  t: TestContext,
  options: { storage?: (real: LocalObjectStorage) => LocalObjectStorage; freeBytes?: () => Promise<number> } = {},
) {
  const sql = await testDatabase(t);
  const clock = { now: new Date("2026-11-15T03:00:00Z") };
  const now = () => clock.now;
  const dataDir = await tempDir(t);
  const realStorage = createLocalStorage({ rootDir: dataDir, secret: "s".repeat(32) });
  const storage = options.storage ? options.storage(realStorage) : realStorage;
  const config: ExportConfig = { ttlMs: DAY, reserveBytes: 0, maxConcurrent: 1, tempDir: path.join(dataDir, "tmp", "exports") };

  const repo = createMediaRepository(sql);
  const exportRepo = createExportRepository(sql);
  const media = createMediaService({
    repo,
    storage: realStorage,
    now,
    onDeletionAccepted: (ids, at) => exportRepo.invalidateContaining(ids, at),
  });
  const service = createExportService({ exports: exportRepo, storage: realStorage, now });
  const queue = createJobQueue(sql);
  const mediaWorker = createWorker({
    queue,
    handlers: {
      [DERIVATIVES_JOB]: createDerivativesHandler({ repo, storage: realStorage }),
      [CLEANUP_JOB]: createCleanupHandler({
        repo,
        storage: realStorage,
        now,
        beforeDelete: (id, at) => exportRepo.invalidateContaining([id], at),
      }),
      [EXPORT_CLEANUP_JOB]: createExportCleanupHandler({ exports: exportRepo, storage: realStorage, config, now }),
    },
    periodic: [{ name: "expire-exports", everyMs: 60_000, run: createExportExpiry({ exports: exportRepo }) }],
    now,
    log: silent,
  });
  const exportWorker = createWorker({
    queue,
    handlers: {
      [EXPORT_BUILD_JOB]: createExportBuildHandler({ exports: exportRepo, storage, config, now, freeBytes: options.freeBytes }),
    },
    now,
    backoffMs: () => 1000,
    log: silent,
  });
  const event = await createTestEvent(sql);
  const other = await createTestEvent(sql, { partnerOne: "Nadia" });

  async function upload(name = "IMG.jpg", forEvent: EventRecord = event, file?: { bytes: Uint8Array; type: string }) {
    const bytes = file?.bytes ?? (await jpegImage(320, 240));
    const type = file?.type ?? "image/jpeg";
    const init = await media.initUpload(forEvent, { name, size: bytes.length, type });
    assert.ok(init.ok);
    await putToTarget(realStorage, init.body.upload, bytes, { now: clock.now });
    clock.now = new Date(clock.now.getTime() + 1000);
    assert.ok((await media.finalizeUpload(forEvent, init.body.uploadId)).ok);
    return init.body.uploadId;
  }

  async function requestExport(scope: "all" | "favorites", forEvent: EventRecord = event) {
    const result = await service.request(forEvent.id, forEvent.hostId, scope);
    assert.ok(result.ok, `request ${scope}`);
    return result;
  }

  async function body(result: DownloadResult): Promise<Buffer> {
    assert.ok(result.ok, `download failed with ${result.status}`);
    return Buffer.from(await new Response(result.body).arrayBuffer());
  }

  const originalOf = async (id: string, eventId = event.id) => (await realStorage.readAll(`events/${eventId}/originals/${id}`))!;
  const tempFiles = async () => readdir(config.tempDir).catch(() => [] as string[]);
  const jobOf = async (kind: string, subjectId: string) =>
    (await sql<{ state: string; attempts: number; run_after: Date }[]>`
      select state, attempts, run_after from jobs where kind = ${kind} and subject_id = ${subjectId}`)[0];

  return {
    sql, clock, config, storage: realStorage, repo, exportRepo, media, service, queue, mediaWorker, exportWorker,
    event, other, upload, requestExport, body, originalOf, tempFiles, jobOf,
  };
}

test("all vs favorites: byte-identical originals, hidden included, deleted/pending/other events excluded", async (t) => {
  const s = await setup(t);
  const heic = { bytes: await readFile(HEIC_FIXTURE), type: "image/heic" };
  const a = await s.upload("IMG_0001.JPG");
  const b = await s.upload("IMG_0001.JPG"); // same name from another phone
  const c = await s.upload("IMG_0002.HEIC", s.event, heic);
  const d = await s.upload("to-delete.jpg");
  const pending = await s.media.initUpload(s.event, { name: "pending.jpg", size: 1000, type: "image/jpeg" });
  assert.ok(pending.ok);
  await s.upload("other-event.jpg", s.other);
  await s.media.applyBulk(s.event.id, "favorite", [a, c]);
  await s.media.applyBulk(s.event.id, "hide", [b, c]);
  await s.media.applyBulk(s.event.id, "delete", [d]);

  const first = await s.requestExport("all");
  assert.equal(first.created, true);
  assert.equal(first.export.state, "queued");
  assert.equal(first.export.downloadUrl, null);
  const repeat = await s.requestExport("all");
  assert.equal(repeat.export.id, first.export.id, "repeated requests reuse the queued export");
  assert.equal(repeat.created, false);

  assert.equal(await s.exportWorker.drain(), 1);
  const ready = (await s.service.get(s.event.id, first.export.id))!;
  assert.equal(ready.state, "ready");
  assert.equal(ready.photoCount, 3);
  assert.equal(ready.processedCount, 3);
  assert.equal(ready.downloadUrl, `/api/host/events/${s.event.id}/exports/${first.export.id}/download`);
  assert.equal(new Date(ready.expiresAt!).getTime(), s.clock.now.getTime() + DAY);
  assert.ok(!("archiveKey" in ready) && !JSON.stringify(ready).includes(".zip"), "no storage key in what the dashboard sees");

  const download = await s.service.openDownload(s.event.id, first.export.id, { range: null, ifRange: null });
  assert.ok(download.ok);
  assert.equal(download.headers["Content-Disposition"], 'attachment; filename="Rukisa_Laras-Bima_semua-foto_2026-11-14.zip"');
  const zip = readZip(await s.body(download));
  const root = "Laras & Bima - Semua foto";
  assert.deepEqual(zip.entries.map((e) => e.name), [
    `${root}/0001_IMG_0001.JPG`,
    `${root}/0002_IMG_0001.JPG`,
    `${root}/0003_IMG_0002.HEIC`,
    `${root}/${MANIFEST_NAME}`,
  ]);
  const originals = [await s.originalOf(a), await s.originalOf(b), await s.originalOf(c)];
  originals.forEach((original, i) => {
    const entry = zip.entries[i]!;
    assert.equal(entry.method, 0, "stored, not recompressed");
    assert.ok(entry.crcOk);
    assert.equal(sha(entry.data), sha(original), `${entry.name} is byte-identical to the original`);
  });
  assert.equal(sha(zip.entries[2]!.data), sha(heic.bytes), "HEIC exported as uploaded, no conversion");
  assert.match(zip.entries[3]!.data.toString("utf8"), new RegExp(`^${sha(originals[0]!)}  0001_IMG_0001\\.JPG\\n`));

  const favorites = await s.requestExport("favorites");
  await s.exportWorker.drain();
  const favZip = readZip(await s.body(await s.service.openDownload(s.event.id, favorites.export.id, { range: null, ifRange: null })));
  assert.deepEqual(favZip.entries.map((e) => e.name), [
    "Laras & Bima - Favorit/0001_IMG_0001.JPG",
    "Laras & Bima - Favorit/0002_IMG_0002.HEIC",
    `Laras & Bima - Favorit/${MANIFEST_NAME}`,
  ]);

  const unchanged = await s.requestExport("all");
  assert.equal(unchanged.export.id, first.export.id, "nothing changed: the ready archive is reused, not rebuilt");
  assert.equal(unchanged.export.state, "ready");

  // Event isolation: the other event's host context cannot see or download it.
  assert.equal(await s.service.get(s.other.id, first.export.id), null);
  assert.equal((await s.service.openDownload(s.other.id, first.export.id, { range: null, ifRange: null })).status, 404);
  assert.deepEqual(
    (await s.service.options(s.other.id)).map((o) => [o.scope, o.eligibleCount, o.latest]),
    [["all", 1, null], ["favorites", 0, null]],
  );
});

test("requests are validated: unknown scope, nothing to export", async (t) => {
  const s = await setup(t);
  assert.deepEqual(await s.service.request(s.event.id, s.event.hostId, "../../etc"), { ok: false, status: 400, error: "invalid_scope" });
  assert.deepEqual(await s.service.request(s.event.id, s.event.hostId, "all"), { ok: false, status: 409, error: "nothing_to_export" });
  await s.upload();
  assert.deepEqual(await s.service.request(s.event.id, s.event.hostId, "favorites"), { ok: false, status: 409, error: "nothing_to_export" });
  assert.equal((await s.sql`select 1 from exports`).length, 0);
});

test("deleting a photo invalidates ready and in-progress exports and removes their archives only", async (t) => {
  const s = await setup(t);
  const [a, b] = [await s.upload(), await s.upload()];
  await s.mediaWorker.drain(); // previews
  const ready = await s.requestExport("all");
  await s.exportWorker.drain();
  const key = exportArchiveKey(s.event.id, ready.export.id);
  assert.ok(await s.storage.stat(key));

  await s.media.applyBulk(s.event.id, "delete", [a]);
  assert.equal((await s.service.get(s.event.id, ready.export.id))?.state, "invalidated");
  const refused = await s.service.openDownload(s.event.id, ready.export.id, { range: null, ifRange: null });
  assert.deepEqual([refused.status, refused.ok ? null : refused.state], [410, "invalidated"]);
  await s.mediaWorker.drain(); // photo cleanup + archive cleanup
  assert.equal(await s.storage.stat(key), null, "stale archive deleted");
  assert.ok((await s.exportRepo.get(ready.export.id))?.archiveDeletedAt);
  for (const k of [`events/${s.event.id}/originals/${b}`, derivativeKey(s.event.id, b, "thumb"), derivativeKey(s.event.id, b, "preview")]) {
    assert.ok(await s.storage.stat(k), `${k} untouched by archive cleanup`);
  }

  // In progress: the snapshot exists, then a photo in it is deleted before the build finishes.
  const c = await s.upload();
  const building = await s.requestExport("all");
  assert.equal(building.created, true, "the invalidated archive is not reused");
  const started = await s.exportRepo.startProcessing(building.export.id, s.clock.now, { staleBefore: s.clock.now, maxConcurrent: 1 });
  assert.equal(started.status, "started");
  await s.media.applyBulk(s.event.id, "delete", [c]);
  assert.equal((await s.exportRepo.get(building.export.id))?.state, "invalidated");
  await s.exportWorker.drain();
  assert.equal((await s.exportRepo.get(building.export.id))?.state, "invalidated", "the build does not resurrect it");
  assert.equal(await s.storage.stat(exportArchiveKey(s.event.id, building.export.id)), null);
  assert.deepEqual(await s.tempFiles(), []);

  // Without the immediate hook (e.g. crash right after accepting deletion): the download path and
  // the photo cleanup job still refuse and invalidate the archive.
  const fresh = await s.requestExport("all");
  await s.exportWorker.drain();
  assert.equal((await s.service.get(s.event.id, fresh.export.id))?.state, "ready");
  await s.repo.requestDeletion(s.event.id, [b], s.clock.now);
  const stale = await s.service.openDownload(s.event.id, fresh.export.id, { range: null, ifRange: null });
  assert.deepEqual([stale.status, stale.ok ? null : stale.state], [410, "invalidated"]);
  await s.mediaWorker.drain();
  assert.equal(await s.storage.stat(exportArchiveKey(s.event.id, fresh.export.id)), null);
});

test("a missing original or a corrupted original fails the export explicitly, with no archive", async (t) => {
  const s = await setup(t);
  const [a, b] = [await s.upload("a.jpg"), await s.upload("b.jpg")];
  await s.storage.delete(`events/${s.event.id}/originals/${b}`); // lost outside the app
  const missing = await s.requestExport("all");
  await s.exportWorker.drain();
  const failed = (await s.exportRepo.get(missing.export.id))!;
  assert.equal(failed.state, "failed");
  assert.equal(failed.failureReason, "missing_originals");
  assert.match(failed.failureDetail!, /0002_b\.jpg/);
  assert.equal((await s.jobOf(EXPORT_BUILD_JOB, missing.export.id))?.state, "failed");

  // Same size, different bytes: caught by the SHA-256 recorded at upload.
  const original = await s.originalOf(a);
  const tampered = Buffer.from(original);
  tampered[tampered.length - 10] = tampered[tampered.length - 10]! ^ 0xff;
  await writeFile(path.join(s.config.tempDir, "..", "..", "objects", "events", s.event.id, "originals", a), tampered);
  await s.repo.requestDeletion(s.event.id, [b], s.clock.now); // only `a` remains
  const corrupt = await s.requestExport("all");
  await s.exportWorker.drain();
  const corrupted = (await s.exportRepo.get(corrupt.export.id))!;
  assert.deepEqual([corrupted.state, corrupted.failureReason], ["failed", "corrupted_original"]);

  await s.mediaWorker.drain(); // cleanup of failed exports
  for (const id of [missing.export.id, corrupt.export.id]) {
    assert.equal(await s.storage.stat(exportArchiveKey(s.event.id, id)), null);
  }
  assert.deepEqual(await s.tempFiles(), []);
  const retry = await s.requestExport("all");
  assert.equal(retry.created, true, "retry after a failure creates a new export");
});

test("not enough disk space fails before anything is written", async (t) => {
  const s = await setup(t, { freeBytes: async () => 100 });
  await s.upload();
  const { export: requested } = await s.requestExport("all");
  await s.exportWorker.drain();
  const record = (await s.exportRepo.get(requested.id))!;
  assert.deepEqual([record.state, record.failureReason], ["failed", "insufficient_space"]);
  assert.ok(record.estimatedBytes! > 0);
  assert.deepEqual(await s.tempFiles(), []);
});

test("transient storage errors retry with backoff, then fail with a reason", async (t) => {
  let failures = 0;
  const s = await setup(t, {
    storage: (real) => ({
      ...real,
      async putFile() {
        failures += 1;
        throw new Error("EIO: storage unavailable");
      },
    }),
  });
  await s.upload();
  const { export: requested } = await s.requestExport("all");
  for (let attempt = 1; attempt <= 4; attempt++) {
    assert.equal(await s.exportWorker.drain(), 1);
    s.clock.now = new Date(s.clock.now.getTime() + 2000);
  }
  assert.equal(failures, 4);
  const record = (await s.exportRepo.get(requested.id))!;
  assert.deepEqual([record.state, record.failureReason], ["failed", "error"]);
  assert.match(record.failureDetail!, /EIO/);
  assert.deepEqual(await s.tempFiles(), [], "no partial archive left after any attempt");
});

test("a crashed build is reclaimed after its lease and completes; state survives a reconnect", async (t) => {
  const s = await setup(t);
  await s.upload();
  await s.upload();
  const { export: requested } = await s.requestExport("all");

  // Worker A claims the job, starts processing, writes part of the archive, then dies.
  const crashed = await s.queue.claim("worker-a", s.clock.now, [EXPORT_BUILD_JOB]);
  assert.equal(crashed?.subjectId, requested.id);
  await s.exportRepo.startProcessing(requested.id, s.clock.now, { staleBefore: s.clock.now, maxConcurrent: 1 });
  await mkdir(s.config.tempDir, { recursive: true });
  await writeFile(path.join(s.config.tempDir, `${requested.id}.zip.part`), "partial");

  assert.equal((await s.service.get(s.event.id, requested.id))?.state, "processing");
  assert.equal((await s.requestExport("all")).export.id, requested.id, "a repeated request joins the running export");
  assert.equal(await s.exportWorker.drain(), 0, "lease still valid: nobody else takes the job");

  s.clock.now = new Date(s.clock.now.getTime() + DEFAULT_LEASE_MS + 1000);
  assert.equal(await s.exportWorker.drain(), 1);
  assert.equal((await s.jobOf(EXPORT_BUILD_JOB, requested.id))?.attempts, 2);
  assert.deepEqual(await s.tempFiles(), [], "the partial file was replaced and cleaned up");

  const reopened = reopenTestDatabase(t, s.sql);
  const service = createExportService({ exports: createExportRepository(reopened), storage: s.storage, now: () => s.clock.now });
  const persisted = await service.get(s.event.id, requested.id);
  assert.equal(persisted?.state, "ready");
  const zip = readZip(await s.body(await service.openDownload(s.event.id, requested.id, { range: null, ifRange: null })));
  assert.equal(zip.entries.length, 3);
  assert.ok(zip.entries.every((e) => e.crcOk));
});

test("one archive is built at a time; a waiting export is deferred without using an attempt", async (t) => {
  const s = await setup(t);
  await s.upload();
  await s.upload("other.jpg", s.other);
  const first = await s.requestExport("all");
  const second = await s.requestExport("all", s.other);

  // Another process is building the first export (live heartbeat).
  await s.queue.claim("worker-b", s.clock.now, [EXPORT_BUILD_JOB]);
  await s.exportRepo.startProcessing(first.export.id, s.clock.now, { staleBefore: s.clock.now, maxConcurrent: 1 });

  assert.equal(await s.exportWorker.drain(1), 1);
  const waiting = await s.jobOf(EXPORT_BUILD_JOB, second.export.id);
  assert.deepEqual([waiting?.state, waiting?.attempts], ["queued", 0]);
  assert.equal(waiting?.run_after.getTime(), s.clock.now.getTime() + SLOT_RETRY_MS);
  assert.equal((await s.service.get(s.other.id, second.export.id))?.state, "queued");

  await s.exportRepo.markFailed(first.export.id, "error", "test: other build stopped", s.clock.now);
  s.clock.now = new Date(s.clock.now.getTime() + SLOT_RETRY_MS);
  await s.exportWorker.drain();
  assert.equal((await s.service.get(s.other.id, second.export.id))?.state, "ready");
});

test("archives expire after the TTL and cleanup removes only the archive; newer exports supersede older ones", async (t) => {
  const s = await setup(t);
  const a = await s.upload();
  await s.mediaWorker.drain();
  const first = await s.requestExport("all");
  await s.exportWorker.drain();

  await s.upload(); // a new photo: the next request builds a new archive
  const second = await s.requestExport("all");
  assert.notEqual(second.export.id, first.export.id);
  await s.exportWorker.drain();
  assert.equal((await s.exportRepo.get(first.export.id))?.state, "expired", "superseded by the newer archive");
  await s.mediaWorker.drain();
  assert.equal(await s.storage.stat(exportArchiveKey(s.event.id, first.export.id)), null);

  s.clock.now = new Date(s.clock.now.getTime() + DAY);
  assert.equal((await s.service.get(s.event.id, second.export.id))?.state, "expired", "shown expired before the task runs");
  const late = await s.service.openDownload(s.event.id, second.export.id, { range: null, ifRange: null });
  assert.deepEqual([late.status, late.ok ? null : late.state], [410, "expired"]);
  await s.mediaWorker.runPeriodic();
  await s.mediaWorker.drain();
  const expired = (await s.exportRepo.get(second.export.id))!;
  assert.equal(expired.state, "expired");
  assert.ok(expired.archiveDeletedAt);
  assert.equal(await s.storage.stat(exportArchiveKey(s.event.id, second.export.id)), null);
  for (const k of [`events/${s.event.id}/originals/${a}`, derivativeKey(s.event.id, a, "thumb"), derivativeKey(s.event.id, a, "preview")]) {
    assert.ok(await s.storage.stat(k), `${k} kept`);
  }
  assert.deepEqual(await s.storage.list("exports/"), []);
});

test("downloads support single byte ranges for resumable transfers", async (t) => {
  const s = await setup(t);
  await s.upload();
  const { export: requested } = await s.requestExport("all");
  await s.exportWorker.drain();
  const full = await s.body(await s.service.openDownload(s.event.id, requested.id, { range: null, ifRange: null }));

  const part = await s.service.openDownload(s.event.id, requested.id, { range: "bytes=100-", ifRange: null });
  assert.ok(part.ok);
  assert.equal(part.status, 206);
  assert.equal(part.headers["Content-Range"], `bytes 100-${full.length - 1}/${full.length}`);
  assert.deepEqual(await s.body(part), full.subarray(100));

  const etag = part.headers.ETag!;
  const resumed = await s.service.openDownload(s.event.id, requested.id, { range: "bytes=0-9", ifRange: etag });
  assert.deepEqual(await s.body(resumed), full.subarray(0, 10));
  const changed = await s.service.openDownload(s.event.id, requested.id, { range: "bytes=0-9", ifRange: '"other"' });
  assert.equal(changed.status, 200, "If-Range mismatch sends the whole archive");
  const beyond = await s.service.openDownload(s.event.id, requested.id, { range: `bytes=${full.length}-`, ifRange: null });
  assert.deepEqual([beyond.status, beyond.ok ? null : beyond.headers?.["Content-Range"]], [416, `bytes */${full.length}`]);
});

test("route ids: only well-formed UUIDs reach the database", () => {
  assert.ok(isExportId("1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d"));
  for (const bad of ["-".repeat(36), "not-a-uuid", "1D2C3B4A-5E6F-4A7B-8C9D-0E1F2A3B4C5D", "../../exports"]) assert.equal(isExportId(bad), false, bad);
});

test("range parsing", () => {
  assert.deepEqual(parseRange("bytes=0-99", 1000), { start: 0, end: 99 });
  assert.deepEqual(parseRange("bytes=900-", 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange("bytes=-100", 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange("bytes=0-5000", 1000), { start: 0, end: 999 });
  assert.equal(parseRange("bytes=0-1,5-9", 1000), null, "multiple ranges: whole archive");
  assert.equal(parseRange("items=0-1", 1000), null);
  assert.equal(parseRange("bytes=1000-", 1000), "unsatisfiable");
  assert.equal(parseRange("bytes=-0", 1000), "unsatisfiable");
  assert.equal(parseRange("bytes=5-1", 1000), "unsatisfiable");
});
