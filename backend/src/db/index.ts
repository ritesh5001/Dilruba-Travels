import { readFileSync } from "node:fs";
import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import { config } from "../config.ts";
import type { Database } from "./schema.ts";

// Postgres returns bigint (int8) as a string; our amounts are paise and stay far below 2^53.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v));
// Calendar dates (due dates, birthdays, departures) stay "YYYY-MM-DD" strings: as Date objects
// they would shift by the server's timezone.
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);

const SLOW_QUERY_MS = 300;

/**
 * Connection settings. With DATABASE_SSL_CA (Supabase's certificate), the server is verified
 * against it; the URL's sslmode is dropped then, because pg lets it override this setting.
 */
function connection(): pg.PoolConfig {
  const ca = config.DATABASE_SSL_CA;
  if (!ca) return { connectionString: config.DATABASE_URL };
  const url = new URL(config.DATABASE_URL);
  for (const key of ["sslmode", "sslrootcert", "uselibpqcompat"]) url.searchParams.delete(key);
  const pem = ca.includes("BEGIN CERTIFICATE") ? ca.replace(/\\n/g, "\n") : readFileSync(ca, "utf8");
  return { connectionString: url.toString(), ssl: { ca: pem, rejectUnauthorized: true } };
}

export const pool = new pg.Pool({
  ...connection(),
  max: config.DATABASE_POOL_MAX,
  // Reconnecting to a hosted database costs several network round trips, so keep idle
  // connections for 4 minutes (pg's default is 10 seconds); the pooler may close them sooner.
  idleTimeoutMillis: 4 * 60_000,
  keepAlive: true,
  // Fail with an error instead of hanging if the database can't be reached.
  connectionTimeoutMillis: 20_000,
});

// The database (or its connection pooler) can drop an idle connection. Without this handler the
// error would crash the process; the pool simply opens a new connection on the next query.
pool.on("error", (err) => {
  console.warn("[db] idle connection closed by the server:", err.message);
});

export const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool }),
  log(event) {
    if (event.level === "error") {
      console.error("[db] query failed:", event.query.sql, event.error);
    } else if (event.queryDurationMillis > SLOW_QUERY_MS) {
      // SQL only, never the parameters: they contain customer details.
      console.warn(`[db] slow query ${Math.round(event.queryDurationMillis)}ms: ${event.query.sql.slice(0, 200)}`);
    }
  },
});
