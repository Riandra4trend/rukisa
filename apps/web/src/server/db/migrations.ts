import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Sql } from "./client.ts";

/**
 * Minimal versioned migrations: `db/migrations/NNNN_name.sql`, applied in order,
 * each in its own transaction, recorded with a checksum so edited history is caught.
 */

export const MIGRATIONS_DIR = path.resolve(import.meta.dirname, "../../../db/migrations");

const FILE_PATTERN = /^(\d{4})_[a-z0-9_]+\.sql$/;
// Arbitrary constant: serializes concurrent migration runs.
const LOCK_ID = 7_204_118;

export type MigrationResult = { applied: string[]; skipped: string[] };

export async function runMigrations(sql: Sql, dir: string = MIGRATIONS_DIR): Promise<MigrationResult> {
  const files = (await readdir(dir)).filter((name) => FILE_PATTERN.test(name)).sort();
  const result: MigrationResult = { applied: [], skipped: [] };

  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${LOCK_ID})`;
    await tx`
      create table if not exists schema_migrations (
        version text primary key,
        checksum text not null,
        applied_at timestamptz not null default now()
      )`;
    const applied = new Map(
      (await tx<{ version: string; checksum: string }[]>`select version, checksum from schema_migrations`).map(
        (row) => [row.version, row.checksum],
      ),
    );

    for (const file of files) {
      const content = await readFile(path.join(dir, file), "utf8");
      const checksum = createHash("sha256").update(content).digest("hex");
      const previous = applied.get(file);
      if (previous) {
        if (previous !== checksum) throw new Error(`Migration ${file} was modified after being applied.`);
        result.skipped.push(file);
        continue;
      }
      await tx.unsafe(content);
      await tx`insert into schema_migrations (version, checksum) values (${file}, ${checksum})`;
      result.applied.push(file);
    }
  });

  return result;
}
