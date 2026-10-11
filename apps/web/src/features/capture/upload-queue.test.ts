import assert from "node:assert/strict";
import { test } from "node:test";
import { UPLOAD_LIMITS } from "../../domain/upload-policy.ts";
import { initialQueue, planAdd, queueReducer, summarize, type QueueAction, type QueueState } from "./upload-queue.ts";

function photo(name: string, size = 1000, type = "image/jpeg"): File {
  return new File([new Uint8Array(size)], name, { type, lastModified: 1 });
}

function addFiles(state: QueueState, files: File[]): QueueState {
  const plan = planAdd(state.items, files);
  return queueReducer(state, {
    type: "add",
    skipped: plan.skipped,
    items: plan.accepted.map(({ file, type }, index) => ({
      id: `${file.name}-${index}`,
      file,
      previewUrl: "blob:test",
      type,
      status: "selected",
      progress: 0,
      uploadId: null,
      error: null,
    })),
  });
}

function run(state: QueueState, ...actions: QueueAction[]): QueueState {
  return actions.reduce(queueReducer, state);
}

test("preflight skips non-photos, oversized, duplicate and over-limit files", () => {
  const files = [
    photo("a.jpg"),
    photo("clip.mp4", 1000, "video/mp4"),
    photo("huge.jpg", UPLOAD_LIMITS.maxFileBytes + 1),
    photo("a.jpg"),
    ...Array.from({ length: UPLOAD_LIMITS.maxFilesPerBatch }, (_, i) => photo(`p${i}.jpg`)),
  ];
  const state = addFiles(initialQueue, files);

  assert.equal(state.items.length, UPLOAD_LIMITS.maxFilesPerBatch);
  assert.deepEqual(
    state.skipped.map((s) => s.reason),
    ["unsupported_type", "file_too_large", "duplicate", "batch_limit"],
  );
  assert.equal(summarize(state.items).phase, "selecting");
});

test("an item is only done after verification; progress alone is not success", () => {
  let state = addFiles(initialQueue, [photo("a.jpg")]);
  state = run(state, { type: "send" }, { type: "start", id: "a.jpg-0" }, { type: "progress", id: "a.jpg-0", progress: 1 });
  assert.equal(state.items[0]?.status, "uploading");
  assert.equal(summarize(state.items).phase, "uploading");

  state = run(state, { type: "uploaded", id: "a.jpg-0", uploadId: "u1" });
  assert.equal(state.items[0]?.status, "verifying");
  assert.equal(summarize(state.items).done, 0);

  state = run(state, { type: "done", id: "a.jpg-0" });
  assert.equal(summarize(state.items).phase, "completed");
});

test("partial failure keeps saved photos and retries only retryable failures", () => {
  let state = addFiles(initialQueue, [photo("a.jpg"), photo("b.jpg"), photo("c.jpg")]);
  state = run(
    state,
    { type: "send" },
    { type: "start", id: "a.jpg-0" },
    { type: "uploaded", id: "a.jpg-0", uploadId: "ua" },
    { type: "done", id: "a.jpg-0" },
    { type: "start", id: "b.jpg-1" },
    { type: "fail", id: "b.jpg-1", error: { code: "network", retryable: true }, uploadId: null },
    { type: "start", id: "c.jpg-2" },
    { type: "fail", id: "c.jpg-2", error: { code: "signature_mismatch", retryable: false }, uploadId: null },
  );

  const summary = summarize(state.items);
  assert.equal(summary.phase, "partial");
  assert.deepEqual([summary.done, summary.failed, summary.retryable], [1, 2, 1]);

  state = run(state, { type: "retry" });
  assert.deepEqual(
    state.items.map((i) => i.status),
    ["done", "queued", "failed"],
  );
});

test("all-failed batch reports failed, and a retry keeps the verified upload id", () => {
  let state = addFiles(initialQueue, [photo("a.jpg")]);
  state = run(
    state,
    { type: "send" },
    { type: "start", id: "a.jpg-0" },
    { type: "uploaded", id: "a.jpg-0", uploadId: "u1" },
    { type: "fail", id: "a.jpg-0", error: { code: "network", retryable: true }, uploadId: "u1" },
  );
  assert.equal(summarize(state.items).phase, "failed");
  state = run(state, { type: "retry", id: "a.jpg-0" });
  assert.equal(state.items[0]?.status, "queued");
  assert.equal(state.items[0]?.uploadId, "u1");
});

test("adding new photos clears saved ones but keeps unsent failures", () => {
  let state = addFiles(initialQueue, [photo("a.jpg"), photo("b.jpg")]);
  state = run(
    state,
    { type: "send" },
    { type: "start", id: "a.jpg-0" },
    { type: "uploaded", id: "a.jpg-0", uploadId: "ua" },
    { type: "done", id: "a.jpg-0" },
    { type: "start", id: "b.jpg-1" },
    { type: "fail", id: "b.jpg-1", error: { code: "stalled", retryable: true }, uploadId: null },
  );
  state = addFiles(state, [photo("c.jpg")]);
  assert.deepEqual(
    state.items.map((i) => [i.file.name, i.status]),
    [
      ["b.jpg", "failed"],
      ["c.jpg", "selected"],
    ],
  );
});

test("active uploads cannot be removed and new picks are ignored while sending", () => {
  let state = addFiles(initialQueue, [photo("a.jpg")]);
  state = run(state, { type: "send" }, { type: "start", id: "a.jpg-0" }, { type: "remove", id: "a.jpg-0" });
  assert.equal(state.items.length, 1);
  assert.equal(addFiles(state, [photo("b.jpg")]), state);
});
