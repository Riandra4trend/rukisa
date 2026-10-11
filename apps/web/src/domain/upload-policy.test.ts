import assert from "node:assert/strict";
import { test } from "node:test";
import { UPLOAD_LIMITS, checkCandidate, declaredMediaType, uploadWindowState } from "./upload-policy.ts";

test("declared type uses the browser MIME, falling back to the extension", () => {
  assert.equal(declaredMediaType("IMG_1.JPG", "image/jpeg"), "image/jpeg");
  assert.equal(declaredMediaType("IMG_2.HEIC", ""), "image/heic");
  assert.equal(declaredMediaType("IMG_3.heic", "application/octet-stream"), "image/heic");
  assert.equal(declaredMediaType("clip.mp4", "video/mp4"), null);
  assert.equal(declaredMediaType("anim.gif", "image/gif"), null);
  assert.equal(declaredMediaType("notes.txt", ""), null);
});

test("candidate check rejects empty, oversized and unsupported files", () => {
  assert.deepEqual(checkCandidate({ name: "a.jpg", size: 1024, type: "image/jpeg" }), { ok: true, type: "image/jpeg" });
  assert.deepEqual(checkCandidate({ name: "a.jpg", size: 0, type: "image/jpeg" }), { ok: false, problem: "empty_file" });
  assert.deepEqual(checkCandidate({ name: "a.jpg", size: UPLOAD_LIMITS.maxFileBytes + 1, type: "image/jpeg" }), {
    ok: false,
    problem: "file_too_large",
  });
  assert.deepEqual(checkCandidate({ name: "a.mov", size: 10, type: "video/quicktime" }), {
    ok: false,
    problem: "unsupported_type",
  });
});

test("upload window honours the pause switch and open/close times", () => {
  const window = { uploadsEnabled: true, uploadsOpenAt: "2026-11-14T01:00:00Z", uploadsCloseAt: "2026-11-21T01:00:00Z" };
  assert.equal(uploadWindowState(window, new Date("2026-11-14T00:59:59Z")), "not_open");
  assert.equal(uploadWindowState(window, new Date("2026-11-14T01:00:00Z")), "open");
  assert.equal(uploadWindowState(window, new Date("2026-11-21T01:00:00Z")), "closed");
  assert.equal(uploadWindowState({ uploadsEnabled: true, uploadsOpenAt: null, uploadsCloseAt: null }, new Date()), "open");
  assert.equal(uploadWindowState({ ...window, uploadsEnabled: false }, new Date("2026-11-15T00:00:00Z")), "paused");
});
