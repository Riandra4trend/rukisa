import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test, type TestContext } from "node:test";
import { createMediaRepository } from "./db/media-repository.ts";
import type { EventRecord } from "./events.ts";
import { FINALIZE_GRACE_MS, UPLOAD_URL_TTL_MS, createMediaService, type InitUploadBody } from "./media-service.ts";
import { createLocalStorage } from "./storage/local-storage.ts";
import { JPEG_BYTES, createTestEvent, putToTarget, tempDir, testDatabase } from "./test-helpers.ts";

async function setup(t: TestContext) {
  const sql = await testDatabase(t);
  const root = await tempDir(t);
  const clock = { now: new Date("2026-11-14T03:00:00Z") };
  const storage = createLocalStorage({ rootDir: root, secret: "s".repeat(32) });
  const media = createMediaService({ repo: createMediaRepository(sql), storage, now: () => clock.now });
  const event = await createTestEvent(sql);

  async function init(file = { name: "IMG_0001.jpg", size: JPEG_BYTES.length, type: "image/jpeg" }, forEvent: EventRecord = event) {
    const result = await media.initUpload(forEvent, file);
    assert.ok(result.ok, `init failed: ${JSON.stringify(result)}`);
    return result.body as InitUploadBody;
  }
  const put = (body: InitUploadBody, bytes: Uint8Array = JPEG_BYTES) =>
    putToTarget(storage, body.upload, bytes, { now: clock.now });

  return { sql, clock, storage, media, event, init, put };
}

test("happy path: init, direct PUT, finalize verifies the stored original", async (t) => {
  const { media, event, init, put } = await setup(t);
  const upload = await init();
  assert.equal(upload.upload.url.startsWith(`/api/demo-storage/events/${event.id}/originals/`), true);
  assert.deepEqual(await put(upload), { ok: true });

  const result = await media.finalizeUpload(event, upload.uploadId);
  assert.deepEqual(result, {
    ok: true,
    status: 200,
    body: { uploadId: upload.uploadId, state: "verified", bytes: JPEG_BYTES.length, type: "image/jpeg" },
  });

  const [stored] = await media.listVerified(event.id, { limit: 10, offset: 0 });
  assert.equal(stored?.sha256, createHash("sha256").update(JPEG_BYTES).digest("hex"));
  assert.equal(stored?.originalName, "IMG_0001.jpg");
  assert.equal((await media.stats(event.id)).verifiedCount, 1);
});

test("finalize is idempotent, including concurrent calls", async (t) => {
  const { media, event, init, put } = await setup(t);
  const upload = await init();
  await put(upload);

  const [a, b] = await Promise.all([
    media.finalizeUpload(event, upload.uploadId),
    media.finalizeUpload(event, upload.uploadId),
  ]);
  const c = await media.finalizeUpload(event, upload.uploadId);
  assert.deepEqual(a, b);
  assert.deepEqual(a, c);
  assert.equal((await media.listVerified(event.id, { limit: 10, offset: 0 })).length, 1);
});

test("a second service instance (another process) cannot double-verify", async (t) => {
  const { sql, clock, storage, media, event, init, put } = await setup(t);
  const other = createMediaService({ repo: createMediaRepository(sql), storage, now: () => clock.now });
  const upload = await init();
  await put(upload);

  const [a, b] = await Promise.all([media.finalizeUpload(event, upload.uploadId), other.finalizeUpload(event, upload.uploadId)]);
  assert.equal(a.ok && b.ok, true);
  assert.equal((await media.stats(event.id)).verifiedCount, 1);
});

test("finalize before the bytes arrive is retryable and never reports success", async (t) => {
  const { media, event, init, put } = await setup(t);
  const upload = await init();

  assert.deepEqual(await media.finalizeUpload(event, upload.uploadId), { ok: false, status: 409, error: "object_missing" });
  assert.equal((await media.stats(event.id)).verifiedCount, 0);

  await put(upload);
  assert.equal((await media.finalizeUpload(event, upload.uploadId)).ok, true);
});

test("bytes that are not a photo are rejected and deleted, whatever the file name says", async (t) => {
  const { media, event, init, put, storage } = await setup(t);
  const fake = new TextEncoder().encode("<html>definitely not a jpeg</html>");
  const upload = await init({ name: "IMG_0002.jpg", size: fake.length, type: "image/jpeg" });
  await put(upload, fake);

  const expected = { ok: false, status: 422, error: "signature_mismatch" };
  assert.deepEqual(await media.finalizeUpload(event, upload.uploadId), expected);
  assert.deepEqual(await media.finalizeUpload(event, upload.uploadId), expected);
  assert.equal(await storage.inspect(upload.upload.url.split("?")[0]!.replace("/api/demo-storage/", "")), null);
  assert.equal((await media.stats(event.id)).verifiedCount, 0);
});

test("init enforces type, size, upload window, pause switch and the event quota", async (t) => {
  const { sql, clock, media, event, init } = await setup(t);
  const file = { name: "a.jpg", size: 10, type: "image/jpeg" };

  assert.deepEqual(await media.initUpload(event, { ...file, type: "video/mp4", name: "a.mp4" }), {
    ok: false,
    status: 415,
    error: "unsupported_type",
  });
  assert.deepEqual(await media.initUpload(event, { ...file, size: 26 * 1024 * 1024 }), {
    ok: false,
    status: 413,
    error: "file_too_large",
  });
  assert.deepEqual(await media.initUpload(event, { name: 42 }), { ok: false, status: 400, error: "invalid_request" });

  const closed = await createTestEvent(sql, { uploadsCloseAt: "2026-11-14T02:00:00Z" });
  assert.deepEqual(await media.initUpload(closed, file), { ok: false, status: 403, error: "uploads_closed" });
  const paused = await createTestEvent(sql, { uploadsEnabled: false });
  assert.deepEqual(await media.initUpload(paused, file), { ok: false, status: 403, error: "uploads_closed" });

  const small = await createTestEvent(sql, { maxPhotos: 2 });
  await init(file, small);
  await init(file, small);
  assert.deepEqual(await media.initUpload(small, file), { ok: false, status: 409, error: "quota_exceeded" });
  // Quotas are per event: another event is unaffected.
  assert.equal((await media.initUpload(event, file)).ok, true);

  // Abandoned (expired, never finalized) uploads stop counting toward the quota.
  clock.now = new Date(clock.now.getTime() + UPLOAD_URL_TTL_MS + 1);
  assert.equal((await media.initUpload(small, file)).ok, true);
});

test("concurrent inits never exceed the quota", async (t) => {
  const { sql, media } = await setup(t);
  const small = await createTestEvent(sql, { maxPhotos: 3 });
  const results = await Promise.all(
    Array.from({ length: 8 }, () => media.initUpload(small, { name: "a.jpg", size: 10, type: "image/jpeg" })),
  );
  assert.equal(results.filter((r) => r.ok).length, 3);
});

test("expired uploads cannot be finalized and URLs cannot be reused after verification", async (t) => {
  const { clock, media, event, init, put } = await setup(t);

  const late = await init();
  clock.now = new Date(clock.now.getTime() + UPLOAD_URL_TTL_MS + FINALIZE_GRACE_MS + 1);
  assert.deepEqual(await media.finalizeUpload(event, late.uploadId), { ok: false, status: 410, error: "upload_expired" });
  assert.deepEqual(await media.finalizeUpload(event, late.uploadId), { ok: false, status: 410, error: "upload_expired" });

  const upload = await init();
  await put(upload);
  await media.finalizeUpload(event, upload.uploadId);
  assert.deepEqual(await put(upload), { ok: false, status: 409, error: "object_exists" });
  assert.equal((await media.stats(event.id)).verifiedCount, 1);
});

test("uploads cannot be finalized or read through another event", async (t) => {
  const { sql, media, event, init, put } = await setup(t);
  const upload = await init();
  await put(upload);
  const other = await createTestEvent(sql, { partnerOne: "Nadia" });

  assert.deepEqual(await media.finalizeUpload(other, upload.uploadId), { ok: false, status: 404, error: "upload_not_found" });
  assert.equal(await media.findVerifiedMedia(event.id, upload.uploadId), null, "pending media is not readable");

  await media.finalizeUpload(event, upload.uploadId);
  assert.equal(await media.findVerifiedMedia(other.id, upload.uploadId), null);
  assert.equal((await media.findVerifiedMedia(event.id, upload.uploadId))?.state, "verified");
  assert.equal(await media.findVerifiedMedia(event.id, "../../etc/passwd"), null);
  assert.deepEqual(await media.listVerified(other.id, { limit: 10, offset: 0 }), []);
  assert.equal(await media.neighbors(other.id, upload.uploadId), null);
});

test("gallery order and neighbours: newest first with stable positions", async (t) => {
  const { clock, media, event, init, put } = await setup(t);
  const ids: string[] = [];
  for (let i = 0; i < 3; i++) {
    const upload = await init();
    await put(upload);
    clock.now = new Date(clock.now.getTime() + 1000);
    await media.finalizeUpload(event, upload.uploadId);
    ids.push(upload.uploadId);
  }
  const list = await media.listVerified(event.id, { limit: 10, offset: 0 });
  assert.deepEqual(list.map((m) => m.id), [...ids].reverse());
  assert.deepEqual(await media.neighbors(event.id, ids[1]!), { newerId: ids[2], olderId: ids[0], position: 2, total: 3 });
  assert.deepEqual(await media.listVerified(event.id, { limit: 1, offset: 1 }).then((l) => l.map((m) => m.id)), [ids[1]]);
});
