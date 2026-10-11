import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";
import { createSql, type Sql } from "./db/client.ts";
import { runMigrations } from "./db/migrations.ts";
import { createEventRepository, type EventRecord } from "./events.ts";
import { createHostRepository } from "./hosts.ts";
import { LOCAL_UPLOAD_PATH, type LocalObjectStorage } from "./storage/local-storage.ts";
import type { UploadTarget } from "./storage/types.ts";

export const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://rukisa:rukisa_local_dev@127.0.0.1:5433/rukisa_test";

export async function tempDir(t: TestContext): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "rukisa-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

/** A migrated, empty schema of its own in the test database; dropped after the test. */
export async function testDatabase(t: TestContext): Promise<Sql> {
  const admin = createSql(TEST_DATABASE_URL, { max: 1 });
  try {
    await admin`select 1`;
  } catch (error) {
    await admin.end();
    throw new Error(
      `PostgreSQL test database is not reachable. Start it with \`pnpm db:up\`. (${(error as Error).message})`,
    );
  }
  const schema = `t_${randomBytes(6).toString("hex")}`;
  await admin.unsafe(`create schema ${schema}`);
  const sql = createSql(TEST_DATABASE_URL, { max: 4, connection: { search_path: schema } });
  t.after(async () => {
    await sql.end();
    await admin.unsafe(`drop schema ${schema} cascade`);
    await admin.end();
  });
  await runMigrations(sql);
  return sql;
}

/** A new pool on the same schema as `sql`: proves data was committed, not just cached in a connection. */
export function reopenTestDatabase(t: TestContext, sql: Sql): Sql {
  const schema = (sql.options.connection as { search_path: string }).search_path;
  const reopened = createSql(TEST_DATABASE_URL, { max: 1, connection: { search_path: schema } });
  t.after(() => reopened.end());
  return reopened;
}

/** Inserts an event owned by the demo host, then applies column overrides directly. */
export async function createTestEvent(
  sql: Sql,
  overrides: Partial<{ maxPhotos: number; uploadsEnabled: boolean; uploadsCloseAt: string; partnerOne: string }> = {},
): Promise<EventRecord> {
  const hostId = await createHostRepository(sql).ensureDemoHost();
  const events = createEventRepository(sql);
  const event = await events.create(hostId, {
    partnerOne: overrides.partnerOne ?? "Laras",
    partnerTwo: "Bima",
    eventDate: "2026-11-14",
    timeZone: "Asia/Jakarta",
    venue: null,
  });
  await sql`
    update events set
      max_photos = ${overrides.maxPhotos ?? event.maxPhotos},
      uploads_enabled = ${overrides.uploadsEnabled ?? true},
      uploads_close_at = ${overrides.uploadsCloseAt ?? null}
    where id = ${event.id}`;
  return (await events.findForHost(hostId, event.id))!;
}

/** Simulates the browser PUT against the local demo storage endpoint. */
export function putToTarget(
  storage: LocalObjectStorage,
  target: UploadTarget,
  bytes: Uint8Array,
  options: { now?: Date; contentType?: string; urlOverride?: string } = {},
) {
  const url = new URL(options.urlOverride ?? target.url, "http://localhost");
  return storage.receiveUpload({
    key: decodeURIComponent(url.pathname.slice(LOCAL_UPLOAD_PATH.length + 1)),
    params: url.searchParams,
    contentType: options.contentType ?? target.headers["Content-Type"] ?? null,
    contentLength: null,
    body: new Blob([bytes as BlobPart]).stream(),
    now: options.now ?? new Date(),
  });
}
