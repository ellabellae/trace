import "server-only";
import postgres from "postgres";

// One server-side connection to Supabase's Postgres. It never reaches the
// browser: this module is server-only and DATABASE_URL has no NEXT_PUBLIC_
// prefix. `prepare: false` keeps it compatible with Supabase's pooler.
const globalForDb = globalThis as unknown as { traceSql?: postgres.Sql };

export function db(): postgres.Sql {
  if (!globalForDb.traceSql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    globalForDb.traceSql = postgres(url, { prepare: false, max: 3, idle_timeout: 20 });
  }
  return globalForDb.traceSql;
}
