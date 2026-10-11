import assert from "node:assert/strict";
import { test } from "node:test";
import { generateCaptureCode } from "./capture-code.ts";
import { parseEventDetails, parseUploadSettings } from "./event-input.ts";
import { utcToZoned, zonedToUtc } from "./time-zones.ts";

test("event details are trimmed, validated and venue is optional", () => {
  assert.deepEqual(
    parseEventDetails({ partnerOne: "  Laras  ", partnerTwo: "Bima", eventDate: "2026-11-14", timeZone: "Asia/Jakarta", venue: " " }),
    { ok: true, value: { partnerOne: "Laras", partnerTwo: "Bima", eventDate: "2026-11-14", timeZone: "Asia/Jakarta", venue: null } },
  );
  const bad = parseEventDetails({ partnerOne: "", partnerTwo: "x".repeat(61), eventDate: "2026-02-31", timeZone: "Europe/Paris" });
  assert.equal(bad.ok, false);
  assert.deepEqual(Object.keys(bad.ok ? {} : bad.errors).sort(), ["eventDate", "partnerOne", "partnerTwo", "timeZone"]);
});

test("upload window is read in the event's zone and must be ordered", () => {
  const ok = parseUploadSettings(
    { uploadsEnabled: "on", uploadsOpenAt: "2026-11-14T08:00", uploadsCloseAt: "" },
    "Asia/Makassar",
  );
  assert.deepEqual(ok, {
    ok: true,
    value: { uploadsEnabled: true, uploadsOpenAt: "2026-11-14T00:00:00.000Z", uploadsCloseAt: null },
  });
  const off = parseUploadSettings({}, "Asia/Jakarta");
  assert.deepEqual(off, { ok: true, value: { uploadsEnabled: false, uploadsOpenAt: null, uploadsCloseAt: null } });

  const reversed = parseUploadSettings({ uploadsOpenAt: "2026-11-15T08:00", uploadsCloseAt: "2026-11-14T08:00" }, "Asia/Jakarta");
  assert.deepEqual(reversed, { ok: false, errors: { uploadsCloseAt: "Waktu tutup harus setelah waktu buka." } });
  assert.equal(parseUploadSettings({ uploadsOpenAt: "besok" }, "Asia/Jakarta").ok, false);
});

test("WIB/WITA/WIT conversions round-trip and reject impossible dates", () => {
  assert.equal(zonedToUtc("2026-11-14T08:00", "Asia/Jakarta")?.toISOString(), "2026-11-14T01:00:00.000Z");
  assert.equal(zonedToUtc("2026-11-14T08:00", "Asia/Jayapura")?.toISOString(), "2026-11-13T23:00:00.000Z");
  assert.equal(utcToZoned(new Date("2026-11-13T23:00:00Z"), "Asia/Jayapura"), "2026-11-14T08:00");
  assert.equal(zonedToUtc("2026-02-30T10:00", "Asia/Jakarta"), null);
});

test("capture codes combine readable names with 40 random bits", () => {
  const random = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 31]);
  assert.equal(generateCaptureCode("Ayu Lestari", "Dimas", random), "ayu-lestari-dimas-abcdefg9");
  assert.equal(generateCaptureCode("Éléonore", "Ömer", random), "eleonore-omer-abcdefg9");
  assert.equal(generateCaptureCode("李", "王", random), "acara-abcdefg9");
  assert.match(generateCaptureCode("x".repeat(60), "y".repeat(60), random), /^[a-z0-9-]{6,64}$/);
});
