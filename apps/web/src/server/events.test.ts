import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createEventRepository } from "./events.ts";
import { createHostRepository } from "./hosts.ts";
import { testDatabase } from "./test-helpers.ts";

const details = {
  partnerOne: "Ayu Lestari",
  partnerTwo: "Dimas",
  eventDate: "2026-12-05",
  timeZone: "Asia/Makassar" as const,
  venue: "Rumah Joglo, Ubud",
};

test("events are created with an unguessable capture code and listed for their host", async (t) => {
  const sql = await testDatabase(t);
  const hostId = await createHostRepository(sql).ensureDemoHost();
  const events = createEventRepository(sql);

  const event = await events.create(hostId, details);
  assert.match(event.captureCode, /^ayu-lestari-dimas-[a-z2-9]{8}$/);
  assert.equal(event.eventDate, "2026-12-05");
  assert.equal(event.timeZone, "Asia/Makassar");
  assert.equal(event.uploadsEnabled, true);
  assert.equal(event.maxPhotos, 500);

  assert.equal((await events.findByCaptureCode(event.captureCode))?.id, event.id);
  const [listed] = await events.listForHost(hostId);
  assert.equal(listed?.id, event.id);
  assert.equal(listed?.photoCount, 0);
  assert.equal(listed?.lastPhotoAt, null);
});

test("events persist across connections (new pool sees committed data)", async (t) => {
  const sql = await testDatabase(t);
  const hostId = await createHostRepository(sql).ensureDemoHost();
  const event = await createEventRepository(sql).create(hostId, details);
  await sql.end();

  const reopened = await testDatabaseReopen(t, sql);
  const found = await createEventRepository(reopened).findForHost(hostId, event.id);
  assert.equal(found?.partnerNames[0], "Ayu Lestari");
});

/** Re-opens a pool against the same schema as `sql` (same options). */
async function testDatabaseReopen(t: Parameters<typeof testDatabase>[0], sql: Awaited<ReturnType<typeof testDatabase>>) {
  const { createSql } = await import("./db/client.ts");
  const url = process.env.TEST_DATABASE_URL ?? "postgres://rukisa:rukisa_local_dev@127.0.0.1:5433/rukisa_test";
  const schema = (sql.options.connection as { search_path: string }).search_path;
  const reopened = createSql(url, { max: 1, connection: { search_path: schema } });
  t.after(() => reopened.end());
  return reopened;
}

test("another host can neither read nor change an event", async (t) => {
  const sql = await testDatabase(t);
  const hostId = await createHostRepository(sql).ensureDemoHost();
  const events = createEventRepository(sql);
  const event = await events.create(hostId, details);
  const stranger = randomUUID();

  assert.equal(await events.findForHost(stranger, event.id), null);
  assert.deepEqual(await events.listForHost(stranger), []);
  assert.equal(await events.updateDetails(stranger, event.id, { ...details, partnerOne: "X" }), null);
  assert.equal(await events.updateUploadSettings(stranger, event.id, { uploadsEnabled: false, uploadsOpenAt: null, uploadsCloseAt: null }), null);
  assert.equal(await events.rotateCaptureCode(stranger, event.id), null);
  assert.equal(await events.findForHost(hostId, "not-a-uuid"), null);

  const unchanged = await events.findForHost(hostId, event.id);
  assert.equal(unchanged?.partnerNames[0], "Ayu Lestari");
  assert.equal(unchanged?.captureCode, event.captureCode);
  assert.equal(unchanged?.uploadsEnabled, true);
});

test("settings updates and link rotation", async (t) => {
  const sql = await testDatabase(t);
  const hostId = await createHostRepository(sql).ensureDemoHost();
  const events = createEventRepository(sql);
  const event = await events.create(hostId, details);

  const updated = await events.updateDetails(hostId, event.id, { ...details, venue: null, timeZone: "Asia/Jakarta" });
  assert.equal(updated?.venue, null);
  assert.equal(updated?.timeZone, "Asia/Jakarta");

  const paused = await events.updateUploadSettings(hostId, event.id, {
    uploadsEnabled: false,
    uploadsOpenAt: "2026-12-05T01:00:00.000Z",
    uploadsCloseAt: "2026-12-12T01:00:00.000Z",
  });
  assert.equal(paused?.uploadsEnabled, false);
  assert.equal(paused?.uploadsCloseAt, "2026-12-12T01:00:00.000Z");

  const rotated = await events.rotateCaptureCode(hostId, event.id);
  assert.notEqual(rotated?.captureCode, event.captureCode);
  assert.equal(await events.findByCaptureCode(event.captureCode), null, "old link stops working");
  assert.equal((await events.findByCaptureCode(rotated!.captureCode))?.id, event.id);
});

test("the database rejects inconsistent upload windows", async (t) => {
  const sql = await testDatabase(t);
  const hostId = await createHostRepository(sql).ensureDemoHost();
  const events = createEventRepository(sql);
  const event = await events.create(hostId, details);
  await assert.rejects(
    events.updateUploadSettings(hostId, event.id, {
      uploadsEnabled: true,
      uploadsOpenAt: "2026-12-12T01:00:00.000Z",
      uploadsCloseAt: "2026-12-05T01:00:00.000Z",
    }),
  );
});

test("capture-code collisions are retried", async (t) => {
  const sql = await testDatabase(t);
  const hostId = await createHostRepository(sql).ensureDemoHost();
  const fixed = (bytes: Uint8Array) => bytes.fill(7);
  let calls = 0;
  const sometimesFixed = (bytes: Uint8Array) => (++calls <= 2 ? fixed(bytes) : bytes.fill(calls));

  await createEventRepository(sql, fixed).create(hostId, details);
  const second = await createEventRepository(sql, sometimesFixed).create(hostId, details);
  assert.match(second.captureCode, /^ayu-lestari-dimas-/);
  assert.equal(calls, 3);
});
