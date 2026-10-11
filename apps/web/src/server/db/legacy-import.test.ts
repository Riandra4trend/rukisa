import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { JPEG_BYTES, tempDir, testDatabase } from "../test-helpers.ts";
import { importLegacyMedia } from "./legacy-import.ts";

const VERIFIED_ID = "0b7f6c8e-3c1a-4e7a-9a51-2f5c3d8e9a10";
const MISSING_ID = "1c8f6c8e-3c1a-4e7a-9a51-2f5c3d8e9a11";
const PENDING_ID = "2d9f6c8e-3c1a-4e7a-9a51-2f5c3d8e9a12";

function legacyRecord(id: string, state: "verified" | "pending") {
  return {
    id,
    eventId: "demo",
    storageKey: `events/demo/originals/${id}`,
    originalName: `IMG_${id.slice(0, 4)}.JPG`,
    declaredType: "image/jpeg",
    declaredBytes: JPEG_BYTES.length,
    state,
    verifiedType: state === "verified" ? "image/jpeg" : null,
    bytes: state === "verified" ? JPEG_BYTES.length : null,
    sha256: state === "verified" ? "abc" : null,
    rejectReason: null,
    createdAt: "2026-10-10T14:00:00.000Z",
    uploadExpiresAt: "2026-10-10T14:15:00.000Z",
    verifiedAt: state === "verified" ? "2026-10-10T14:01:00.000Z" : null,
  };
}

test("legacy media.json import is idempotent, keeps storage keys and reports missing files", async (t) => {
  const sql = await testDatabase(t);
  const dataDir = await tempDir(t);
  const objects = path.join(dataDir, "objects", "events", "demo", "originals");
  await mkdir(objects, { recursive: true });
  await writeFile(path.join(objects, VERIFIED_ID), JPEG_BYTES);
  await writeFile(
    path.join(dataDir, "media.json"),
    JSON.stringify({
      version: 1,
      media: [legacyRecord(VERIFIED_ID, "verified"), legacyRecord(MISSING_ID, "verified"), legacyRecord(PENDING_ID, "pending"), { junk: true }],
    }),
  );
  const options = { dataDir, captureCode: "demo-laras-bima" };

  const dry = await importLegacyMedia(sql, { ...options, dryRun: true });
  assert.equal(dry.inserted, 3);
  assert.equal((await sql`select count(*)::int as n from media`)[0]?.n, 0, "dry run writes nothing");

  const first = await importLegacyMedia(sql, options);
  assert.deepEqual(
    { found: first.found, inserted: first.inserted, invalid: first.invalid, missing: first.missingFiles },
    { found: 4, inserted: 3, invalid: 1, missing: [MISSING_ID] },
  );
  const jobs = await sql<{ subject_id: string }[]>`select subject_id from jobs order by subject_id`;
  assert.deepEqual(jobs.map((j) => j.subject_id), [VERIFIED_ID, MISSING_ID].sort(), "imported verified photos get preview jobs");

  const second = await importLegacyMedia(sql, options);
  assert.equal(second.inserted, 0);
  assert.equal(second.alreadyPresent, 3);
  assert.equal(second.eventId, first.eventId);

  const [event] = await sql<{ partner_one: string; capture_code: string }[]>`select * from events`;
  assert.equal(event?.capture_code, "demo-laras-bima");
  assert.equal(event?.partner_one, "Laras");
  const [row] = await sql<{ storage_key: string; event_id: string }[]>`select * from media where id = ${VERIFIED_ID}`;
  assert.equal(row?.storage_key, `events/demo/originals/${VERIFIED_ID}`, "files are not moved");
  assert.equal(row?.event_id, first.eventId);
});

test("no media.json means nothing to import", async (t) => {
  const sql = await testDatabase(t);
  const report = await importLegacyMedia(sql, { dataDir: await tempDir(t), captureCode: "demo-laras-bima" });
  assert.equal(report.found, 0);
  assert.equal((await sql`select count(*)::int as n from events`)[0]?.n, 0);
});
