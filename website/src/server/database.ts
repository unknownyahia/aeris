import { log } from "./log";
import fs from "node:fs";
import { Pool } from "pg";
import { needSetting, setting } from "./settings";

let pool: Pool | undefined;

/**
 * The website's own corner of the database. The user aeris_web can reach the table web.session and nothing else:
 * no battery, no person, no history. Everything about AERIS itself comes from the backend.
 */
export function database(): Pool {
  if (pool) return pool;
  const ca = setting("DATABASE_CA");
  pool = new Pool({
    host: needSetting("DATABASE_HOST"),
    port: Number(setting("DATABASE_PORT") ?? 5432),
    database: setting("DATABASE_NAME") ?? "aeris",
    user: setting("DATABASE_USER") ?? "aeris_web",
    password: setting("DATABASE_PASSWORD"),
    ssl: ca ? { ca: fs.readFileSync(ca, "utf8"), minVersion: "TLSv1.3" } : undefined,
    max: 20,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30_000,
    // Longer than the sign-in service may take, because a second request waits for the first one.
    statement_timeout: 8000,
  });
  // An idle connection can break, for example when the database restarts. The pool opens a new one by itself.
  pool.on("error", () => log.warn("The connection to the session database was lost and is opened again"));
  return pool;
}
