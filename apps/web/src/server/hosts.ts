import type { Sql } from "./db/client.ts";
import { isUuid } from "./events.ts";

export function createHostRepository(sql: Sql) {
  return {
    /** The single principal behind the shared demo access key. Created on first login. */
    async ensureDemoHost(): Promise<string> {
      await sql`
        insert into hosts (kind) values ('demo_shared_key')
        on conflict (kind) where kind = 'demo_shared_key' do nothing`;
      const [row] = await sql<{ id: string }[]>`select id from hosts where kind = 'demo_shared_key'`;
      return row!.id;
    },

    async exists(hostId: string): Promise<boolean> {
      if (!isUuid(hostId)) return false;
      const [row] = await sql`select 1 from hosts where id = ${hostId}`;
      return Boolean(row);
    },
  };
}

export type HostRepository = ReturnType<typeof createHostRepository>;
