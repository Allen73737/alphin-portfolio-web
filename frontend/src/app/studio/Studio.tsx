/* ─── STUDIO ──────────────────────────────────────────────────────────
   Admin control room powered by Back4App (Parse Server):
   Username/Password login (Admin Role), Inbox & Chat, Browser PDF/OCR
   resume builder, and version history.                                  */
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { isUserInAdminRole, Parse, PARSE_APP_ID, parseReady } from "../portfolio/parseClient";
import {
  BUNDLED,
  getLiveState,
  publishManualPortfolio,
  prepareResumeFile,
  commitPrepared,
  openPreview,
  uploadImage,
  type Prepared,
  rebuildStoredResume,
  restorePortfolioVersion,
  type BuildEvent,
  type Portfolio,
} from "../portfolio/store";
import { Inbox, useInbox } from "./Inbox";
import { SiteBuilder } from "./SiteBuilder";
import defaultResumePdf from "@/imports/AlphinFrancis.pdf";

const BG = "'Bricolage Grotesque', sans-serif", MN = "'DM Mono', monospace", BODY = "'Inter', system-ui, sans-serif";
type Job = { id: string; source: string; stage: string; progress: number; logs: string[]; status: "running" | "done" | "skip" | "error"; error?: string };

const label: React.CSSProperties = { fontFamily: MN, fontSize: "12px", letterSpacing: "0.2em", color: "rgba(255,255,255,0.6)" };
const btn = "border border-white/25 px-4 py-2.5 transition-colors hover:bg-white hover:text-black disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-white";

export default function Studio() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [user, setUser] = useState<Parse.User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const [currentVersion, setCurrentVersion] = useState(0);
  const [resumeUrl, setResumeUrl] = useState("");
  const [versions, setVersions] = useState<any[]>([]);
  const [currentDoc, setCurrentDoc] = useState<Portfolio>(BUNDLED);

  const [tab, setTab] = useState<"inbox" | "resume" | "site">("inbox");
  // a parsed resume waiting for review: nothing is live until the admin publishes it
  const [pending, setPending] = useState<Prepared | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [drag, setDrag] = useState(false);
  const [editor, setEditor] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const flash = (tone: "ok" | "err", text: string) => {
    setNotice({ tone, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const refreshState = useCallback(async () => {
    if (!parseReady) return;
    try {
      const { st, versions: vList, currentDoc: doc } = await getLiveState();
      setCurrentVersion(Number(st?.get("currentVersion") || vList[0]?.get("version") || 0));
      setResumeUrl(String(st?.get("resumeUrl") || ""));
      setVersions(vList);
      setCurrentDoc(doc);
    } catch {
      /* initial empty Back4App class before first publish is fine */
    }
  }, []);

  const checkSession = useCallback(async () => {
    if (!parseReady) {
      setCheckingAuth(false);
      return;
    }
    setCheckingAuth(true);
    try {
      const cur = Parse.User.current() || null;
      setUser(cur);
      if (cur && !Parse.AnonymousUtils.isLinked(cur)) {
        const ok = await isUserInAdminRole(cur);
        setIsAdmin(ok);
        if (ok) await refreshState();
      } else {
        setIsAdmin(false);
      }
    } finally {
      setCheckingAuth(false);
    }
  }, [refreshState]);

  useEffect(() => { checkSession(); }, [checkSession]);

  const inbox = useInbox(isAdmin);
  useEffect(() => {
    document.title = `${inbox.attention ? `(${inbox.attention}) ` : ""}Studio · Portfolio`;
  }, [inbox.attention]);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [job?.logs.length]);

  const handleBuildEvent = (ev: BuildEvent) => {
    if (ev.type === "hello") return;
    if (ev.type === "build:start") {
      return setJob({ id: ev.jobId, source: ev.source, stage: "ingest", progress: 0.05, logs: [], status: "running" });
    }
    setJob((j) => {
      if (!j || j.id !== ev.jobId) return j;
      if (ev.type === "build:stage") return { ...j, stage: ev.label, progress: ev.progress };
      if (ev.type === "build:log") return { ...j, logs: [...j.logs, ev.line] };
      if (ev.type === "build:done") return { ...j, status: "done", progress: 1, stage: `v${ev.version} live` };
      if (ev.type === "build:skip") return { ...j, status: "skip", progress: 1, stage: ev.reason };
      if (ev.type === "build:error") return { ...j, status: "error", error: ev.error };
      return j;
    });
    if (ev.type === "build:done") refreshState();
  };

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    try {
      const loggedIn = await Parse.User.logIn(username.trim(), password);
      const ok = await isUserInAdminRole(loggedIn);
      if (!ok) {
        await Parse.User.logOut();
        setUser(null);
        setIsAdmin(false);
        flash("err", "This user is not in the Back4App 'Admin' Role.");
      } else {
        setUser(loggedIn);
        setIsAdmin(true);
        setPassword("");
        await refreshState();
        flash("ok", `signed in as ${loggedIn.getUsername()}`);
      }
    } catch (err) {
      flash("err", (err as Error).message || "invalid credentials");
    } finally {
      setAuthBusy(false);
    }
  };

  const signOut = async () => {
    await Parse.User.logOut();
    setUser(null);
    setIsAdmin(false);
    setVersions([]);
    flash("ok", "signed out");
  };

  const upload = async (file: File) => {
    flash("ok", `${file.name} selected: parsing in browser…`);
    setPending(null);
    const prep = await prepareResumeFile(file, handleBuildEvent);
    if (prep) {
      setPending(prep);
      setJob((j) => (j && j.id === prep.jobId ? { ...j, progress: 0.85, stage: "ready for review" } : j));
    }
  };
  const publishPending = async () => {
    if (!pending) return;
    const p = pending;
    setPending(null);
    await commitPrepared(p, handleBuildEvent);
  };
  const preview = (doc: Portfolio, path = "") => {
    try { openPreview({ ...doc, meta: undefined }, path); } catch (e) { flash("err", (e as Error).message); }
  };

  const openEditor = () => {
    const { meta, ...content } = currentDoc;
    void meta;
    setEditor(JSON.stringify(content, null, 2));
    setEditorOpen(true);
  };

  const publishJson = async () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(editor);
    } catch (e) {
      return flash("err", `invalid JSON: ${(e as Error).message}`);
    }
    await publishManualPortfolio(parsed, handleBuildEvent);
    setEditorOpen(false);
  };

  const viewVersionJson = (doc: unknown) => {
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const isNonAdminUser = Boolean(user && !Parse.AnonymousUtils.isLinked(user) && !isAdmin);

  return (
    <div className="min-h-screen bg-[#070707] text-white" style={{ fontFamily: BODY }}>
      <div aria-hidden className="pointer-events-none fixed inset-0" style={{ backgroundImage: "linear-gradient(rgba(120,170,255,0.05) 1px,transparent 1px),linear-gradient(90deg,rgba(120,170,255,0.05) 1px,transparent 1px)", backgroundSize: "96px 96px" }} />
      <div className="relative mx-auto max-w-screen-xl px-5 py-10 md:px-10 md:py-14">
        {/* header */}
        <div className="flex flex-wrap items-end justify-between gap-6 border-b border-white/10 pb-8">
          <div>
            <div style={label}>PORTFOLIO / STUDIO</div>
            <h1 className="mt-3" style={{ fontFamily: BG, fontWeight: 900, fontSize: "clamp(2.6rem,6vw,5rem)", letterSpacing: "-0.05em", lineHeight: 0.9 }}>Control<br />room.</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={import.meta.env.BASE_URL} onClick={() => { try { sessionStorage.setItem("portfolio-restore-scroll", "1"); } catch { /* storage blocked */ } }} className={btn} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>OPEN SITE ↗</a>
            <a href={resumeUrl || defaultResumePdf} target="_blank" rel="noreferrer" className={btn} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>CURRENT RESUME</a>
            {isAdmin && (
              <button onClick={signOut} className={btn} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>SIGN OUT</button>
            )}
          </div>
        </div>

        {!parseReady && (
          <div className="mx-auto mt-14 max-w-xl border border-amber-300/40 bg-amber-300/5 p-8">
            <div style={label}>BACK4APP SETUP NEEDED</div>
            <h2 className="mt-3" style={{ fontFamily: BG, fontWeight: 800, fontSize: "2rem", letterSpacing: "-0.03em" }}>Connect Back4App</h2>
            <p className="mt-3" style={{ fontSize: "15.5px", lineHeight: 1.7, color: "rgba(255,255,255,0.8)" }}>
              Add <code style={{ fontFamily: MN }}>VITE_PARSE_APP_ID</code> and <code style={{ fontFamily: MN }}>VITE_PARSE_JS_KEY</code> in <code style={{ fontFamily: MN }}>frontend/.env</code> (or Vercel/Cloudflare environment variables) and rebuild.
            </p>
          </div>
        )}

        {/* admin login gate */}
        {parseReady && !checkingAuth && !isAdmin && (
          <div className="mx-auto mt-14 max-w-md border border-white/15 bg-black/60 p-8">
            <div style={label}>ADMIN AUTHENTICATION</div>
            <h2 className="mt-3" style={{ fontFamily: BG, fontWeight: 800, fontSize: "2rem", letterSpacing: "-0.03em" }}>Sign in to Studio</h2>
            <p className="mt-2" style={{ fontSize: "14.5px", color: "rgba(255,255,255,0.65)", lineHeight: 1.6 }}>
              Sign in with your Back4App <code style={{ fontFamily: MN }}>Admin</code> user credentials to manage visitor chats, upload resumes, and publish updates.
            </p>

            {isNonAdminUser && (
              <div className="mt-4 border border-rose-400/40 bg-rose-400/10 p-3.5 text-sm text-rose-200">
                Signed in as <strong>{user?.getUsername()}</strong>, which does not belong to the <code style={{ fontFamily: MN }}>Admin</code> role.
              </div>
            )}

            <form onSubmit={signIn} className="mt-6 flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span style={label}>USERNAME</span>
                <input type="text" autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="admin"
                  className="border border-white/20 bg-black px-3.5 py-2.5 outline-none focus:border-white/70" style={{ fontFamily: MN, fontSize: "14px" }} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span style={label}>PASSWORD</span>
                <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••"
                  className="border border-white/20 bg-black px-3.5 py-2.5 outline-none focus:border-white/70" style={{ fontFamily: MN, fontSize: "14px" }} />
              </label>
              <button type="submit" disabled={authBusy} className="mt-2 bg-white px-5 py-3 text-black transition-opacity hover:opacity-90 disabled:opacity-40" style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.18em", fontWeight: 600 }}>
                {authBusy ? "SIGNING IN…" : "SIGN IN →"}
              </button>
            </form>
          </div>
        )}

        {isAdmin && <>
        {/* tabs */}
        <div className="mt-8 flex gap-2">
          {(["inbox", "resume", "site"] as const).map((k) => (
            <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={`flex items-center gap-2.5 px-6 py-3 ${tab === k ? "bg-white text-black" : "border border-white/25 hover:border-white/60"}`} style={{ fontFamily: MN, fontSize: "13px", letterSpacing: "0.14em" }}>
              {k === "inbox" ? "INBOX & CHAT" : k === "resume" ? "RESUME & BUILD" : "SITE BUILDER"}
              {k === "inbox" && inbox.attention > 0 && <span className="rounded-full bg-emerald-300 px-2 py-0.5 text-black" style={{ letterSpacing: 0 }}>{inbox.attention}</span>}
            </button>
          ))}
        </div>

        {/* status tiles */}
        {tab === "resume" && (
          <div className="mt-8 grid grid-cols-2 border-l border-t border-white/10 md:grid-cols-4">
            {[
              ["LIVE VERSION", currentVersion ? `v${currentVersion}` : "bundled"],
              ["ENGINE", "browser pdf + ocr"],
              ["BACKEND", `back4app (${PARSE_APP_ID.slice(0, 8)}…)`],
              ["SAVED VERSIONS", String(versions.length)],
            ].map(([k, v]) => (
              <div key={k} className="border-b border-r border-white/10 p-5">
                <div style={label}>{k}</div>
                <div className="mt-2 truncate" style={{ fontFamily: BG, fontWeight: 800, fontSize: "1.4rem" }}>{v}</div>
              </div>
            ))}
          </div>
        )}

        {tab === "inbox" && <Inbox inbox={inbox} onError={(text) => flash("err", text)} />}

        {tab === "site" && (
          <SiteBuilder doc={currentDoc} busy={job?.status === "running"} onPreview={preview} onUpload={uploadImage} onError={(text) => flash("err", text)}
            onPublish={async (next) => { await publishManualPortfolio(next, handleBuildEvent, "site builder"); flash("ok", "published: every open page is rebuilding"); }} />
        )}

        {tab === "resume" && <>
        <div className="mt-8 border border-emerald-300/30 bg-emerald-300/5 p-5" style={{ fontSize: "15.5px", lineHeight: 1.7 }}>
          <strong>100% Serverless Mode (Back4App + Browser PDF/OCR).</strong> PDF, scanned/image PDF (OCR), TXT, Markdown, and JSON resumes are parsed directly in your browser and saved to Back4App.
        </div>

        {/* review a parsed resume before it goes live */}
        <AnimatePresence>
          {pending && (
            <motion.div initial={{ opacity: 0, y: -12, height: 0 }} animate={{ opacity: 1, y: 0, height: "auto" }} exit={{ opacity: 0, y: -12, height: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
              <div className="mt-8 border border-amber-300/50 bg-amber-300/[0.06] p-5 md:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div style={label}>REVIEW BEFORE PUBLISHING</div>
                    <div className="mt-2" style={{ fontFamily: BG, fontWeight: 800, fontSize: "1.5rem", letterSpacing: "-0.02em" }}>{pending.file.name}</div>
                    <div className="mt-1" style={{ fontSize: "14.5px", color: "rgba(255,255,255,0.72)" }}>
                      {pending.next.projects.length} projects · {pending.next.timeline.length} timeline entries · {pending.next.skills.length} skill domains · {pending.next.sections?.length ?? 0} extra sections
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button className={btn} onClick={() => setPending(null)} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>DISCARD</button>
                    <button className={btn} onClick={() => preview(pending.next)} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>PREVIEW ON SITE ↗</button>
                    <motion.button whileTap={{ scale: 0.96 }} onClick={publishPending} className="bg-white px-5 py-2.5 text-black" style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>PUBLISH</motion.button>
                  </div>
                </div>
                <ul className="mt-4 max-h-56 overflow-y-auto border-t border-white/10 pt-3" style={{ fontFamily: MN, fontSize: "12.5px", lineHeight: 1.75 }}>
                  {pending.diff.summary.map((l) => <li key={l} style={{ color: l.startsWith("+") ? "#9effc4" : l.startsWith("-") ? "#ff9e9e" : "#ffe39e" }}>{l}</li>)}
                </ul>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.15fr]">
          {/* dropzone */}
          <div>
            <div className="mb-3" style={label}>01 · FEED A RESUME</div>
            <label
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) upload(f); }}
              className={`relative flex min-h-[280px] cursor-pointer flex-col items-center justify-center gap-4 border-2 border-dashed p-8 text-center transition-colors ${drag ? "border-white bg-white/[0.06]" : "border-white/20 hover:border-white/45"}`}>
              <input ref={fileRef} type="file" className="hidden" accept=".pdf,.txt,.md,.markdown,.json"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
              <motion.svg width="64" height="64" viewBox="0 0 64 64" fill="none" animate={drag ? { y: -6, scale: 1.08 } : { y: 0, scale: 1 }}>
                <rect x="14" y="6" width="36" height="48" stroke="white" strokeWidth="2" />
                <path d="M22 20h20M22 28h20M22 36h12" stroke="white" strokeWidth="2" />
                <path d="M32 62V44m0 0-7 7m7-7 7 7" stroke="white" strokeWidth="2" />
              </motion.svg>
              <div style={{ fontFamily: BG, fontWeight: 800, fontSize: "1.5rem", letterSpacing: "-0.02em" }}>Drop your resume here</div>
              <div style={{ fontSize: "15.5px", color: "rgba(255,255,255,0.7)", maxWidth: "42ch", lineHeight: 1.6 }}>
                PDF (text or scanned), TXT, Markdown, or portfolio JSON. Saved and synced via Back4App.
              </div>
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={btn} disabled={!resumeUrl} onClick={() => rebuildStoredResume(handleBuildEvent).catch((e) => flash("err", (e as Error).message))} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>REBUILD</button>
              <button className={btn} onClick={openEditor} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>EDIT JSON</button>
            </div>
          </div>

          {/* live build */}
          <div className="flex min-h-[340px] flex-col border border-white/12 bg-black/50">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
              <span style={label}>02 · BUILD STREAM</span>
              <span style={{ ...label, color: job?.status === "error" ? "#ff9e9e" : job?.status === "done" ? "#9effc4" : "rgba(255,255,255,0.6)" }}>{job ? (job.status === "error" ? "FAILED" : job.stage.toUpperCase()) : "IDLE"}</span>
            </div>
            <div className="h-[3px] bg-white/10"><motion.div className="h-full" animate={{ width: `${(job?.progress ?? 0) * 100}%` }} style={{ background: job?.status === "error" ? "#ff7a7a" : "#fff" }} /></div>
            <div ref={logRef} className="max-h-[420px] min-h-0 flex-1 overflow-y-auto p-5" style={{ fontFamily: MN, fontSize: "13px", lineHeight: 1.85 }}>
              {!job && <div style={{ color: "rgba(255,255,255,0.5)" }}>Waiting for a resume…</div>}
              {job?.logs.map((l, i) => (
                <div key={i} style={{ color: l.startsWith("+") ? "#9effc4" : l.startsWith("-") ? "#ff9e9e" : l.startsWith("~") ? "#ffe39e" : l.startsWith("✕") ? "#ff7a7a" : "rgba(255,255,255,0.8)", whiteSpace: "pre-wrap" }}>{l}</div>
              ))}
              {job?.status === "running" && <span style={{ animation: "studioBlink 1s steps(1) infinite" }}>▌</span>}
            </div>
          </div>
        </div>

        {/* versions */}
        <div className="mt-12">
          <div className="mb-3" style={label}>03 · VERSIONS</div>
          <div className="border-t border-white/10">
            {versions.length === 0 && (
              <div className="py-6 text-sm text-white/60">No published versions in Back4App yet. Currently serving the bundled default. Drop a resume above to publish v1!</div>
            )}
            {versions.map((v) => {
              const ver = Number(v.get("version") || 0);
              const builtAt = String(v.get("builtAt") || "");
              const source = String(v.get("source") || "");
              const engine = String(v.get("engine") || "");
              const doc = v.get("doc");
              const live = ver === currentVersion;
              const summary: string[] = v.get("summary") || doc?.meta?.diff?.summary || [];
              return (
                <div key={v.id || ver} className="grid gap-3 border-b border-white/10 py-5 md:grid-cols-[110px_1fr_auto] md:items-start">
                  <div style={{ fontFamily: BG, fontWeight: 900, fontSize: "1.6rem" }}>v{ver}</div>
                  <div>
                    <div style={{ fontFamily: MN, fontSize: "13px", color: "rgba(255,255,255,0.7)", letterSpacing: "0.04em" }}>{builtAt ? new Date(builtAt).toLocaleString() : ""} · {source} · {engine}</div>
                    {summary.length > 0 && (
                      <ul className="mt-2" style={{ fontFamily: MN, fontSize: "12.5px", lineHeight: 1.7 }}>
                        {summary.slice(0, 8).map((s) => <li key={s} style={{ color: s.startsWith("+") ? "#9effc4" : s.startsWith("-") ? "#ff9e9e" : "#ffe39e" }}>{s}</li>)}
                        {summary.length > 8 && <li style={{ color: "rgba(255,255,255,0.5)" }}>+{summary.length - 8} more</li>}
                      </ul>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button className={btn} onClick={() => viewVersionJson(doc)} style={{ fontFamily: MN, fontSize: "12px", letterSpacing: "0.12em" }}>JSON</button>
                    {live ? <span className="border border-emerald-300/50 px-4 py-2.5 text-emerald-200" style={{ fontFamily: MN, fontSize: "12px", letterSpacing: "0.12em" }}>LIVE</span>
                      : <button className={btn} onClick={() => restorePortfolioVersion(ver, handleBuildEvent).then(() => flash("ok", `v${ver} restored`)).catch((e) => flash("err", (e as Error).message))} style={{ fontFamily: MN, fontSize: "12px", letterSpacing: "0.12em" }}>RESTORE</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        </>}
        </>}
      </div>

      {/* JSON editor */}
      <AnimatePresence>
        {editorOpen && (
          <motion.div className="fixed inset-0 z-50 flex flex-col bg-[#070707]" initial={{ clipPath: "inset(0 0 100% 0)" }} animate={{ clipPath: "inset(0 0 0% 0)" }} exit={{ clipPath: "inset(100% 0 0 0)" }} transition={{ duration: 0.5, ease: [0.76, 0, 0.24, 1] }}>
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 md:px-10">
              <span style={label}>PORTFOLIO JSON · validated before publishing</span>
              <div className="flex gap-2">
                <button className={btn} onClick={() => setEditorOpen(false)} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>CANCEL</button>
                <button className="bg-white px-5 py-2.5 text-black" onClick={publishJson} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>PUBLISH</button>
              </div>
            </div>
            <textarea value={editor} onChange={(e) => setEditor(e.target.value)} spellCheck={false} className="flex-1 resize-none bg-transparent p-5 outline-none md:p-10" style={{ fontFamily: MN, fontSize: "13.5px", lineHeight: 1.7, color: "rgba(255,255,255,0.88)" }} />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {notice && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} role="status"
            className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 border px-5 py-3" style={{ fontSize: "15px", background: "#0b0b0b", borderColor: notice.tone === "err" ? "#ff7a7a" : "rgba(255,255,255,0.3)", color: notice.tone === "err" ? "#ffb4b4" : "#fff" }}>
            {notice.text}
          </motion.div>
        )}
      </AnimatePresence>
      <style>{"@keyframes studioBlink{0%,100%{opacity:1}50%{opacity:0}}"}</style>
    </div>
  );
}
