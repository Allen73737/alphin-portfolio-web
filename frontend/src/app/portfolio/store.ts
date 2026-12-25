/* Client side of the self-building portfolio powered by Back4App (Parse Server).
   Loads live portfolio versions, syncs rebuilds across open tabs via LiveQuery
   or visibility-aware polling, and runs PDF + OCR parsing directly in the browser. */
import fallback from "./default.json";
import { adminPublicReadAcl, Parse, parseReady, subscribeParseQuery } from "./parseClient";
import { diffPortfolio, normalizePortfolio } from "./validate";
import type { Portfolio, Diff, BuildEvent } from "./types";

export type { Portfolio, Diff, BuildEvent };
export const BUNDLED = fallback as unknown as Portfolio;
export type Source = "live" | "snapshot" | "bundled" | "preview";
export const apiBase = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");

let liveResumeUrl = "";
export const getLiveResumeUrl = () => liveResumeUrl;

const isPortfolio = (x: unknown): x is Portfolio =>
  !!x && typeof x === "object" && (x as Portfolio).schemaVersion === 1 && Array.isArray((x as Portfolio).projects);

async function getJson(url: string, timeoutMs = 2500): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { Accept: "application/json" } });
    if (!res.ok || !res.headers.get("content-type")?.includes("json")) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

/* Fetch current live portfolio from Back4App, falling back to snapshot or bundle */
export async function fetchPortfolio(): Promise<{ data: Portfolio; source: Source }> {
  if (isPreviewMode()) {
    const draft = readPreview();
    if (draft) return { data: draft, source: "preview" };
  }
  if (parseReady) {
    try {
      const st = await new Parse.Query("PortfolioState").equalTo("key", "live").first();
      if (st?.get("resumeUrl")) liveResumeUrl = String(st.get("resumeUrl"));
      const curVer = st?.get("currentVersion");
      const vq = new Parse.Query("PortfolioVersion");
      if (typeof curVer === "number" && curVer > 0) vq.equalTo("version", curVer);
      else vq.descending("version");
      const vObj = await vq.first();
      const doc = vObj?.get("doc");
      if (isPortfolio(doc)) {
        return { data: doc, source: "live" };
      }
    } catch {
      /* fall through to snapshot / bundled */
    }
  }
  const snap = await getJson(`${apiBase}/portfolio.json`);
  if (isPortfolio(snap)) return { data: snap, source: "snapshot" };
  return { data: BUNDLED, source: "bundled" };
}

/* Subscribe to live portfolio version updates across all open tabs */
export function subscribeBuilds(onEvent: (ev: BuildEvent) => void, onStatus?: (connected: boolean) => void) {
  if (!parseReady) return () => {};
  let first = true;
  let lastVersion = 0;

  return subscribeParseQuery(
    () => new Parse.Query("PortfolioState").equalTo("key", "live"),
    {
      pollMs: 25_000,
      onStatus,
      onData: async (rows) => {
        const st = rows[0];
        if (st?.get("resumeUrl")) liveResumeUrl = String(st.get("resumeUrl"));
        const ver = Number(st?.get("currentVersion") || 0);
        if (first) {
          first = false;
          lastVersion = ver;
          onEvent({ type: "hello", version: ver || null, clients: 1 });
          return;
        }
        if (ver && ver !== lastVersion) {
          lastVersion = ver;
          try {
            const vObj = await new Parse.Query("PortfolioVersion").equalTo("version", ver).first();
            const diff: Diff = vObj?.get("doc")?.meta?.diff || {};
            onEvent({ type: "build:done", jobId: `sync-${ver}`, version: ver, diff });
          } catch {
            onEvent({ type: "build:done", jobId: `sync-${ver}`, version: ver, diff: {} });
          }
        }
      },
    },
  );
}

const SEEN_KEY = "portfolio-seen-version";
export const lastSeenVersion = () => {
  try { return Number(localStorage.getItem(SEEN_KEY)) || 0; } catch { return 0; }
};
export const markSeen = (v: number) => {
  try { localStorage.setItem(SEEN_KEY, String(v)); } catch { /* storage blocked */ }
};

/* ─── Admin Build Pipeline (runs in browser, saves to Back4App) ──── */
export async function getLiveState() {
  if (!parseReady) throw new Error("Back4App is not configured (set VITE_PARSE_APP_ID & VITE_PARSE_JS_KEY)");
  const [st, versions] = await Promise.all([
    new Parse.Query("PortfolioState").equalTo("key", "live").first(),
    new Parse.Query("PortfolioVersion").descending("version").limit(100).find(),
  ]);
  const curVer = Number(st?.get("currentVersion") || 0);
  const current = versions.find((v) => v.get("version") === curVer) || versions[0] || null;
  return { st: st || null, versions, currentDoc: (current?.get("doc") as Portfolio) || BUNDLED };
}

async function saveNewVersion(
  next: Portfolio,
  opts: { source: string; engine: string; hash?: string | null; resumeName?: string; resumeUrl?: string; diff: Diff & { summary: string[] } },
) {
  const { st, versions } = await getLiveState();
  const maxVer = versions.reduce((m, v) => Math.max(m, Number(v.get("version") || 0)), 0);
  const version = Math.max(Number(st?.get("latestVersion") || 0), maxVer) + 1;
  const builtAt = new Date().toISOString();
  const doc = {
    ...next,
    meta: { version, builtAt, source: opts.source, engine: opts.engine, hash: opts.hash ?? undefined, diff: opts.diff },
  };

  const acl = adminPublicReadAcl();

  const verObj = new Parse.Object("PortfolioVersion");
  verObj.setACL(acl);
  verObj.set({
    version,
    doc,
    builtAt,
    source: opts.source,
    engine: opts.engine,
    summary: opts.diff.summary || [],
  });
  await verObj.save();

  const stateObj = st || new Parse.Object("PortfolioState");
  stateObj.setACL(acl);
  stateObj.set({
    key: "live",
    currentVersion: version,
    latestVersion: version,
    resumeName: opts.resumeName ?? st?.get("resumeName") ?? "",
    resumeUrl: opts.resumeUrl ?? st?.get("resumeUrl") ?? "",
    resumeHash: opts.hash ?? st?.get("resumeHash") ?? "",
    updatedAtIso: builtAt,
  });
  await stateObj.save();

  if (opts.resumeUrl) liveResumeUrl = opts.resumeUrl;
  return doc;
}

/* a parsed resume waiting for the admin to review, preview and publish it */
export type Prepared = { jobId: string; file: File; next: Portfolio; diff: Diff & { summary: string[] }; hash: string; engine: string; t0: number; prevResumeUrl: string };

/* parse and validate only: nothing goes live until commitPrepared */
export async function prepareResumeFile(file: File, onEvent: (ev: BuildEvent) => void, force = false): Promise<Prepared | null> {
  if (!parseReady) throw new Error("Back4App is not configured");
  const jobId = Math.random().toString(36).slice(2, 10);
  const emit = onEvent;
  const log = (line: string) => emit({ type: "build:log", jobId, line });
  const stage = (s: string, label: string, progress: number) => emit({ type: "build:stage", jobId, stage: s, label, progress });

  emit({ type: "build:start", jobId, source: file.name });
  const t0 = Date.now();

  try {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!["pdf", "txt", "md", "markdown", "json"].includes(ext)) {
      throw new Error("unsupported file type: use .pdf, .txt, .md, .markdown, .json");
    }

    const buf = await file.arrayBuffer();
    const hash = await sha256Hex(buf);
    stage("ingest", "Scanning resume", 0.1);
    log(`${file.name} · ${(buf.byteLength / 1024).toFixed(1)} KB · sha ${hash}`);

    const { st, currentDoc } = await getLiveState();
    if (!force && st?.get("resumeHash") === hash && currentDoc?.meta?.version) {
      log("resume unchanged since the live version: nothing to rebuild");
      emit({ type: "build:skip", jobId, reason: "resume unchanged" });
      return null;
    }

    let raw: any;
    let engine = "browser-text-parser";
    stage("extract", "Extracting experience, projects & skills", 0.28);

    const { extractFromPdfBuffer, extractFromText } = await import("./resumeParser");
    if (ext === "json") {
      raw = JSON.parse(new TextDecoder().decode(buf));
      engine = "manual";
    } else if (ext === "pdf") {
      const header = new TextDecoder().decode(buf.slice(0, 5));
      if (header !== "%PDF-") throw new Error("this file is not a valid PDF");
      raw = await extractFromPdfBuffer(buf, currentDoc, log);
      engine = "browser-pdf-ocr";
      log("parsed locally in browser (PDF + OCR) · German copy mirrors English");
    } else {
      raw = extractFromText(new TextDecoder().decode(buf), currentDoc);
      log("parsed locally in browser (text parser) · German copy mirrors English");
    }

    stage("validate", "Validating structure", 0.68);
    const next = normalizePortfolio(raw, currentDoc);
    log(`${next.projects.length} projects · ${next.timeline.length} timeline entries · ${next.skills.length} skill domains · ${next.sections?.length ?? 0} extra sections · ${next.roles.length} roles`);

    stage("diff", "Comparing with the live site", 0.8);
    const d = diffPortfolio(currentDoc, next);
    for (const line of d.summary) log(line);
    if (!d.summary.length && !force) {
      log("content identical to the live version: no new version published");
      emit({ type: "build:skip", jobId, reason: "no content changes" });
      return null;
    }
    return { jobId, file, next, diff: d, hash, engine, t0, prevResumeUrl: String(st?.get("resumeUrl") || "") };
  } catch (err) {
    const msg = err instanceof SyntaxError ? `invalid JSON: ${err.message}` : (err as Error).message;
    log(`✕ ${msg}`);
    emit({ type: "build:error", jobId, error: msg });
    return null;
  }
}

/* upload the resume file and make the prepared content live */
export async function commitPrepared(prep: Prepared, onEvent: (ev: BuildEvent) => void) {
  const { jobId, file, next, diff: d, hash, engine, t0 } = prep;
  const log = (line: string) => onEvent({ type: "build:log", jobId, line });
  try {
    onEvent({ type: "build:stage", jobId, stage: "publish", label: "Uploading resume & publishing", progress: 0.9 });
    let resumeUrl = prep.prevResumeUrl;
    try {
      const safeName = `${hash}-${file.name.replace(/[^\w.-]+/g, "_")}`;
      const parseFile = new Parse.File(safeName, file, file.type || "application/octet-stream");
      await parseFile.save();
      resumeUrl = parseFile.url() || resumeUrl;
    } catch {
      log("note: file upload skipped, portfolio JSON saved to Back4App");
    }
    const doc = await saveNewVersion(next, { source: file.name, engine, hash, resumeName: file.name, resumeUrl, diff: d });
    log(`version ${doc.meta.version} is live · built in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    onEvent({ type: "build:done", jobId, version: doc.meta.version!, diff: d });
  } catch (err) {
    const msg = (err as Error).message;
    log(`✕ ${msg}`);
    onEvent({ type: "build:error", jobId, error: msg });
  }
}

export async function publishResumeFile(file: File, onEvent: (ev: BuildEvent) => void, force = false) {
  const prep = await prepareResumeFile(file, onEvent, force);
  if (prep) await commitPrepared(prep, onEvent);
}

/* ─── images: project cards and page covers ─── */
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
export const MAX_IMAGE_MB = 15;
/* big photos are shrunk to 2000 px and re-encoded before upload, so one phone photo can't slow the site */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 1.2 * 1024 * 1024) { bmp.close(); return file; }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.85));
  return out && out.type === "image/webp" ? out : await new Promise<Blob>((r, j) => canvas.toBlob((b) => (b ? r(b) : j(new Error("could not process this image"))), "image/jpeg", 0.85));
}
/* uploads to Back4App (admin session) and returns the public URL */
export async function uploadImage(file: File): Promise<string> {
  if (!parseReady) throw new Error("Back4App is not configured");
  if (!IMAGE_TYPES.includes(file.type)) throw new Error("use a JPG, PNG, WebP or AVIF image");
  if (file.size > MAX_IMAGE_MB * 1024 * 1024) throw new Error(`that image is over ${MAX_IMAGE_MB} MB`);
  const blob = await shrink(file);
  const ext = blob.type === "image/webp" ? "webp" : blob.type === "image/jpeg" ? "jpg" : file.name.split(".").pop() || "img";
  const hash = await sha256Hex(await blob.arrayBuffer());
  const pf = new Parse.File(`img-${hash}.${ext}`, blob as File, blob.type);
  await pf.save();
  const url = pf.url();
  if (!url) throw new Error("upload finished without an address");
  return url;
}

/* ─── draft preview: the admin sees unpublished content on the real site ─── */
const PREVIEW_KEY = "portfolio-preview-draft";
export const isPreviewMode = () => typeof location !== "undefined" && new URLSearchParams(location.search).has("preview");
export function openPreview(draft: Portfolio, path = "") {
  try { localStorage.setItem(PREVIEW_KEY, JSON.stringify(draft)); } catch { throw new Error("this browser blocks storage, so a preview can't be opened"); }
  window.open(`${apiBase}/${path.replace(/^\//, "")}?preview=1`, "portfolio-preview");
}
function readPreview(): Portfolio | null {
  try {
    const d = JSON.parse(localStorage.getItem(PREVIEW_KEY) || "null");
    return isPortfolio(d) ? normalizePortfolio(d, d) : null;
  } catch {
    return null;
  }
}

export async function rebuildStoredResume(onEvent: (ev: BuildEvent) => void) {
  const { st } = await getLiveState();
  const url = st?.get("resumeUrl");
  if (!url) throw new Error("no uploaded resume found in Back4App yet");
  const res = await fetch(url);
  if (!res.ok) throw new Error("could not download stored resume");
  const blob = await res.blob();
  const file = new File([blob], st?.get("resumeName") || "resume.pdf", { type: blob.type || "application/pdf" });
  return publishResumeFile(file, onEvent, true);
}

export async function publishManualPortfolio(raw: unknown, onEvent: (ev: BuildEvent) => void, source = "studio edit") {
  const jobId = Math.random().toString(36).slice(2, 10);
  onEvent({ type: "build:start", jobId, source });
  try {
    const { currentDoc } = await getLiveState();
    onEvent({ type: "build:stage", jobId, stage: "validate", label: "Validating JSON", progress: 0.5 });
    const next = normalizePortfolio(raw, currentDoc);
    const d = diffPortfolio(currentDoc, next);
    onEvent({ type: "build:stage", jobId, stage: "publish", label: "Publishing", progress: 0.88 });
    const doc = await saveNewVersion(next, { source, engine: "manual", diff: d });
    onEvent({ type: "build:log", jobId, line: `version ${doc.meta.version} is live` });
    onEvent({ type: "build:done", jobId, version: doc.meta.version!, diff: d });
  } catch (err) {
    const msg = (err as Error).message;
    onEvent({ type: "build:log", jobId, line: `✕ ${msg}` });
    onEvent({ type: "build:error", jobId, error: msg });
  }
}

export async function restorePortfolioVersion(version: number, onEvent: (ev: BuildEvent) => void) {
  if (!parseReady) throw new Error("Back4App is not configured");
  const jobId = `restore-${version}`;
  onEvent({ type: "build:start", jobId, source: `version ${version}` });
  const { st, versions, currentDoc } = await getLiveState();
  const target = versions.find((v) => v.get("version") === version);
  const doc = target?.get("doc") as Portfolio | undefined;
  if (!doc) throw new Error(`version ${version} not found`);
  const d = diffPortfolio(currentDoc, doc);

  const stateObj = st || new Parse.Object("PortfolioState");
  stateObj.setACL(adminPublicReadAcl());
  stateObj.set({ key: "live", currentVersion: version, updatedAtIso: new Date().toISOString() });
  await stateObj.save();

  onEvent({ type: "build:log", jobId, line: `restored version ${version}` });
  onEvent({ type: "build:done", jobId, version, diff: d });
}
