import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { CAPTURE_CODE_PATTERN } from "../../domain/capture-code.ts";
import type { Sql } from "./client.ts";
import { DERIVATIVES_JOB, toRow, type MediaRecord } from "./media-repository.ts";

/**
 * One-off import of Milestone 1 demo records (`<dataDir>/media.json`) into PostgreSQL.
 * Idempotent (ON CONFLICT DO NOTHING), never moves/deletes files or the JSON file.
 * All legacy records belonged to the single config-defined demo event, recreated here
 * with its original values (Laras & Bima, 14 Nov 2026, WIB) and capture code.
 */

export type LegacyImportReport = {
  found: number;
  inserted: number;
  alreadyPresent: number;
  invalid: number;
  /** Verified records whose original is missing or has a different size on disk. */
  missingFiles: string[];
  sizeMismatches: string[];
  eventId: string | null;
  captureCode: string;
  dryRun: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STATES = new Set(["pending", "verified", "rejected"]);

function isLegacyRecord(value: unknown): value is MediaRecord {
  const r = value as Partial<MediaRecord> | null;
  return (
    typeof r === "object" &&
    r !== null &&
    typeof r.id === "string" &&
    UUID.test(r.id) &&
    typeof r.storageKey === "string" &&
    typeof r.originalName === "string" &&
    typeof r.declaredType === "string" &&
    typeof r.declaredBytes === "number" &&
    r.declaredBytes > 0 &&
    typeof r.state === "string" &&
    STATES.has(r.state) &&
    typeof r.createdAt === "string" &&
    typeof r.uploadExpiresAt === "string" &&
    (r.state !== "verified" || (typeof r.verifiedAt === "string" && typeof r.bytes === "number" && !!r.verifiedType))
  );
}

export async function importLegacyMedia(
  sql: Sql,
  options: { dataDir: string; captureCode: string; dryRun?: boolean },
): Promise<LegacyImportReport> {
  const report: LegacyImportReport = {
    found: 0,
    inserted: 0,
    alreadyPresent: 0,
    invalid: 0,
    missingFiles: [],
    sizeMismatches: [],
    eventId: null,
    captureCode: options.captureCode,
    dryRun: Boolean(options.dryRun),
  };
  if (!CAPTURE_CODE_PATTERN.test(options.captureCode)) throw new Error("Invalid capture code for the legacy event.");

  let raw: string;
  try {
    raw = await readFile(path.join(options.dataDir, "media.json"), "utf8");
  } catch (error) {
    if ((error as { code?: unknown }).code === "ENOENT") return report;
    throw error;
  }
  const parsed = (JSON.parse(raw) as { media?: unknown }).media;
  const entries: unknown[] = Array.isArray(parsed) ? parsed : [];
  report.found = entries.length;
  const records = entries.filter(isLegacyRecord);
  report.invalid = entries.length - records.length;

  for (const record of records.filter((r) => r.state === "verified")) {
    try {
      const { size } = await stat(path.join(options.dataDir, "objects", ...record.storageKey.split("/")));
      if (size !== record.bytes) report.sizeMismatches.push(record.id);
    } catch {
      report.missingFiles.push(record.id);
    }
  }

  const existing = new Set(
    records.length
      ? (await sql<{ id: string }[]>`select id from media where id in ${sql(records.map((r) => r.id))}`).map((r) => r.id)
      : [],
  );
  report.alreadyPresent = existing.size;
  if (options.dryRun) {
    report.inserted = records.length - existing.size;
    const [event] = await sql<{ id: string }[]>`select id from events where capture_code = ${options.captureCode}`;
    report.eventId = event?.id ?? null;
    return report;
  }

  await sql.begin(async (tx) => {
    await tx`insert into hosts (kind) values ('demo_shared_key') on conflict (kind) where kind = 'demo_shared_key' do nothing`;
    const [host] = await tx<{ id: string }[]>`select id from hosts where kind = 'demo_shared_key'`;
    let [event] = await tx<{ id: string }[]>`select id from events where capture_code = ${options.captureCode}`;
    if (!event) {
      [event] = await tx<{ id: string }[]>`
        insert into events (host_id, capture_code, partner_one, partner_two, event_date, time_zone)
        values (${host!.id}, ${options.captureCode}, 'Laras', 'Bima', '2026-11-14', 'Asia/Jakarta')
        returning id`;
    }
    report.eventId = event!.id;

    for (const record of records) {
      if (existing.has(record.id)) continue;
      const verified = record.state === "verified";
      const inserted = await tx`
        insert into media ${tx(
          toRow({
            ...record,
            eventId: event!.id,
            derivativesStatus: verified ? "pending" : null,
            favoritedAt: null,
            hiddenAt: null,
            deletionRequestedAt: null,
            deletedAt: null,
          }),
        )}
        on conflict (id) do nothing
        returning id`;
      report.inserted += inserted.length;
      // Imported verified photos get thumbnails/previews like new uploads.
      if (verified && inserted.length) {
        await tx`
          insert into jobs (kind, subject_id) values (${DERIVATIVES_JOB}, ${record.id})
          on conflict (kind, subject_id) do nothing`;
      }
    }
  });
  return report;
}
