import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { CLEANUP_JOB, createMediaRepository } from "../db/media-repository.ts";
import { createJobQueue } from "../jobs/job-queue.ts";
import { createWorker } from "../jobs/worker.ts";
import { FINALIZE_GRACE_MS, UPLOAD_URL_TTL_MS, createMediaService } from "../media-service.ts";
import { createLocalStorage, type LocalObjectStorage } from "../storage/local-storage.ts";
import { jpegImage } from "../test-images.ts";
import { createTestEvent, putToTarget, tempDir, testDatabase } from "../test-helpers.ts";
import { createCleanupHandler } from "./cleanup-job.ts";
import { createDerivativesHandler, derivativeKey } from "./derivatives-job.ts";
import { renderDerivatives } from "./derivatives.ts";
import { createUploadExpiry } from "./maintenance.ts";
import { reconcileStorage } from "./reconcile.ts";

const silent = { warn: () => {}, error: () => {} };
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

async function setup(
  t: TestContext,
  options: { storage?: (real: LocalObjectStorage) => LocalObjectStorage; render?: typeof renderDerivatives } = {},
) {
  const sql = await testDatabase(t);
  const clock = { now: new Date("2026-11-14T03:00:00Z") };
  const realStorage = createLocalStorage({ rootDir: await tempDir(t), secret: "s".repeat(32) });
  const storage = options.storage ? options.storage(realStorage) : realStorage;
  const repo = createMediaRepository(sql);
  const media = createMediaService({ repo, storage: realStorage, now: () => clock.now });
  const event = await createTestEvent(sql);
  const other = await createTestEvent(sql, { partnerOne: "Nadia" });
  const derivatives = createDerivativesHandler({ repo, storage, render: options.render });
  const cleanup = createCleanupHandler({ repo, storage, now: () => clock.now });
  const worker = createWorker({
    queue: createJobQueue(sql),
    handlers: { "media.derivatives": derivatives, "media.cleanup": cleanup },
    now: () => clock.now,
    log: silent,
  });

  async function upload(forEvent = event) {
    const bytes = await jpegImage(640, 480);
    const init = await media.initUpload(forEvent, { name: "IMG.jpg", size: bytes.length, type: "image/jpeg" });
    assert.ok(init.ok);
    await putToTarget(realStorage, init.body.upload, bytes, { now: clock.now });
    clock.now = new Date(clock.now.getTime() + 1000);
    assert.ok((await media.finalizeUpload(forEvent, init.body.uploadId)).ok);
    return init.body.uploadId;
  }
  const keysOf = (id: string, eventId = event.id) => [
    `events/${eventId}/originals/${id}`,
    derivativeKey(eventId, id, "thumb"),
    derivativeKey(eventId, id, "preview"),
  ];
  const presentKeys = async (keys: string[]) =>
    (await Promise.all(keys.map(async (key) => ((await realStorage.stat(key)) ? key : null)))).filter(Boolean);
  const cleanupJob = async (id: string) =>
    (await sql<{ state: string; attempts: number; last_error: string | null }[]>`
      select state, attempts, last_error from jobs where kind = ${CLEANUP_JOB} and subject_id = ${id}`)[0];

  return { sql, clock, storage: realStorage, repo, media, event, other, worker, derivatives, upload, keysOf, presentKeys, cleanupJob };
}

test("favorite and hide persist, filter the gallery, and stay scoped to the event", async (t) => {
  const { repo, media, event, other, upload } = await setup(t);
  const [a, b, c] = [await upload(), await upload(), await upload()];
  const foreign = await upload(other);

  const fav = await media.applyBulk(event.id, "favorite", [a, b, foreign, "not-a-uuid"]);
  assert.deepEqual(fav?.succeeded.sort(), [a, b].sort());
  assert.deepEqual(fav?.failed, [
    { id: "not-a-uuid", reason: "invalid_id" },
    { id: foreign, reason: "not_found" },
  ]);
  assert.equal((await repo.get(foreign))?.favoritedAt, null, "other event untouched");

  assert.deepEqual((await media.applyBulk(event.id, "hide", [b, c]))?.succeeded.sort(), [b, c].sort());
  await media.applyBulk(event.id, "unfavorite", [b]);

  const ids = async (filter: "all" | "favorites" | "hidden") =>
    (await media.listVerified(event.id, { limit: 50, offset: 0 }, filter)).map((m) => m.id).sort();
  assert.deepEqual(await ids("favorites"), [a]);
  assert.deepEqual(await ids("hidden"), [b, c].sort());
  assert.deepEqual(await ids("all"), [a, b, c].sort(), "hosts still see hidden photos");
  assert.deepEqual(await media.galleryCounts(event.id).then((c) => [c.all, c.favorites, c.hidden]), [3, 1, 2]);
  assert.ok(await media.findVerifiedMedia(event.id, c), "hidden photo is still readable by the host");

  // Guest-visible view: hidden photos never appear.
  assert.deepEqual(await repo.listGuestVisible(event.id), [a]);
  await media.applyBulk(event.id, "unhide", [c]);
  assert.deepEqual((await repo.listGuestVisible(event.id)).sort(), [a, c].sort());

  const selectable = await media.listSelectable(event.id, "hidden");
  assert.deepEqual(selectable, [{ id: b, favorite: false, hidden: true }]);
});

test("bulk input is validated (empty, too many, wrong type)", async (t) => {
  const { media, event } = await setup(t);
  assert.equal(await media.applyBulk(event.id, "favorite", []), null);
  assert.equal(await media.applyBulk(event.id, "favorite", "nope"), null);
  assert.equal(await media.applyBulk(event.id, "favorite", Array.from({ length: 501 }, randomUUID)), null);
  const result = await media.applyBulk(event.id, "hide", [randomUUID(), 42]);
  assert.equal(result?.succeeded.length, 0);
  assert.equal(result?.failed.length, 2);
});

test("deletion revokes every read at once, is idempotent, and frees quota", async (t) => {
  const { sql, repo, media, event, other, upload, cleanupJob } = await setup(t);
  const [a, b] = [await upload(), await upload()];
  const foreign = await upload(other);
  await media.applyBulk(event.id, "favorite", [a]);

  const first = await media.applyBulk(event.id, "delete", [a, foreign]);
  assert.deepEqual(first?.succeeded, [a]);
  assert.deepEqual(first?.failed, [{ id: foreign, reason: "not_found" }], "cannot delete across events");
  assert.equal((await repo.get(foreign))?.state, "verified");

  const again = await media.applyBulk(event.id, "delete", [a, b]);
  assert.deepEqual(again?.succeeded, [b]);
  assert.deepEqual(again?.skipped, [{ id: a, reason: "already_deleting" }]);
  assert.equal((await sql`select count(*)::int as n from jobs where kind = ${CLEANUP_JOB}`)[0]?.n, 2, "one cleanup job per photo");

  assert.equal((await repo.get(a))?.state, "deleting");
  assert.equal(await media.findVerifiedMedia(event.id, a), null, "original/derivative routes now 404");
  assert.deepEqual(await media.listVerified(event.id, { limit: 10, offset: 0 }), []);
  assert.equal((await media.stats(event.id)).verifiedCount, 0);
  assert.deepEqual(await repo.listGuestVisible(event.id), []);
  assert.equal((await media.applyBulk(event.id, "favorite", [a]))?.failed[0]?.reason, "not_found", "no edits after deletion");
  assert.equal((await cleanupJob(a))?.state, "queued");

  const counts = await media.galleryCounts(event.id);
  assert.deepEqual([counts.all, counts.deleting], [0, 2]);
});

test("cleanup removes the original and every derivative, verifies, then scrubs the tombstone", async (t) => {
  const { repo, media, event, worker, upload, keysOf, presentKeys, cleanupJob, sql } = await setup(t);
  const id = await upload();
  await worker.drain(); // previews generated
  assert.equal((await presentKeys(keysOf(id))).length, 3);

  await media.applyBulk(event.id, "delete", [id]);
  await worker.drain();
  assert.deepEqual(await presentKeys(keysOf(id)), [], "original + thumb + preview gone");
  const record = (await repo.get(id))!;
  assert.equal(record.state, "deleted");
  assert.ok(record.deletedAt);
  assert.deepEqual([record.originalName, record.sha256], ["", null], "tombstone keeps no file name or checksum");
  assert.equal((await sql`select count(*)::int as n from media_derivatives where media_id = ${id}`)[0]?.n, 0);
  assert.equal((await cleanupJob(id))?.state, "done");
  assert.equal((await media.galleryCounts(event.id)).deletedRecently, 1);
  assert.equal((await media.applyBulk(event.id, "delete", [id]))?.skipped.length, 1, "deleting again is a no-op");
});

test("filesystem delete failure: row stays 'deleting', job retries, then is recoverable by the host", async (t) => {
  let failing = true;
  const { clock, repo, media, event, worker, upload, keysOf, presentKeys, cleanupJob } = await setup(t, {
    storage: (real) => ({
      ...real,
      delete: async (key) => (failing ? Promise.reject(new Error("EPERM: file locked by another process")) : real.delete(key)),
    }),
  });
  const id = await upload();
  await worker.drain();
  await media.applyBulk(event.id, "delete", [id]);

  for (let i = 0; i < 4; i++) {
    await worker.drain();
    clock.now = new Date(clock.now.getTime() + 20 * 60_000);
  }
  const job = await cleanupJob(id);
  assert.deepEqual([job?.state, job?.attempts], ["failed", 4]);
  assert.match(job?.last_error ?? "", /EPERM/);
  assert.equal((await repo.get(id))?.state, "deleting", "never reported as deleted");
  assert.equal(await media.findVerifiedMedia(event.id, id), null, "still unreadable");
  assert.equal((await presentKeys(keysOf(id))).length, 3, "files still there, honestly reported");
  assert.equal((await media.galleryCounts(event.id)).cleanupFailed, 1);

  failing = false;
  assert.equal(await media.retryFailedCleanup(event.id), 1);
  await worker.drain();
  assert.equal((await repo.get(id))?.state, "deleted");
  assert.deepEqual(await presentKeys(keysOf(id)), []);
});

test("a delete that silently leaves the file is not treated as success", async (t) => {
  const { repo, media, event, worker, upload, cleanupJob } = await setup(t, {
    storage: (real) => ({ ...real, delete: async () => {} }), // pretends to delete
  });
  const id = await upload();
  await media.applyBulk(event.id, "delete", [id]);
  await worker.drain();
  assert.equal((await repo.get(id))?.state, "deleting");
  assert.match((await cleanupJob(id))?.last_error ?? "", /still present/);
});

test("cleanup interrupted mid-way (crashed worker) is reclaimed and completed", async (t) => {
  const { clock, sql, repo, media, event, worker, storage, upload, keysOf, presentKeys } = await setup(t);
  const id = await upload();
  await worker.drain(); // previews exist
  await media.applyBulk(event.id, "delete", [id]);

  // Another worker claimed the cleanup, removed only the original, then its process died.
  assert.ok(await createJobQueue(sql).claim("crashed-worker", clock.now));
  await storage.delete(keysOf(id)[0]!);
  assert.equal((await presentKeys(keysOf(id))).length, 2);
  assert.equal((await repo.get(id))?.state, "deleting");

  assert.equal(await worker.drain(), 0, "lease still valid");
  clock.now = new Date(clock.now.getTime() + 6 * 60_000);
  assert.equal(await worker.drain(), 1);
  assert.equal((await repo.get(id))?.state, "deleted");
  assert.deepEqual(await presentKeys(keysOf(id)), []);
});

test("processing and deletion race: previews finishing after deletion are not resurrected", async (t) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const { repo, media, event, worker, derivatives, upload, keysOf, presentKeys, sql } = await setup(t, {
    render: async (input) => {
      await gate; // rendering is "slow": deletion happens meanwhile
      return renderDerivatives(input);
    },
  });
  const id = await upload();
  const job = { id: "race", kind: "media.derivatives", subjectId: id, attempts: 1, maxAttempts: 4 };
  const rendering = derivatives.run(job, { heartbeat: async () => {} }); // passed the 'verified' check, now blocked in render

  await media.applyBulk(event.id, "delete", [id]);
  await worker.drain(); // cleanup: the derivatives job row is not 'running' (manual run), so it proceeds
  assert.equal((await repo.get(id))?.state, "deleted");

  release();
  await rendering; // writes files, then sees the photo is no longer verified and removes them
  assert.deepEqual(await presentKeys(keysOf(id)), [], "no resurrected previews");
  assert.equal((await sql`select count(*)::int as n from media_derivatives where media_id = ${id}`)[0]?.n, 0);
  assert.equal((await repo.get(id))?.state, "deleted");
});

test("cleanup waits while a preview job is running, then completes", async (t) => {
  const { clock, sql, repo, media, event, worker, upload, cleanupJob } = await setup(t);
  const id = await upload();
  // Preview job is mid-run in another worker.
  await sql`update jobs set state = 'running', locked_at = ${clock.now}, locked_by = 'other' where subject_id = ${id}`;
  await media.applyBulk(event.id, "delete", [id]);
  await worker.drain();
  assert.deepEqual([(await cleanupJob(id))?.state, (await repo.get(id))?.state], ["queued", "deleting"]);
  assert.match((await cleanupJob(id))?.last_error ?? "", /Preview processing still running/);

  await sql`update jobs set state = 'done', locked_at = null where kind = 'media.derivatives' and subject_id = ${id}`;
  clock.now = new Date(clock.now.getTime() + 11_000);
  await worker.drain();
  assert.equal((await repo.get(id))?.state, "deleted");
});

test("preview failures never delete originals; a queued preview job for a deleted photo is skipped", async (t) => {
  let renders = 0;
  const { clock, sql, repo, media, event, worker, upload, keysOf, presentKeys } = await setup(t, {
    render: async () => {
      renders += 1;
      throw new Error("EIO: temporary render failure");
    },
  });
  const id = await upload();
  await worker.drain(); // transient failure → retry later; the original is untouched
  assert.equal((await repo.get(id))?.state, "verified");
  assert.equal((await presentKeys([keysOf(id)[0]!])).length, 1);

  await media.applyBulk(event.id, "delete", [id]);
  clock.now = new Date(clock.now.getTime() + 11_000);
  await worker.drain(); // retry of the preview job (now skipped) + cleanup
  assert.equal(renders, 1, "no rendering for a photo being deleted");
  assert.equal((await repo.get(id))?.state, "deleted");
  const [previewJob] = await sql<{ state: string }[]>`select state from jobs where kind = 'media.derivatives' and subject_id = ${id}`;
  assert.equal(previewJob?.state, "done");
});

test("abandoned pending uploads expire (quota released, bytes removed); verified photos untouched", async (t) => {
  const { clock, repo, media, event, storage, upload } = await setup(t);
  const kept = await upload();
  const bytes = await jpegImage(320, 240);
  const init = await media.initUpload(event, { name: "half.jpg", size: bytes.length, type: "image/jpeg" });
  assert.ok(init.ok);
  await putToTarget(storage, init.body.upload, bytes, { now: clock.now }); // bytes arrived, never finalized
  const abandoned = init.body.uploadId;

  const expire = createUploadExpiry({ repo, storage, log: silent });
  assert.equal(await expire(clock.now), 0, "not expired yet");
  clock.now = new Date(clock.now.getTime() + UPLOAD_URL_TTL_MS + FINALIZE_GRACE_MS + 1000);
  assert.equal(await expire(clock.now), 1);
  assert.deepEqual([(await repo.get(abandoned))?.state, (await repo.get(abandoned))?.rejectReason], ["rejected", "upload_expired"]);
  assert.equal(await storage.stat(`events/${event.id}/originals/${abandoned}`), null);
  assert.equal((await repo.get(kept))?.state, "verified");
  assert.equal(sha256((await storage.readAll(`events/${event.id}/originals/${kept}`))!).length, 64);
  assert.deepEqual(await media.finalizeUpload(event, abandoned), { ok: false, status: 410, error: "upload_expired" });
});

test("reconcile: dry run reports, apply removes only safe orphans, never unknown originals", async (t) => {
  const { clock, sql, repo, media, event, worker, storage, upload, keysOf } = await setup(t);
  const live = await upload();
  const gone = await upload();
  await worker.drain();
  await media.applyBulk(event.id, "delete", [gone]);
  await worker.drain();
  // Orphans: a derivative re-appearing for the deleted photo, and an original with no row at all
  // (e.g. legacy data not imported yet), stored through the normal signed-upload path.
  await storage.put(derivativeKey(event.id, gone, "thumb"), new Uint8Array([1]), "image/webp");
  const unknownOriginal = `events/${event.id}/originals/${randomUUID()}`;
  const target = storage.createUploadTarget({
    key: unknownOriginal,
    contentType: "image/jpeg",
    size: 3,
    expiresAt: new Date(clock.now.getTime() + 60_000),
  });
  await putToTarget(storage, target, new Uint8Array([0xff, 0xd8, 0xff]), { now: clock.now });
  assert.equal((await sql`select count(*)::int as n from media`)[0]?.n, 2, "no row for the unknown original");

  const dry = await reconcileStorage({ repo, storage, now: clock.now, apply: false });
  assert.deepEqual(dry.orphanDerivatives, [derivativeKey(event.id, gone, "thumb")]);
  assert.deepEqual(dry.unknownOriginals, [unknownOriginal]);
  assert.equal(dry.removed, 0);
  assert.ok(await storage.stat(derivativeKey(event.id, gone, "thumb")), "dry run removes nothing");

  const applied = await reconcileStorage({ repo, storage, now: clock.now, apply: true });
  assert.equal(applied.removed, 1);
  assert.equal(await storage.stat(derivativeKey(event.id, gone, "thumb")), null);
  assert.ok(await storage.stat(unknownOriginal), "originals without a row are never removed");
  for (const key of keysOf(live)) assert.ok(await storage.stat(key), "live photo untouched");
});
