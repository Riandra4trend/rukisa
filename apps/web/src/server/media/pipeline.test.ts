import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test, type TestContext } from "node:test";
import sharp from "sharp";
import { createMediaRepository } from "../db/media-repository.ts";
import { createJobQueue } from "../jobs/job-queue.ts";
import { createWorker } from "../jobs/worker.ts";
import { createMediaService } from "../media-service.ts";
import { createLocalStorage } from "../storage/local-storage.ts";
import type { ObjectStorage } from "../storage/types.ts";
import { HEIC_FIXTURE, canDecodeHevc, corruptJpeg, exifHasGps, orientedJpegWithGps } from "../test-images.ts";
import { createTestEvent, putToTarget, tempDir, testDatabase } from "../test-helpers.ts";
import { createDerivativesHandler } from "./derivatives-job.ts";

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const silent = { warn: () => {}, error: () => {} };

async function setup(t: TestContext, options: { storage?: (real: ObjectStorage) => ObjectStorage } = {}) {
  const sql = await testDatabase(t);
  const clock = { now: new Date("2026-11-14T03:00:00Z") };
  const storage = createLocalStorage({ rootDir: await tempDir(t), secret: "s".repeat(32) });
  const repo = createMediaRepository(sql);
  const media = createMediaService({ repo, storage, now: () => clock.now });
  const event = await createTestEvent(sql);
  const queue = createJobQueue(sql);
  const handler = createDerivativesHandler({ repo, storage: options.storage ? options.storage(storage) : storage });
  const worker = createWorker({ queue, handlers: { "media.derivatives": handler }, now: () => clock.now, log: silent });

  async function upload(bytes: Uint8Array, type = "image/jpeg", forEvent = event) {
    const init = await media.initUpload(forEvent, { name: "IMG_1.jpg", size: bytes.length, type });
    assert.ok(init.ok, JSON.stringify(init));
    await putToTarget(storage, init.body.upload, bytes, { now: clock.now });
    const done = await media.finalizeUpload(forEvent, init.body.uploadId);
    assert.ok(done.ok, JSON.stringify(done));
    return init.body.uploadId;
  }
  const jobRow = async (id: string) =>
    (await sql<{ state: string; attempts: number; run_after: Date; last_error: string | null }[]>`
      select state, attempts, run_after, last_error from jobs where subject_id = ${id}`)[0]!;
  const derivativeRows = async (id: string) =>
    (await sql<{ n: number }[]>`select count(*)::int as n from media_derivatives where media_id = ${id}`)[0]!.n;

  return { sql, clock, storage, repo, media, event, queue, handler, worker, upload, jobRow, derivativeRows };
}

test("verified upload → one queued job → thumb + preview; original bytes and checksum untouched", async (t) => {
  const { sql, storage, repo, media, event, worker, upload, derivativeRows } = await setup(t);
  const input = await orientedJpegWithGps();
  const id = await upload(input);
  // A repeated finalize must not enqueue a second job.
  await media.finalizeUpload(event, id);
  assert.equal((await sql`select count(*)::int as n from jobs where subject_id = ${id}`)[0]?.n, 1);
  assert.equal((await repo.get(id))?.derivativesStatus, "pending");

  assert.equal(await worker.drain(), 1);
  const record = (await repo.get(id))!;
  assert.equal(record.derivativesStatus, "ready");
  assert.equal(await derivativeRows(id), 2);

  const thumb = (await media.findDerivative(id, "thumb"))!;
  const preview = (await media.findDerivative(id, "preview"))!;
  assert.deepEqual([thumb.width, thumb.height, preview.width, preview.height], [200, 400, 300, 600]);
  assert.match(thumb.storageKey, new RegExp(`^events/${event.id}/derivatives/${id}/thumb\\.webp$`));
  for (const d of [thumb, preview]) {
    const bytes = (await storage.readAll(d.storageKey))!;
    assert.equal(bytes.length, d.bytes);
    const meta = await sharp(bytes).metadata();
    assert.equal(meta.exif, undefined);
    assert.equal(exifHasGps(meta.exif), false);
  }

  const original = (await storage.readAll(record.storageKey))!;
  assert.equal(sha256(original), sha256(input), "original bytes identical to what the guest sent");
  assert.equal(sha256(original), record.sha256, "recorded checksum still matches");
  assert.equal(exifHasGps((await sharp(original).metadata()).exif), true, "the private original keeps its EXIF");

  const [listed] = await media.listVerified(event.id, { limit: 10, offset: 0 });
  assert.deepEqual(listed?.thumb, { width: 200, height: 400 });
  assert.equal(await worker.drain(), 0, "nothing left to do");
});

test("duplicate execution of the same job is harmless", async (t) => {
  const { repo, handler, upload, derivativeRows } = await setup(t);
  const id = await upload(await orientedJpegWithGps());
  const job = { id: "manual", kind: "media.derivatives", subjectId: id, attempts: 1, maxAttempts: 4 };
  const context = { heartbeat: async () => {} };
  await Promise.all([handler.run(job, context), handler.run(job, context)]);
  await handler.run(job, context);
  assert.equal(await derivativeRows(id), 2);
  assert.equal((await repo.get(id))?.derivativesStatus, "ready");
});

test("concurrent workers never claim the same job (SKIP LOCKED)", async (t) => {
  const { clock, queue, upload } = await setup(t);
  await upload(await orientedJpegWithGps());
  await upload(await orientedJpegWithGps());
  const [a, b, c] = await Promise.all([
    queue.claim("worker-a", clock.now),
    queue.claim("worker-b", clock.now),
    queue.claim("worker-c", clock.now),
  ]);
  const claimed = [a, b, c].filter(Boolean);
  assert.equal(claimed.length, 2);
  assert.notEqual(claimed[0]!.id, claimed[1]!.id);
});

test("a transient failure is retried after a backoff and then succeeds", async (t) => {
  let failures = 1;
  const { clock, repo, worker, upload, jobRow } = await setup(t, {
    storage: (real) => ({
      ...real,
      readAll: async (key) => {
        if (failures-- > 0) throw new Error("EIO: simulated disk hiccup");
        return real.readAll(key);
      },
    }),
  });
  const id = await upload(await orientedJpegWithGps());

  assert.equal(await worker.drain(), 1);
  const queued = await jobRow(id);
  assert.equal(queued.state, "queued");
  assert.equal(queued.attempts, 1);
  assert.match(queued.last_error ?? "", /EIO/);
  assert.equal(queued.run_after.getTime(), clock.now.getTime() + 10_000);
  assert.equal((await repo.get(id))?.derivativesStatus, "pending");

  assert.equal(await worker.drain(), 0, "not due yet");
  clock.now = new Date(clock.now.getTime() + 11_000);
  assert.equal(await worker.drain(), 1);
  assert.equal((await repo.get(id))?.derivativesStatus, "ready");
  assert.equal((await jobRow(id)).state, "done");
});

test("repeated transient failures give up as 'failed' and keep the original", async (t) => {
  const { clock, storage, repo, worker, upload, jobRow } = await setup(t, {
    storage: (real) => ({ ...real, readAll: async () => Promise.reject(new Error("EIO: always")) }),
  });
  const input = await orientedJpegWithGps();
  const id = await upload(input);
  for (let i = 0; i < 4; i++) {
    await worker.drain();
    clock.now = new Date(clock.now.getTime() + 20 * 60_000);
  }
  const job = await jobRow(id);
  assert.deepEqual([job.state, job.attempts], ["failed", 4]);
  const record = (await repo.get(id))!;
  assert.deepEqual([record.state, record.derivativesStatus], ["verified", "failed"]);
  assert.equal(sha256((await storage.readAll(record.storageKey))!), sha256(input));
});

test("corrupt image that passed the signature check: verified original kept, preview 'failed', no retry", async (t) => {
  const { storage, repo, worker, upload, jobRow, derivativeRows } = await setup(t);
  const bytes = corruptJpeg();
  const id = await upload(bytes);
  assert.equal((await repo.get(id))?.state, "verified");

  await worker.drain();
  const job = await jobRow(id);
  assert.deepEqual([job.state, job.attempts], ["failed", 1]);
  assert.equal((await repo.get(id))?.derivativesStatus, "failed");
  assert.equal(await derivativeRows(id), 0);
  assert.equal(sha256((await storage.readAll((await repo.get(id))!.storageKey))!), sha256(bytes));
});

test("real HEVC HEIC: verified and kept; preview generated only if the decoder supports HEVC", async (t) => {
  const { storage, repo, worker, upload, jobRow } = await setup(t);
  const heic = await readFile(HEIC_FIXTURE);
  const id = await upload(heic, "image/heic");
  const record = (await repo.get(id))!;
  assert.deepEqual([record.state, record.verifiedType], ["verified", "image/heic"]);

  await worker.drain();
  if (await canDecodeHevc(HEIC_FIXTURE)) {
    assert.equal((await repo.get(id))?.derivativesStatus, "ready");
  } else {
    assert.equal((await repo.get(id))?.derivativesStatus, "unsupported");
    const job = await jobRow(id);
    assert.deepEqual([job.state, job.attempts], ["failed", 1]);
    assert.match(job.last_error ?? "", /HEVC/);
  }
  assert.equal(sha256((await storage.readAll(record.storageKey))!), sha256(heic), "original HEIC untouched");
});

test("a job left running by a crashed worker is picked up after its lease expires", async (t) => {
  const { clock, queue, repo, worker, upload, jobRow } = await setup(t);
  const id = await upload(await orientedJpegWithGps());
  assert.ok(await queue.claim("crashed-worker", clock.now)); // claimed, then the process dies

  assert.equal(await worker.drain(), 0, "lease still valid");
  clock.now = new Date(clock.now.getTime() + 6 * 60_000);
  assert.equal(await worker.drain(), 1);
  assert.equal((await repo.get(id))?.derivativesStatus, "ready");
  assert.deepEqual([(await jobRow(id)).state, (await jobRow(id)).attempts], ["done", 2]);
});

test("hosts can re-queue a failed preview, only within the photo's own event", async (t) => {
  const { sql, repo, media, event, worker, upload, jobRow } = await setup(t);
  const id = await upload(corruptJpeg());
  await worker.drain();
  const other = await createTestEvent(sql, { partnerOne: "Nadia" });

  assert.equal(await media.retryDerivatives(other.id, id), false);
  assert.equal(await media.retryDerivatives(event.id, id), true);
  assert.equal((await repo.get(id))?.derivativesStatus, "pending");
  assert.deepEqual([(await jobRow(id)).state, (await jobRow(id)).attempts], ["queued", 0]);
  assert.equal(await media.retryDerivatives(event.id, id), false, "already pending");
});
