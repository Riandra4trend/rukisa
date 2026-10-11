import assert from "node:assert/strict";
import { cp, appendFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { tempDir, testDatabase } from "../test-helpers.ts";
import { MIGRATIONS_DIR, runMigrations } from "./migrations.ts";

test("migrations are recorded once and re-running is a no-op", async (t) => {
  const sql = await testDatabase(t); // already migrated once
  const again = await runMigrations(sql);
  assert.deepEqual(again.applied, []);
  assert.ok(again.skipped.includes("0001_initial.sql"));
  const relations = await sql<{ table_name: string; table_type: string }[]>`
    select table_name, table_type from information_schema.tables where table_schema = current_schema() order by 1`;
  assert.deepEqual(
    relations.filter((r) => r.table_type === "BASE TABLE").map((r) => r.table_name),
    ["events", "export_items", "exports", "hosts", "jobs", "media", "media_derivatives", "schema_migrations"],
  );
  assert.deepEqual(relations.filter((r) => r.table_type === "VIEW").map((r) => r.table_name), ["guest_visible_media"]);
});

test("an edited, already-applied migration is refused", async (t) => {
  const sql = await testDatabase(t);
  const dir = await tempDir(t);
  await cp(MIGRATIONS_DIR, dir, { recursive: true });
  await appendFile(path.join(dir, "0001_initial.sql"), "\n-- edited\n");
  await assert.rejects(runMigrations(sql, dir), /was modified/);
});
