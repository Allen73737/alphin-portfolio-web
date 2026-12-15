/* Optional PostgreSQL (Neon / Supabase / standard Postgres) persistence layer.
   Active whenever DATABASE_URL is configured; automatically creates tables on startup. */
import pg from "pg";
import { CONFIG } from "./config.mjs";

const { Pool } = pg;

let pool = null;
let initialized = null;

export const dbEnabled = () => Boolean(CONFIG.databaseUrl);

export function getPool() {
  if (!CONFIG.databaseUrl) return null;
  if (!pool) {
    const isLocal = /@(?:localhost|127\.0\.0\.1)(?::|\/)/i.test(CONFIG.databaseUrl);
    const disableSsl = /sslmode=disable/i.test(CONFIG.databaseUrl);
    pool = new Pool({
      connectionString: CONFIG.databaseUrl,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ...(isLocal || disableSsl ? {} : { ssl: { rejectUnauthorized: false } }),
    });
    pool.on("error", (err) => console.error("postgres pool error:", err.message));
  }
  return pool;
}

export async function initDb() {
  const p = getPool();
  if (!p) return null;
  if (!initialized) {
    initialized = (async () => {
      await p.query(`
        CREATE TABLE IF NOT EXISTS portfolio_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          current_version INTEGER NOT NULL DEFAULT 0,
          latest_version INTEGER NOT NULL DEFAULT 0,
          resume_meta JSONB
        );
        CREATE TABLE IF NOT EXISTS portfolio_versions (
          version INTEGER PRIMARY KEY,
          doc JSONB NOT NULL,
          built_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS portfolio_resumes (
          hash TEXT PRIMARY KEY,
          ext TEXT NOT NULL,
          name TEXT NOT NULL,
          mime TEXT NOT NULL,
          data BYTEA NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS chat_conversations (
          id TEXT PRIMARY KEY,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
    })().catch((err) => {
      initialized = null;
      throw err;
    });
  }
  await initialized;
  return p;
}

export async function query(sql, params = []) {
  const p = await initDb();
  return p.query(sql, params);
}
