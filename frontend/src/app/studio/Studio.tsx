/* ─── STUDIO ──────────────────────────────────────────────────────────
   Admin area: answer contact requests and chat with visitors (Inbox),
   and feed resumes, watch builds and manage versions (Resume).          */
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { api, subscribeBuilds, type BuildEvent, type Portfolio } from "../portfolio/store";
import { Inbox, useInbox } from "./Inbox";

const BG = "'Bricolage Grotesque', sans-serif", MN = "'DM Mono', monospace", BODY = "'Inter', system-ui, sans-serif";
type Health = { version: number; claude: string; claudeReady: boolean; watching: string; accepts: string[]; liveClients: number; uptime: number };
type Version = { version: number; builtAt: string; source: string; engine: string; summary: string[]; live: boolean };
type Job = { id: string; source: string; stage: string; progress: number; logs: string[]; status: "running" | "done" | "skip" | "error"; error?: string };

const label: React.CSSProperties = { fontFamily: MN, fontSize: "12px", letterSpacing: "0.2em", color: "rgba(255,255,255,0.6)" };
const btn = "border border-white/25 px-4 py-2.5 transition-colors hover:bg-white hover:text-black disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-white";

export default function Studio() {
  const [token, setToken] = useState(() => sessionStorage.getItem("studio-token") || "");
  const [auth, setAuth] = useState<{ admin: boolean; loginRequired?: boolean; hasPassword?: boolean; tokenRequired: boolean } | null>(null);
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [offline, setOffline] = useState(false);
  const [versions, setVersions] = useState<Version[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [drag, setDrag] = useState(false);
  const [editor, setEditor] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const [h, a] = await Promise.all([api<Health>("/health"), api<{ admin: boolean; loginRequired?: boolean; hasPassword?: boolean; tokenRequired: boolean }>("/auth", { token })]);
      setHealth(h); setAuth(a); setOffline(false);
      if (a.admin) setVersions(await api<Version[]>("/versions", { token }));
      else setVersions([]);
    } catch {
      setOffline(true);
    }
  }, [token]);
  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => subscribeBuilds((ev: BuildEvent) => {
    if (ev.type === "hello") return;
    if (ev.type === "build:start") return setJob({ id: ev.jobId, source: ev.source, stage: "ingest", progress: 0.02, logs: [], status: "running" });
    setJob((j) => {
      if (!j || j.id !== ev.jobId) return j;
      if (ev.type === "build:stage") return { ...j, stage: ev.label, progress: ev.progress };
      if (ev.type === "build:log") return { ...j, logs: [...j.logs, ev.line] };
      if (ev.type === "build:done") return { ...j, status: "done", progress: 1, stage: `v${ev.version} live` };
      if (ev.type === "build:skip") return { ...j, status: "skip", progress: 1, stage: ev.reason };
      if (ev.type === "build:error") return { ...j, status: "error", error: ev.error };
      return j;
    });
    if (ev.type === "build:done" || ev.type === "build:skip" || ev.type === "build:error") refresh();
  }), [refresh]);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" }); }, [job?.logs.length]);

  const flash = (tone: "ok" | "err", text: string) => { setNotice({ tone, text }); setTimeout(() => setNotice(null), 5000); };
  const call = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) flash("ok", ok); } catch (e) { flash("err", (e as Error).message); }
  };

  const upload = (file: File) => call(() => api("/resume", { method: "POST", body: file, token, headers: { "X-Filename": encodeURIComponent(file.name), "Content-Type": file.type || "application/octet-stream" } }), `${file.name} uploaded: building…`);
  const openEditor = async () => {
    const doc = await api<Portfolio>("/portfolio");
    const { meta, ...content } = doc;
    void meta;
    setEditor(JSON.stringify(content, null, 2));
    setEditorOpen(true);
  };
  const publishJson = () => {
    try { JSON.parse(editor); } catch (e) { return flash("err", `invalid JSON: ${(e as Error).message}`); }
    call(() => api("/portfolio", { method: "POST", body: editor, token, headers: { "Content-Type": "application/json" } }), "publishing…").then(() => setEditorOpen(false));
  };
  const saveToken = (v: string) => {
    setToken(v);
    if (v) sessionStorage.setItem("studio-token", v);
    else sessionStorage.removeItem("studio-token");
  };
  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    try {
      const res = await api<{ token: string; user: string }>("/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      saveToken(res.token);
      setPassword("");
      flash("ok", `signed in as ${res.user}`);
    } catch (err) {
      flash("err", (err as Error).message);
    } finally {
      setLoginBusy(false);
    }
  };
  const logout = async () => {
    try { await api("/logout", { method: "POST", token }); } catch { /* clear locally even if expired */ }
    saveToken("");
    setVersions([]);
    flash("ok", "signed out");
  };
  const viewVersionJson = async (v: number) => {
    const doc = await api<Portfolio>(`/versions/${v}`, { token });
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  const canWrite = !!auth?.admin;
  const [tab, setTab] = useState<"inbox" | "resume">("inbox");
  const inbox = useInbox(token, canWrite);
  useEffect(() => { document.title = `${inbox.attention ? `(${inbox.attention}) ` : ""}Studio · Portfolio`; }, [inbox.attention]);
  const pdfBlocked = !!health && !health.claudeReady;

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
            <a href={import.meta.env.BASE_URL} className={btn} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>OPEN SITE ↗</a>
            <a href={`${import.meta.env.BASE_URL}api/resume`} target="_blank" rel="noreferrer" className={btn} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>CURRENT RESUME</a>
            {canWrite && auth?.loginRequired && (
              <button onClick={logout} className={btn} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>SIGN OUT</button>
            )}
          </div>
        </div>

        {offline && (
          <div className="mt-8 border border-amber-300/40 bg-amber-300/5 p-6" style={{ fontSize: "16px", lineHeight: 1.7 }}>
            <strong>The backend is not running.</strong> Start it in a second terminal with <code style={{ fontFamily: MN }}>pnpm server</code>, then reload this page.
          </div>
        )}

        {/* admin login gate */}
        {auth && !canWrite && (
          <div className="mx-auto mt-14 max-w-md border border-white/15 bg-black/60 p-8">
            <div style={label}>ADMIN AUTHENTICATION</div>
            <h2 className="mt-3" style={{ fontFamily: BG, fontWeight: 800, fontSize: "2rem", letterSpacing: "-0.03em" }}>Sign in to Studio</h2>
            <p className="mt-2" style={{ fontSize: "14.5px", color: "rgba(255,255,255,0.65)", lineHeight: 1.6 }}>
              {auth.loginRequired
                ? "Sign in to manage visitor chat requests, upload resumes, and publish portfolio updates."
                : "Admin studio only opens on http://localhost unless ADMIN_PASS or ADMIN_TOKEN is set in backend/.env."}
            </p>
            {auth.loginRequired && (
              <form onSubmit={login} className="mt-6 flex flex-col gap-4">
                {auth.hasPassword && (
                  <label className="flex flex-col gap-1.5">
                    <span style={label}>USERNAME</span>
                    <input type="text" autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)}
                      className="border border-white/20 bg-black px-3.5 py-2.5 outline-none focus:border-white/70" style={{ fontFamily: MN, fontSize: "14px" }} />
                  </label>
                )}
                <label className="flex flex-col gap-1.5">
                  <span style={label}>{auth.hasPassword ? "PASSWORD" : "ADMIN TOKEN"}</span>
                  <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder={auth.hasPassword ? "••••••••" : "ADMIN_TOKEN"}
                    className="border border-white/20 bg-black px-3.5 py-2.5 outline-none focus:border-white/70" style={{ fontFamily: MN, fontSize: "14px" }} />
                </label>
                <button type="submit" disabled={loginBusy} className="mt-2 bg-white px-5 py-3 text-black transition-opacity hover:opacity-90 disabled:opacity-40" style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.18em", fontWeight: 600 }}>
                  {loginBusy ? "SIGNING IN…" : "SIGN IN →"}
                </button>
              </form>
            )}
          </div>
        )}

        {canWrite && <>
        {/* tabs */}
        <div className="mt-8 flex gap-2">
          {(["inbox", "resume"] as const).map((k) => (
            <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={`flex items-center gap-2.5 px-6 py-3 ${tab === k ? "bg-white text-black" : "border border-white/25 hover:border-white/60"}`} style={{ fontFamily: MN, fontSize: "13px", letterSpacing: "0.14em" }}>
              {k === "inbox" ? "INBOX & CHAT" : "RESUME & BUILD"}
              {k === "inbox" && inbox.attention > 0 && <span className="rounded-full bg-emerald-300 px-2 py-0.5 text-black" style={{ letterSpacing: 0 }}>{inbox.attention}</span>}
            </button>
          ))}
        </div>

        {/* status tiles */}
        {health && tab === "resume" && (
          <div className="mt-8 grid grid-cols-2 border-l border-t border-white/10 md:grid-cols-4">
            {[["LIVE VERSION", `v${health.version}`], ["ENGINE", health.claudeReady ? health.claude : "offline pdf + ocr"], ["WATCHED FOLDER", `${health.watching}/`], ["OPEN PAGES", String(health.liveClients)]].map(([k, v]) => (
              <div key={k} className="border-b border-r border-white/10 p-5">
                <div style={label}>{k}</div>
                <div className="mt-2 truncate" style={{ fontFamily: BG, fontWeight: 800, fontSize: "1.4rem" }}>{v}</div>
              </div>
            ))}
          </div>
        )}

        {tab === "inbox" && <Inbox inbox={inbox} token={token} onError={(text) => flash("err", text)} />}

        {tab === "resume" && <>
        {pdfBlocked && (
          <div className="mt-8 border border-amber-300/40 bg-amber-300/5 p-5" style={{ fontSize: "16px", lineHeight: 1.7 }}>
            <strong>Offline parser active (no AI key needed).</strong> PDF, TXT, Markdown and JSON files are all supported locally. Optionally set <code style={{ fontFamily: MN }}>ANTHROPIC_API_KEY=…</code> in <code style={{ fontFamily: MN }}>backend/.env</code> for AI extraction and German translation.
          </div>
        )}
        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.15fr]">
          {/* dropzone */}
          <div>
            <div className="mb-3" style={label}>01 · FEED A RESUME</div>
            <label
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f && canWrite) upload(f); }}
              className={`relative flex min-h-[280px] flex-col items-center justify-center gap-4 border-2 border-dashed p-8 text-center transition-colors ${canWrite ? "cursor-pointer" : "cursor-not-allowed opacity-50"} ${drag ? "border-white bg-white/[0.06]" : "border-white/20 hover:border-white/45"}`}>
              <input ref={fileRef} type="file" className="hidden" disabled={!canWrite} accept={(health?.accepts || [".pdf", ".txt", ".md", ".json"]).join(",")}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
              <motion.svg width="64" height="64" viewBox="0 0 64 64" fill="none" animate={drag ? { y: -6, scale: 1.08 } : { y: 0, scale: 1 }}>
                <rect x="14" y="6" width="36" height="48" stroke="white" strokeWidth="2" />
                <path d="M22 20h20M22 28h20M22 36h12" stroke="white" strokeWidth="2" />
                <path d="M32 62V44m0 0-7 7m7-7 7 7" stroke="white" strokeWidth="2" />
              </motion.svg>
              <div style={{ fontFamily: BG, fontWeight: 800, fontSize: "1.5rem", letterSpacing: "-0.02em" }}>Drop your resume here</div>
              <div style={{ fontSize: "15.5px", color: "rgba(255,255,255,0.7)", maxWidth: "42ch", lineHeight: 1.6 }}>
                PDF, TXT, Markdown or portfolio JSON. Every open page of the site watches it rebuild live. You can also save a file into <code style={{ fontFamily: MN }}>{health?.watching ?? "resume"}/</code>.
              </div>
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={btn} disabled={!canWrite} onClick={() => call(() => api("/rebuild", { method: "POST", token }), "rebuilding from the stored resume…")} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>REBUILD</button>
              <button className={btn} disabled={!canWrite} onClick={() => call(openEditor)} style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em" }}>EDIT JSON</button>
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
            {versions.map((v) => (
              <div key={v.version} className="grid gap-3 border-b border-white/10 py-5 md:grid-cols-[110px_1fr_auto] md:items-start">
                <div style={{ fontFamily: BG, fontWeight: 900, fontSize: "1.6rem" }}>v{v.version}</div>
                <div>
                  <div style={{ fontFamily: MN, fontSize: "13px", color: "rgba(255,255,255,0.7)", letterSpacing: "0.04em" }}>{new Date(v.builtAt).toLocaleString()} · {v.source} · {v.engine}</div>
                  {v.summary.length > 0 && (
                    <ul className="mt-2" style={{ fontFamily: MN, fontSize: "12.5px", lineHeight: 1.7 }}>
                      {v.summary.slice(0, 8).map((s) => <li key={s} style={{ color: s.startsWith("+") ? "#9effc4" : s.startsWith("-") ? "#ff9e9e" : "#ffe39e" }}>{s}</li>)}
                      {v.summary.length > 8 && <li style={{ color: "rgba(255,255,255,0.5)" }}>+{v.summary.length - 8} more</li>}
                    </ul>
                  )}
                </div>
                <div className="flex gap-2">
                  <button className={btn} onClick={() => call(() => viewVersionJson(v.version))} style={{ fontFamily: MN, fontSize: "12px", letterSpacing: "0.12em" }}>JSON</button>
                  {v.live ? <span className="border border-emerald-300/50 px-4 py-2.5 text-emerald-200" style={{ fontFamily: MN, fontSize: "12px", letterSpacing: "0.12em" }}>LIVE</span>
                    : <button className={btn} disabled={!canWrite} onClick={() => call(() => api(`/versions/${v.version}/restore`, { method: "POST", token }), `v${v.version} restored`)} style={{ fontFamily: MN, fontSize: "12px", letterSpacing: "0.12em" }}>RESTORE</button>}
                </div>
              </div>
            ))}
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
