import assert from "node:assert/strict";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { JPEG_BYTES, putToTarget, tempDir } from "../test-helpers.ts";
import { createLocalStorage } from "./local-storage.ts";

const KEY = "events/evt-test/originals/0b7f6c8e-3c1a-4e7a-9a51-2f5c3d8e9a10";
const now = new Date("2026-11-14T03:00:00Z");
const later = new Date(now.getTime() + 60_000);

async function setup(t: Parameters<typeof tempDir>[0]) {
  const root = await tempDir(t);
  const storage = createLocalStorage({ rootDir: root, secret: "x".repeat(32) });
  const target = storage.createUploadTarget({ key: KEY, contentType: "image/jpeg", size: JPEG_BYTES.length, expiresAt: later });
  return { root, storage, target };
}

test("signed PUT stores the exact bytes it received", async (t) => {
  const { root, storage, target } = await setup(t);
  assert.deepEqual(await putToTarget(storage, target, JPEG_BYTES, { now }), { ok: true });
  const stored = await readFile(path.join(root, "objects", ...KEY.split("/")));
  assert.deepEqual(new Uint8Array(stored), JPEG_BYTES);
  assert.equal((await storage.inspect(KEY))?.size, JPEG_BYTES.length);
});

test("tampered or expired upload URLs are refused", async (t) => {
  const { storage, target } = await setup(t);
  const tampered = target.url.replace(`size=${JPEG_BYTES.length}`, "size=999");
  assert.deepEqual(await putToTarget(storage, target, JPEG_BYTES, { now, urlOverride: tampered }), {
    ok: false,
    status: 403,
    error: "invalid_request",
  });
  const afterExpiry = new Date(later.getTime() + 1000);
  assert.deepEqual(await putToTarget(storage, target, JPEG_BYTES, { now: afterExpiry }), {
    ok: false,
    status: 403,
    error: "upload_expired",
  });
  assert.equal(await storage.inspect(KEY), null);
});

test("a replayed URL cannot overwrite a stored object", async (t) => {
  const { storage, target } = await setup(t);
  await putToTarget(storage, target, JPEG_BYTES, { now });
  const other = JPEG_BYTES.map((byte, index) => (index > 3 ? 0 : byte));
  assert.deepEqual(await putToTarget(storage, target, other, { now }), { ok: false, status: 409, error: "object_exists" });
  assert.deepEqual((await storage.inspect(KEY))?.head, JPEG_BYTES);
});

test("bodies larger or smaller than the signed size are discarded", async (t) => {
  const { root, storage, target } = await setup(t);
  const bigger = new Uint8Array(JPEG_BYTES.length + 1);
  assert.equal((await putToTarget(storage, target, bigger, { now })).ok, false);
  assert.equal((await putToTarget(storage, target, JPEG_BYTES.subarray(0, 4), { now })).ok, false);
  assert.equal(await storage.inspect(KEY), null);
  const files = await readdir(path.join(root, "objects", "events", "evt-test", "originals"));
  assert.deepEqual(files, [], "no partial files are left behind");
});

test("server-side writes only reach derivative keys; uploads only reach original keys", async (t) => {
  const { storage, target } = await setup(t);
  await putToTarget(storage, target, JPEG_BYTES, { now });
  const derivative = "events/evt-test/derivatives/0b7f6c8e-3c1a-4e7a-9a51-2f5c3d8e9a10/thumb.webp";

  await assert.rejects(storage.put(KEY, new Uint8Array([1, 2, 3]), "image/webp"), /derivative/);
  assert.deepEqual((await storage.inspect(KEY))?.head, JPEG_BYTES, "original untouched");

  await storage.put(derivative, new Uint8Array([1, 2, 3]), "image/webp");
  await storage.put(derivative, new Uint8Array([4, 5]), "image/webp"); // regeneration replaces
  assert.deepEqual(new Uint8Array((await storage.readAll(derivative))!), new Uint8Array([4, 5]));
  assert.throws(() =>
    storage.createUploadTarget({ key: derivative, contentType: "image/webp", size: 2, expiresAt: later }),
  );
  assert.equal(await storage.readAll(KEY.replace("0b7f", "9b7f")), null);
});

test("listing returns valid keys only; leftover temp files are listed and removable, nothing else", async (t) => {
  const { root, storage, target } = await setup(t);
  await putToTarget(storage, target, JPEG_BYTES, { now });
  const dir = path.join(root, "objects", "events", "evt-test", "originals");
  await writeFile(path.join(dir, "0b7f6c8e-3c1a-4e7a-9a51-2f5c3d8e9a11.part"), "partial");
  await writeFile(path.join(dir, "notes.txt"), "not ours");

  assert.deepEqual(await storage.list("events/"), [KEY]);
  const temp = await storage.listTemporary();
  assert.deepEqual(temp.map((f) => f.path), ["events/evt-test/originals/0b7f6c8e-3c1a-4e7a-9a51-2f5c3d8e9a11.part"]);
  await storage.removeTemporary(temp[0]!.path);
  assert.deepEqual(await storage.listTemporary(), []);
  await assert.rejects(storage.removeTemporary("events/evt-test/originals/notes.txt"));
  await assert.rejects(storage.removeTemporary("../../outside.tmp"));
  assert.ok(await storage.stat(KEY), "the original is untouched");
});

test("export archives: moved in from a file under exports/ only, readable by byte range", async (t) => {
  const { root, storage, target } = await setup(t);
  await putToTarget(storage, target, JPEG_BYTES, { now });
  const exportKey = "exports/evt-test/1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d.zip";
  const source = path.join(root, "archive.zip.part");
  await writeFile(source, "0123456789");

  await assert.rejects(storage.putFile(KEY, source, "application/zip"), /Only export keys/, "never overwrites an original");
  await assert.rejects(storage.put(exportKey, new Uint8Array([1]), "application/zip"));
  await storage.putFile(exportKey, source, "application/zip");
  await assert.rejects(readFile(source), "moved, not copied");
  assert.deepEqual(await storage.list("exports/"), [exportKey]);
  assert.deepEqual(await storage.list("events/"), [KEY], "exports never mix with photos");

  const range = await storage.openRead(exportKey, { start: 2, end: 5 });
  assert.equal(range?.size, 10);
  assert.equal(await new Response(range!.body).text(), "2345");
  await assert.rejects(storage.openRead(exportKey, { start: 5, end: 10 }), RangeError);
  await storage.delete(exportKey);
  assert.equal(await storage.stat(exportKey), null);
  assert.ok(await storage.stat(KEY));
});

test("wrong content type and invalid keys are refused", async (t) => {
  const { storage, target } = await setup(t);
  assert.equal((await putToTarget(storage, target, JPEG_BYTES, { now, contentType: "text/html" })).ok, false);
  const traversal = target.url.replace("events/evt-test", "events/../../etc");
  assert.deepEqual(await putToTarget(storage, target, JPEG_BYTES, { now, urlOverride: traversal }), {
    ok: false,
    status: 400,
    error: "invalid_request",
  });
});
