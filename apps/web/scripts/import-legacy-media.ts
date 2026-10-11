// Usage: pnpm db:import-legacy [--dry-run]
// Imports Milestone 1 demo records from <RUKISA_DATA_DIR>/media.json into PostgreSQL.
// Safe to re-run; files and media.json are left untouched.
import path from "node:path";
import { createSql } from "../src/server/db/client.ts";
import { importLegacyMedia } from "../src/server/db/legacy-import.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Copy apps/web/.env.example to apps/web/.env.local.");
  process.exit(1);
}

const dataDir = path.resolve(process.env.RUKISA_DATA_DIR?.trim() || path.join(process.cwd(), ".data"));
const captureCode = process.env.RUKISA_DEMO_EVENT_CODE?.trim() || "demo-laras-bima";
const dryRun = process.argv.includes("--dry-run");

const sql = createSql(url, { max: 1 });
try {
  const report = await importLegacyMedia(sql, { dataDir, captureCode, dryRun });
  if (report.found === 0) {
    console.log(`No legacy records found at ${path.join(dataDir, "media.json")}. Nothing to import.`);
  } else {
    console.log(`${dryRun ? "[dry run] " : ""}Legacy records: ${report.found} (invalid: ${report.invalid})`);
    console.log(`  ${dryRun ? "would insert" : "inserted"}: ${report.inserted}, already present: ${report.alreadyPresent}`);
    console.log(`  event: ${report.eventId ?? "(would be created)"} at /e/${report.captureCode}`);
    if (report.missingFiles.length) console.warn(`  verified but file missing: ${report.missingFiles.join(", ")}`);
    if (report.sizeMismatches.length) console.warn(`  verified but size differs: ${report.sizeMismatches.join(", ")}`);
    if (!dryRun) console.log("media.json was left in place; archive it yourself once the dashboard looks right.");
  }
} catch (error) {
  console.error("Import failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await sql.end();
}
