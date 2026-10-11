// Usage: pnpm media:reconcile           (dry run: report only)
//        pnpm media:reconcile --apply   (remove orphans and stale temp files)
// Never removes verified originals, nor originals that have no database row (reported only).
import { createSql } from "../src/server/db/client.ts";
import { createMediaRepository } from "../src/server/db/media-repository.ts";
import { loadConfig } from "../src/server/config.ts";
import { reconcileStorage } from "../src/server/media/reconcile.ts";
import { createLocalStorage } from "../src/server/storage/local-storage.ts";

const apply = process.argv.includes("--apply");
const config = loadConfig();
const sql = createSql(config.databaseUrl, { max: 1 });
try {
  const report = await reconcileStorage({
    repo: createMediaRepository(sql),
    storage: createLocalStorage({ rootDir: config.dataDir, secret: config.signingSecret }),
    now: new Date(),
    apply,
  });
  const list = (label: string, items: string[]) => {
    console.log(`${label}: ${items.length}`);
    for (const item of items.slice(0, 20)) console.log(`  ${item}`);
    if (items.length > 20) console.log(`  … and ${items.length - 20} more`);
  };
  console.log(`${apply ? "" : "[dry run] "}Scanned ${report.scannedKeys} stored file(s) in ${config.dataDir}`);
  list("Orphan derivatives (photo missing/rejected/deleted)", report.orphanDerivatives);
  list("Orphan originals (row rejected/deleted)", report.orphanOriginals);
  list("Originals without a database row (NOT removed; import or inspect manually)", report.unknownOriginals);
  list("Stale temporary files (> 24 h)", report.staleTemporaryFiles);
  console.log(apply ? `Removed ${report.removed} file(s).` : "Nothing was removed. Re-run with --apply to remove the orphans above.");
} catch (error) {
  console.error("Reconcile failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await sql.end();
}
