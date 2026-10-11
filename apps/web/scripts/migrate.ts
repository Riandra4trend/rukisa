// Usage: pnpm db:migrate  (reads DATABASE_URL from apps/web/.env.local)
import { createSql } from "../src/server/db/client.ts";
import { runMigrations } from "../src/server/db/migrations.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Copy apps/web/.env.example to apps/web/.env.local.");
  process.exit(1);
}

const sql = createSql(url, { max: 1 });
try {
  const { applied, skipped } = await runMigrations(sql);
  console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database is up to date.");
  if (skipped.length) console.log(`Already applied: ${skipped.length}`);
} catch (error) {
  console.error("Migration failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await sql.end();
}
