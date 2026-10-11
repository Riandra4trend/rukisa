import postgres from "postgres";

export type Sql = postgres.Sql;

export function createSql(url: string, options: postgres.Options<Record<string, never>> = {}): Sql {
  return postgres(url, {
    max: 5,
    idle_timeout: 30,
    connect_timeout: 10,
    onnotice: () => {},
    ...options,
  });
}

// One pool per process: Next.js may load server modules once per route bundle and re-evaluate them on HMR.
const pools = ((globalThis as { __rukisaPools?: Map<string, Sql> }).__rukisaPools ??= new Map());

export function sharedSql(url: string): Sql {
  let sql = pools.get(url);
  if (!sql) {
    sql = createSql(url);
    pools.set(url, sql);
  }
  return sql;
}
