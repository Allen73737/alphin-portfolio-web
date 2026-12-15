/* Portfolio backend: builds the site's content from the resume, versions
   it, and streams every rebuild to open pages. Also serves the built
   frontend (../dist) when present, so one process can host everything.

   pnpm server     (API on :8787; the frontend's Vite proxies /api in dev) */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { CONFIG, ROOT } from "./config.mjs";
import { dbEnabled } from "./db.mjs";
import * as store from "./store.mjs";
import * as bus from "./bus.mjs";
import { diff } from "./diff.mjs";
import { enqueue, rebuild, recentJobs, mimeFor, ACCEPTED } from "./pipeline.mjs";
import { claudeEnabled, claudeCredentials } from "./extract/claude.mjs";
import { createChat } from "./chat.mjs";
import { watchResumes } from "./watch.mjs";

const started = Date.now();
const DIST = CONFIG.staticDir;
const chat = createChat(path.join(CONFIG.dataDir, "chats"));

/* ─── helpers ───────────────────────────────────────────────────── */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(req, res, status, body, headers = {}) {
  const data = Buffer.from(JSON.stringify(body));
  const gzip = data.length > 1024 && /\bgzip\b/.test(req.headers["accept-encoding"] || "");
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache", ...(gzip ? { "Content-Encoding": "gzip", Vary: "Accept-Encoding" } : {}), ...headers });
  res.end(gzip ? zlib.gzipSync(data) : data);
}

function readBody(req, limit = CONFIG.maxUpload) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, `file too large (max ${limit / 1024 / 1024} MB)`));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
/* the real client address. X-Forwarded-For counts only from a local proxy (Vite
   in dev), and only its last entry: that one the proxy added itself, while
   anything before it was sent by the client and can be faked */
function clientIp(req) {
  const direct = req.socket.remoteAddress || "";
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",").at(-1).trim();
  return LOOPBACK.has(direct) && fwd ? fwd : direct;
}

const rawSecret = CONFIG.sessionSecret || (CONFIG.adminPass || CONFIG.adminToken ? `${CONFIG.adminUser}:${CONFIG.adminPass}:${CONFIG.adminToken}` : "");
const SESSION_KEY = crypto
  .createHash("sha256")
  .update(rawSecret || crypto.randomBytes(32))
  .digest();
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const revokedTokens = new Map(); // jti -> expiry timestamp

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function signSession(user) {
  const jti = crypto.randomBytes(12).toString("hex");
  const payload = Buffer.from(JSON.stringify({ u: user, jti, exp: Date.now() + SESSION_TTL_MS })).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_KEY).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}
function verifySession(token) {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", SESSION_KEY).update(payload).digest("base64url");
  if (!safeEqual(sig, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data || data.exp <= Date.now()) return null;
    if (data.jti && revokedTokens.has(data.jti)) return null;
    return data;
  } catch {
    return null;
  }
}
function isAdmin(req) {
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (token) {
    if (verifySession(token)) return true;
    if (CONFIG.adminToken && safeEqual(token, CONFIG.adminToken)) return true;
    return false;
  }
  // If admin credentials or a token are configured, never allow unauthenticated access (even from localhost)
  if (CONFIG.adminPass || CONFIG.adminToken) return false;
  // No credentials configured: only this machine, and only under a local name
  return LOOPBACK.has(clientIp(req)) && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || "");
}
/* browsers name the page a request came from: refuse writes sent by other sites */
function requireOwnOrigin(req) {
  const origin = req.headers.origin;
  if (!origin || CONFIG.corsOrigins.includes(origin)) return;
  let host = "";
  try {
    host = new URL(origin).host;
  } catch {
    /* "null" or malformed */
  }
  if (!host || (host !== req.headers.host && host !== req.headers["x-forwarded-host"])) throw new HttpError(403, "cross-site request refused");
}
function requireAdmin(req) {
  if (!isAdmin(req)) throw new HttpError(401, CONFIG.adminPass || CONFIG.adminToken ? "admin login required" : "set ADMIN_PASS or ADMIN_TOKEN to manage the portfolio from another machine");
}

/* sliding-window rate limits per address and purpose (builds cost Claude tokens) */
const hits = new Map();
function rateLimit(req, { name = "build", max = 12, windowMs = 10 * 60 * 1000, message = "too many builds: wait a few minutes" } = {}) {
  const key = `${name}:${clientIp(req)}`, now = Date.now();
  const recent = (hits.get(key)?.times || []).filter((t) => now - t < windowMs);
  if (recent.length >= max) throw new HttpError(429, message);
  recent.push(now);
  hits.set(key, { times: recent, until: now + windowMs });
}
setInterval(() => {
  const now = Date.now();
  for (const [key, h] of hits) if (h.until < now) hits.delete(key);
  for (const [jti, exp] of revokedTokens) if (exp < now) revokedTokens.delete(jti);
}, 10 * 60 * 1000).unref();

async function readJson(req, limit = 16 * 1024) {
  const raw = await readBody(req, limit);
  if (!raw.length) return {};
  try {
    const value = JSON.parse(raw.toString("utf8"));
    if (value && typeof value === "object") return value;
  } catch {
    /* reported below */
  }
  throw new HttpError(400, "body must be a JSON object");
}

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && CONFIG.corsOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Filename");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Vary", "Origin");
  }
}

/* ─── routes ────────────────────────────────────────────────────── */
const routes = [];
const route = (method, pattern, handler) => routes.push({ method, re: new RegExp(`^${pattern}$`), handler });

route("GET", "/api/health", (req, res) =>
  json(req, res, 200, {
    ok: true,
    uptime: Math.round((Date.now() - started) / 1000),
    version: store.currentVersion(),
    claude: claudeEnabled() ? CONFIG.model : "disabled",
    /* can PDFs be read right now? */
    claudeReady: claudeEnabled() && claudeCredentials(),
    watching: path.relative(ROOT, CONFIG.watchDir) || ".",
    accepts: ACCEPTED,
    liveClients: bus.clientCount(),
  }),
);

route("POST", "/api/login", async (req, res) => {
  rateLimit(req, { name: "login", max: 10, windowMs: 15 * 60 * 1000, message: "too many login attempts: wait a few minutes" });
  const { username = "", password = "" } = await readJson(req);
  const u = String(username).trim();
  const p = String(password);
  const expectedPass = CONFIG.adminPass || CONFIG.adminToken;
  if (!expectedPass) throw new HttpError(400, "no admin password configured");
  const userOk = !CONFIG.adminPass || (Boolean(u) && safeEqual(u, CONFIG.adminUser));
  const passOk = Boolean(p) && safeEqual(p, expectedPass);
  if (!userOk || !passOk) throw new HttpError(401, "invalid username or password");
  const token = signSession(u || CONFIG.adminUser);
  json(req, res, 200, { token, user: u || CONFIG.adminUser, expiresAt: Date.now() + SESSION_TTL_MS });
});

route("POST", "/api/logout", (req, res) => {
  requireAdmin(req);
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  const session = verifySession(token);
  if (session?.jti) revokedTokens.set(session.jti, session.exp);
  json(req, res, 200, { ok: true });
});

route("GET", "/api/auth", (req, res) =>
  json(req, res, 200, {
    admin: isAdmin(req),
    loginRequired: Boolean(CONFIG.adminPass || CONFIG.adminToken),
    hasPassword: Boolean(CONFIG.adminPass),
    tokenRequired: Boolean(CONFIG.adminToken),
  }),
);

route("GET", "/api/portfolio", async (req, res) => {
  const doc = await store.get();
  if (!doc) throw new HttpError(404, "no portfolio published");
  const etag = `"v${doc.meta.version}"`;
  if (req.headers["if-none-match"] === etag) return res.writeHead(304, { ETag: etag }).end();
  json(req, res, 200, doc, { ETag: etag });
});

route("GET", "/api/versions", async (req, res) => {
  requireAdmin(req);
  json(req, res, 200, await store.list());
});

route("GET", "/api/versions/(\\d+)", async (req, res, [n]) => {
  requireAdmin(req);
  const doc = await store.get(Number(n));
  if (!doc) throw new HttpError(404, "version not found");
  json(req, res, 200, doc);
});

route("POST", "/api/versions/(\\d+)/restore", async (req, res, [n]) => {
  requireAdmin(req);
  const prev = await store.get();
  const doc = await store.setLive(Number(n)).catch(() => {
    throw new HttpError(404, "version not found");
  });
  const jobId = `restore-${n}`;
  bus.emit({ type: "build:start", jobId, source: `version ${n}` });
  bus.emit({ type: "build:log", jobId, line: `restored version ${n} from ${doc.meta.builtAt}` });
  bus.emit({ type: "build:done", jobId, version: doc.meta.version, diff: diff(prev, doc) });
  json(req, res, 200, { version: doc.meta.version });
});

route("GET", "/api/events", (req, res) => bus.attach(req, res, { type: "hello", version: store.currentVersion() }));

route("GET", "/api/jobs", (req, res) => {
  requireAdmin(req);
  json(req, res, 200, recentJobs());
});

/* upload a resume: raw body, file name in X-Filename */
route("POST", "/api/resume", async (req, res) => {
  requireAdmin(req);
  rateLimit(req);
  const name = path.basename(decodeURIComponent(String(req.headers["x-filename"] || "resume.pdf")));
  if (!mimeFor(name)) throw new HttpError(415, `unsupported file type: use ${ACCEPTED.join(", ")}`);
  const buf = await readBody(req);
  if (!buf.length) throw new HttpError(400, "empty file");
  if (name.toLowerCase().endsWith(".pdf") && buf.subarray(0, 5).toString() !== "%PDF-") throw new HttpError(400, "this file is not a valid PDF");
  const job = enqueue({ buf, name }, { origin: "upload" });
  json(req, res, 202, { jobId: job.id });
});

/* publish hand-edited portfolio JSON */
route("POST", "/api/portfolio", async (req, res) => {
  requireAdmin(req);
  let portfolio;
  try {
    portfolio = JSON.parse((await readBody(req, 2 * 1024 * 1024)).toString("utf8"));
  } catch {
    throw new HttpError(400, "body must be JSON");
  }
  const job = enqueue({ portfolio, name: "studio edit" }, { origin: "studio" });
  json(req, res, 202, { jobId: job.id });
});

route("POST", "/api/rebuild", async (req, res) => {
  requireAdmin(req);
  rateLimit(req);
  const job = await rebuild().catch((e) => {
    throw new HttpError(409, e.message);
  });
  json(req, res, 202, { jobId: job.id });
});

/* the resume the live site was built from */
route("GET", "/api/resume", async (req, res) => {
  const r = await store.readResume();
  if (!r) throw new HttpError(404, "no resume uploaded");
  const safe = r.name.replace(/[^\w.-]+/g, "_");
  res.writeHead(200, {
    "Content-Type": r.mime,
    "Content-Length": r.buf.length,
    "Content-Disposition": `inline; filename="${safe}"`,
    "Cache-Control": "no-cache",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  });
  res.end(r.buf);
});

/* ─── contact requests & chat ───────────────────────────────────── */
/* visitor side: the conversation key travels as a bearer token, never in the URL */
const visitorOf = (req, id) => chat.authVisitor(id, String(req.headers.authorization || "").replace(/^Bearer\s+/i, ""));

route("POST", "/api/contact", async (req, res) => {
  const input = await readJson(req);
  // "website" is a hidden field people never see; only bots fill it in
  if (input.website) throw new HttpError(400, "request refused");
  rateLimit(req, { name: "contact", max: 8, windowMs: 60 * 60 * 1000, message: "too many requests: please try again later or use email" });
  json(req, res, 201, await chat.request(input));
});
route("GET", "/api/chat/([a-f0-9]{16})/stream", (req, res, [id]) => {
  req.setTimeout?.(0);
  chat.streamVisitor(visitorOf(req, id), res);
});
route("POST", "/api/chat/([a-f0-9]{16})/(messages|read|typing)", async (req, res, [id, what]) => {
  const c = visitorOf(req, id);
  if (what === "messages") {
    const input = await readJson(req);
    rateLimit(req, { name: "message", max: 40, windowMs: 60 * 1000, message: "slow down a little: too many messages" });
    return json(req, res, 201, await chat.say(c, "visitor", input));
  }
  if (what === "read") await chat.read(c, "visitor");
  else chat.typing(c, "visitor");
  json(req, res, 200, { ok: true });
});
route("DELETE", "/api/chat/([a-f0-9]{16})", async (req, res, [id]) => {
  await chat.remove(visitorOf(req, id));
  json(req, res, 200, { ok: true });
});

/* admin side: the Studio inbox */
route("GET", "/api/inbox/stream", (req, res) => {
  requireAdmin(req);
  req.setTimeout?.(0);
  chat.streamAdmin(res);
});
route("GET", "/api/inbox/([a-f0-9]{16})", (req, res, [id]) => {
  requireAdmin(req);
  json(req, res, 200, chat.adminView(chat.find(id)));
});
route("POST", "/api/inbox/([a-f0-9]{16})/(accept|decline|close)", async (req, res, [id, action]) => {
  requireAdmin(req);
  json(req, res, 200, await chat.act(id, action));
});
route("POST", "/api/inbox/([a-f0-9]{16})/(messages|read|typing)", async (req, res, [id, what]) => {
  requireAdmin(req);
  const c = chat.find(id);
  if (what === "messages") return json(req, res, 201, await chat.say(c, "admin", await readJson(req)));
  if (what === "read") await chat.read(c, "admin");
  else chat.typing(c, "admin");
  json(req, res, 200, { ok: true });
});
route("DELETE", "/api/inbox/([a-f0-9]{16})", async (req, res, [id]) => {
  requireAdmin(req);
  await chat.remove(chat.find(id));
  json(req, res, 200, { ok: true });
});

/* ─── static site (production) ──────────────────────────────────── */
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".pdf": "application/pdf", ".ico": "image/x-icon", ".txt": "text/plain" };
function serveStatic(req, res) {
  if (!fs.existsSync(DIST)) return false;
  const urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let file = path.resolve(DIST, `.${path.posix.normalize(urlPath)}`);
  // stay inside dist/ ("/" resolves to dist itself and gets index.html below)
  if (file !== DIST && !file.startsWith(DIST + path.sep)) return false;
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, "index.html"); // SPA fallback
  // a build empties dist/ first: answer politely instead of failing on the missing file
  if (!fs.existsSync(file)) throw new HttpError(503, "the site is being built: try again in a minute");
  const ext = path.extname(file);
  const immutable = file.includes(`${path.sep}assets${path.sep}`);
  res.writeHead(200, { "Content-Type": TYPES[ext] || "application/octet-stream", "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache" });
  fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
  return true;
}

/* ─── server ────────────────────────────────────────────────────── */
const server = http.createServer(async (req, res) => {
  cors(req, res);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  const pathname = new URL(req.url, "http://x").pathname;
  if (pathname.startsWith("/api/") || pathname.startsWith("/studio")) {
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
  }
  if (pathname.startsWith("/api/")) {
    res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  }
  try {
    if (req.method !== "GET" && req.method !== "HEAD") requireOwnOrigin(req);
    for (const r of routes) {
      const m = r.method === req.method && pathname.match(r.re);
      if (m) return await r.handler(req, res, m.slice(1));
    }
    if (pathname.startsWith("/api/")) throw new HttpError(404, "not found");
    if ((req.method === "GET" || req.method === "HEAD") && serveStatic(req, res)) return;
    throw new HttpError(404, "not found");
  } catch (error) {
    const status = error.status || 500;
    if (status === 500) console.error(error);
    if (!res.headersSent) json(req, res, status, { error: status === 500 ? "internal error" : error.message });
    else res.end();
  }
});

await store.init();
await chat.init();
const watcher = watchResumes(CONFIG.watchDir);
server.requestTimeout = 30_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 5_000;
server.listen(CONFIG.port, CONFIG.host, () => {
  console.log(`portfolio backend  http://localhost:${CONFIG.port}`);
  console.log(`  live version     v${store.currentVersion()}`);
  console.log(`  storage          ${dbEnabled() ? "PostgreSQL (DATABASE_URL)" : `local disk (${path.relative(ROOT, CONFIG.dataDir) || "data"}/)`}`);
  console.log(`  resume folder    ${path.relative(ROOT, CONFIG.watchDir)}/  (drop ${ACCEPTED.join(" ")} to rebuild)`);
  console.log(`  static site      ${fs.existsSync(DIST) ? path.relative(ROOT, DIST) : "not built (pnpm build)"}`);
  console.log(`  claude           ${!claudeEnabled() ? "disabled: text parser only" : claudeCredentials() ? CONFIG.model : "no credentials: PDF resumes need ANTHROPIC_API_KEY in backend/.env"}`);
  console.log(`  admin            ${CONFIG.adminPass ? `login required (user: ${CONFIG.adminUser})` : CONFIG.adminToken ? "token required" : "this machine only (set ADMIN_PASS in backend/.env)"}`);
  watcher.initial();
});
