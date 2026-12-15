import path from "node:path";
import { fileURLToPath } from "node:url";

/* backend/ — this package's own folder */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fromRoot = (p) => path.resolve(ROOT, p);

/* backend/.env, if present (Node 22's built-in loader) */
try {
  process.loadEnvFile(path.join(ROOT, ".env"));
} catch {
  /* no .env: environment variables only */
}

export const CONFIG = {
  port: Number(process.env.API_PORT || (process.env.PORT && process.env.PORT !== "8443" ? process.env.PORT : "") || 8787),
  host: process.env.API_HOST || "0.0.0.0",
  /* admin credentials for /studio (upload, rebuild, publish, and inbox chat) */
  adminUser: process.env.ADMIN_USER || "admin",
  adminPass: process.env.ADMIN_PASS || "",
  /* optional static bearer token (also required if ADMIN_PASS is unset for remote access) */
  adminToken: process.env.ADMIN_TOKEN || "",
  sessionSecret: process.env.SESSION_SECRET || "",
  /* drop a resume (pdf, txt, md, json) here and the site rebuilds itself */
  watchDir: fromRoot(process.env.RESUME_DIR || "resume"),
  /* optional PostgreSQL / Neon connection string (falls back to local disk if unset) */
  databaseUrl: process.env.DATABASE_URL || "",
  /* versions, uploaded resumes and build state */
  dataDir: fromRoot(process.env.DATA_DIR || "data"),
  /* first-run content: the frontend's bundled portfolio, so both start identical */
  seedFile: fromRoot(process.env.SEED_FILE || "../frontend/src/app/portfolio/default.json"),
  /* every publish also writes the live content here so a static deploy of the
     frontend carries it; SNAPSHOT_FILE=off when the frontend is deployed elsewhere */
  snapshotFile: process.env.SNAPSHOT_FILE === "off" ? null : fromRoot(process.env.SNAPSHOT_FILE || "../frontend/public/portfolio.json"),
  /* the built frontend, served by this process when present (npm start) */
  staticDir: fromRoot(process.env.STATIC_DIR || "../dist"),
  model: process.env.CLAUDE_MODEL || "claude-opus-5-5",
  maxUpload: 15 * 1024 * 1024,
  /* comma-separated origins allowed to call the API from another host */
  corsOrigins: (process.env.CORS_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean),
};
