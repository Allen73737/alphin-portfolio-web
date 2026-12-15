/* Versioned storage on disk. Every build is kept so any version can be
   restored; the live one is also written to public/portfolio.json so a
   static deploy of the site carries the latest content.               */
import fs from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { CONFIG } from "./config.mjs";
import { dbEnabled, initDb, query } from "./db.mjs";

const DATA = CONFIG.dataDir;
const VERSIONS = path.join(DATA, "versions");
const RESUMES = path.join(DATA, "resumes");
const STATE = path.join(DATA, "state.json");
const PUBLIC_SNAPSHOT = CONFIG.snapshotFile;
const SEED = CONFIG.seedFile;

let state = { current: 0, latest: 0, resume: null };
const cache = new Map();

async function writeAtomic(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, data);
  await fs.rename(tmp, file);
}
const vfile = (n) => path.join(VERSIONS, `${String(n).padStart(6, "0")}.json`);

export async function init() {
  if (dbEnabled()) {
    await initDb();
    const res = await query("SELECT current_version, latest_version, resume_meta FROM portfolio_state WHERE id = 1");
    if (res.rows.length) {
      const row = res.rows[0];
      state = { current: row.current_version, latest: row.latest_version, resume: row.resume_meta || null };
    } else {
      await query("INSERT INTO portfolio_state (id, current_version, latest_version, resume_meta) VALUES (1, 0, 0, NULL) ON CONFLICT (id) DO NOTHING");
    }
    if (!state.latest) {
      if (!existsSync(SEED)) throw new Error(`seed portfolio not found at ${SEED}: set SEED_FILE`);
      const seed = JSON.parse(readFileSync(SEED, "utf8"));
      await save(seed, { source: "bundled default", engine: "seed", diff: {} });
    } else if (PUBLIC_SNAPSHOT) {
      const live = await get(state.current);
      if (live) await writeAtomic(PUBLIC_SNAPSHOT, JSON.stringify(live)).catch(() => {});
    }
    return;
  }

  await fs.mkdir(VERSIONS, { recursive: true });
  await fs.mkdir(RESUMES, { recursive: true });
  if (existsSync(STATE)) state = JSON.parse(readFileSync(STATE, "utf8"));
  if (!state.latest) {
    // first run: the bundled content becomes version 1, the baseline for diffs
    if (!existsSync(SEED)) throw new Error(`seed portfolio not found at ${SEED}: set SEED_FILE`);
    const seed = JSON.parse(readFileSync(SEED, "utf8"));
    await save(seed, { source: "bundled default", engine: "seed", diff: {} });
  }
}

export const currentVersion = () => state.current;
export const resumeInfo = () => state.resume;

export async function get(n = state.current) {
  if (!n) return null;
  if (cache.has(n)) return cache.get(n);
  if (dbEnabled()) {
    const res = await query("SELECT doc FROM portfolio_versions WHERE version = $1", [n]);
    const doc = res.rows[0]?.doc || null;
    if (doc) cache.set(n, doc);
    return doc;
  }
  try {
    const doc = JSON.parse(await fs.readFile(vfile(n), "utf8"));
    cache.set(n, doc);
    return doc;
  } catch {
    return null;
  }
}

export async function list() {
  if (dbEnabled()) {
    const res = await query("SELECT version, doc->'meta' AS meta FROM portfolio_versions ORDER BY version DESC LIMIT 100");
    return res.rows.map(({ version, meta }) => ({
      version,
      builtAt: meta?.builtAt || "",
      source: meta?.source || "",
      engine: meta?.engine || "",
      summary: meta?.diff?.summary ?? [],
      live: version === state.current,
    }));
  }
  const files = (await fs.readdir(VERSIONS)).filter((f) => f.endsWith(".json")).sort().reverse();
  const out = [];
  for (const f of files.slice(0, 100)) {
    const doc = await get(Number(f.slice(0, 6)));
    if (doc) out.push({ version: doc.meta.version, builtAt: doc.meta.builtAt, source: doc.meta.source, engine: doc.meta.engine, summary: doc.meta.diff?.summary ?? [], live: doc.meta.version === state.current });
  }
  return out;
}

/* store a new version and make it live */
export async function save(portfolio, { source, engine, diff, hash }) {
  const version = state.latest + 1;
  const doc = { ...portfolio, meta: { version, builtAt: new Date().toISOString(), source, engine, hash: hash ?? null, diff } };
  if (dbEnabled()) {
    await query("INSERT INTO portfolio_versions (version, doc) VALUES ($1, $2::jsonb)", [version, JSON.stringify(doc)]);
  } else {
    await writeAtomic(vfile(version), JSON.stringify(doc, null, 2));
  }
  cache.set(version, doc);
  state.latest = version;
  await setLive(version);
  return doc;
}

export async function setLive(version) {
  const doc = await get(version);
  if (!doc) throw new Error(`version ${version} not found`);
  state.current = version;
  if (dbEnabled()) {
    await query("UPDATE portfolio_state SET current_version = $1, latest_version = $2 WHERE id = 1", [state.current, state.latest]);
  } else {
    await writeAtomic(STATE, JSON.stringify(state, null, 2));
  }
  if (PUBLIC_SNAPSHOT) await writeAtomic(PUBLIC_SNAPSHOT, JSON.stringify(doc)).catch(() => {});
  return doc;
}

/* keep each distinct resume file (named by content hash) for download and rebuilds */
export async function saveResume(buf, { hash, ext, name, mime }) {
  const meta = { hash, ext, name, mime, at: new Date().toISOString() };
  if (dbEnabled()) {
    await query(
      "INSERT INTO portfolio_resumes (hash, ext, name, mime, data) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (hash) DO NOTHING",
      [hash, ext, name, mime, buf],
    );
    state.resume = meta;
    await query("UPDATE portfolio_state SET resume_meta = $1::jsonb WHERE id = 1", [JSON.stringify(meta)]);
    return;
  }
  const file = path.join(RESUMES, `${hash}${ext}`);
  if (!existsSync(file)) await fs.writeFile(file, buf);
  state.resume = { ...meta, file };
  await writeAtomic(STATE, JSON.stringify(state, null, 2));
}
export async function readResume() {
  if (!state.resume) return null;
  if (dbEnabled()) {
    const res = await query("SELECT data FROM portfolio_resumes WHERE hash = $1", [state.resume.hash]);
    if (!res.rows.length) return null;
    return { ...state.resume, buf: res.rows[0].data };
  }
  try {
    return { ...state.resume, buf: await fs.readFile(state.resume.file) };
  } catch {
    return null;
  }
}
