/* ─── SELF-BUILD SEQUENCE ─────────────────────────────────────────────
   When the resume changes, the site assembles itself on screen: a robot
   arm places every section on a blueprint while the real build log from
   the backend streams beside it, then the blueprint deploys into the page. */
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { BG, MN, BODY, CONTENT_VERSION, getContent, changeOf } from "../lib";
import { t } from "../i18n";
import type { Portfolio, Diff } from "../portfolio/store";
import { parseReady } from "../portfolio/parseClient";

export type BuildRun = {
  id: string;
  mode: "live" | "replay";
  source: string;
  stage: string;
  progress: number;
  logs: string[];
  status: "running" | "done" | "skip" | "error";
  error?: string;
  version?: number;
  diff?: Diff;
  /* the new content, once fetched; the overlay deploys it when it lands */
  next?: Portfolio;
  /* replays: the content being replayed, known from the start */
  replayOf?: Portfolio;
};

const STAGES = [
  { key: "ingest", en: "INGEST", de: "EINLESEN" },
  { key: "extract", en: "EXTRACT", de: "EXTRAHIEREN" },
  { key: "validate", en: "VALIDATE", de: "PRÜFEN" },
  { key: "diff", en: "DIFF", de: "VERGLEICH" },
  { key: "publish", en: "DEPLOY", de: "DEPLOY" },
];

type Block = { key: string; label: string; span: number; mark: "new" | "updated" | null; tone?: "hero" | "light" };

function blocksFor(p: Portfolio, diff?: Diff): Block[] {
  const mark = (s: "projects" | "timeline" | "skills" | "sections" | "pages", id: string): Block["mark"] => {
    const c = diff?.[s];
    return c?.added.includes(id) ? "new" : c?.changed.includes(id) ? "updated" : null;
  };
  const tr = (v: { en: string; de: string }) => t(v.en, v.de || v.en);
  // the blueprint follows the admin's section order; hidden sections aren't drawn
  const order = (p.layout?.order.length ? p.layout.order : ["work", "about", "experience", "skills", "contact"]).filter((id) => !p.layout?.hidden.includes(id));
  const per: Record<string, () => Block[]> = {
    work: () => p.projects.map((x) => ({ key: `p-${x.id}`, label: tr(x.short).toUpperCase(), span: p.projects.length % 2 && x === p.projects[p.projects.length - 1] ? 6 : 3, mark: mark("projects", x.id) })),
    about: () => [{ key: "about", label: t("ABOUT", "ÜBER MICH"), span: 6, mark: diff?.about ? "updated" : null, tone: "light" }],
    experience: () => p.timeline.map((x) => ({ key: `t-${x.id}`, label: tr(x.org).split("·")[0].trim().toUpperCase(), span: 2, mark: mark("timeline", x.id) })),
    skills: () => p.skills.map((x) => ({ key: `s-${x.id}`, label: tr(x.label).toUpperCase(), span: Math.max(1, Math.floor(6 / p.skills.length)), mark: mark("skills", x.id) })),
    contact: () => [{ key: "contact", label: t("CONTACT", "KONTAKT"), span: 6, mark: null, tone: "light" }],
  };
  for (const s of p.sections || []) per[`custom:${s.id}`] = () => [{ key: `x-${s.id}`, label: tr(s.title).toUpperCase(), span: 6, mark: mark("sections", s.id) || (s.items.some((x) => mark("sections", `${s.id}/${x.id}`)) ? "updated" : null) }];
  const pages = (p.pages || []).filter((x) => x.published).map((x) => ({ key: `pg-${x.id}`, label: `/${x.id}`.toUpperCase(), span: 2, mark: mark("pages", x.id) }));
  return [
    { key: "hero", label: p.profile.name.toUpperCase(), span: 6, mark: diff?.profile || diff?.roles ? "updated" : null, tone: "hero" },
    ...order.flatMap((id) => per[id]?.() ?? []),
    ...pages,
  ];
}

/* two-link arm solved with inverse kinematics, eased toward its target every frame */
function useArm(panel: React.RefObject<HTMLDivElement | null>, target: { x: number; y: number } | null) {
  const svg = useRef<SVGSVGElement>(null);
  const pos = useRef({ x: 0, y: 0, init: false });
  const tgt = useRef(target);
  tgt.current = target;
  useEffect(() => {
    let raf = 0;
    const tick = (time: number) => {
      raf = requestAnimationFrame(tick);
      const el = panel.current, s = svg.current;
      if (!el || !s) return;
      const W = el.clientWidth, H = el.clientHeight;
      const base = { x: W * 0.5, y: H + 28 };
      const goal = tgt.current ?? { x: W * 0.5 + Math.sin(time / 900) * W * 0.18, y: H * 0.45 + Math.cos(time / 700) * 30 };
      if (!pos.current.init) pos.current = { ...goal, init: true };
      pos.current.x += (goal.x - pos.current.x) * 0.12;
      pos.current.y += (goal.y - pos.current.y) * 0.12;
      const L1 = H * 0.62, L2 = H * 0.55;
      let dx = pos.current.x - base.x, dy = pos.current.y - base.y;
      let d = Math.hypot(dx, dy);
      const maxD = L1 + L2 - 2;
      if (d > maxD) { dx *= maxD / d; dy *= maxD / d; d = maxD; }
      const a = Math.atan2(dy, dx);
      const cosE = Math.min(1, Math.max(-1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
      const shoulder = a - Math.acos(cosE); // elbow up
      const elbow = { x: base.x + Math.cos(shoulder) * L1, y: base.y + Math.sin(shoulder) * L1 };
      const tip = { x: base.x + dx, y: base.y + dy };
      const set = (id: string, attrs: Record<string, number>) => {
        const n = s.querySelector(`[data-k="${id}"]`);
        if (n) for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v.toFixed(1));
      };
      set("l1", { x1: base.x, y1: base.y, x2: elbow.x, y2: elbow.y });
      set("l1b", { x1: base.x, y1: base.y, x2: elbow.x, y2: elbow.y });
      set("l2", { x1: elbow.x, y1: elbow.y, x2: tip.x, y2: tip.y });
      set("l2b", { x1: elbow.x, y1: elbow.y, x2: tip.x, y2: tip.y });
      set("j0", { cx: base.x, cy: base.y });
      set("j1", { cx: elbow.x, cy: elbow.y });
      set("j2", { cx: tip.x, cy: tip.y });
      set("beam", { x1: tip.x, y1: tip.y, x2: tip.x, y2: tip.y + 26 });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [panel]);
  return svg;
}

export function SelfBuild({ run, onDeploy, onClose }: { run: BuildRun; onDeploy: () => void; onClose: () => void }) {
  const content = run.next ?? run.replayOf ?? getContent();
  const blocks = useMemo(() => blocksFor(content, run.diff), [content, run.diff]);
  const panel = useRef<HTMLDivElement>(null);
  const blockRefs = useRef<(HTMLDivElement | null)[]>([]);
  const logRef = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState(0);
  const [deploying, setDeploying] = useState(false);
  const [target, setTarget] = useState<{ x: number; y: number } | null>(null);

  // how far the blueprint should be: stage progress, plus one block per item Claude reports
  const itemLogs = run.logs.filter((l) => l.startsWith("  ")).length;
  const ready = run.status === "done" && !!run.next;
  const goal = ready ? blocks.length : Math.min(blocks.length - 1, Math.floor(run.progress * blocks.length * 0.6) + itemLogs);

  // place one block at a time so the arm visibly travels to each slot
  useEffect(() => {
    if (placed >= goal) return;
    const id = setTimeout(() => setPlaced((n) => n + 1), ready ? 130 : 260);
    return () => clearTimeout(id);
  }, [placed, goal, ready]);

  // aim the arm at the next slot
  useEffect(() => {
    const el = blockRefs.current[Math.min(placed, blocks.length - 1)], p = panel.current;
    if (!el || !p || placed >= blocks.length) return setTarget(null);
    const r = el.getBoundingClientRect(), pr = p.getBoundingClientRect();
    setTarget({ x: r.left - pr.left + r.width / 2, y: r.top - pr.top + r.height / 2 });
  }, [placed, blocks.length]);

  // all placed and content ready: deploy into the page
  useEffect(() => {
    if (!ready || placed < blocks.length || deploying) return;
    const id = setTimeout(() => { setDeploying(true); onDeploy(); }, 650);
    return () => clearTimeout(id);
  }, [ready, placed, blocks.length, deploying, onDeploy]);

  // skipped or failed builds explain themselves, then step aside
  useEffect(() => {
    if (run.status !== "skip" && run.status !== "error") return;
    const id = setTimeout(onClose, run.status === "error" ? 6000 : 2600);
    return () => clearTimeout(id);
  }, [run.status, onClose]);

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [run.logs.length]);

  const svg = useArm(panel, deploying ? null : target);
  const stageIdx = Math.max(0, STAGES.findIndex((s) => s.key === run.stage));
  const pct = ready ? 1 : run.status === "running" ? Math.max(0.04, run.progress) : run.progress;
  const from = CONTENT_VERSION, to = run.version;

  return (
    <motion.div className="fixed inset-0 z-[9998] flex flex-col overflow-hidden bg-[#050505] text-white"
      initial={{ clipPath: "inset(0 0 100% 0)" }} animate={{ clipPath: "inset(0 0 0% 0)" }} exit={{ clipPath: "inset(100% 0 0 0)" }}
      transition={{ duration: 0.75, ease: [0.76, 0, 0.24, 1] }} role="status" aria-live="polite" aria-label={t("Portfolio rebuilding from resume", "Portfolio wird aus dem Lebenslauf neu gebaut")}>
      {/* blueprint grid */}
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ backgroundImage: "linear-gradient(rgba(120,170,255,0.06) 1px,transparent 1px),linear-gradient(90deg,rgba(120,170,255,0.06) 1px,transparent 1px),linear-gradient(rgba(120,170,255,0.025) 1px,transparent 1px),linear-gradient(90deg,rgba(120,170,255,0.025) 1px,transparent 1px)", backgroundSize: "120px 120px,120px 120px,24px 24px,24px 24px" }} />
      <motion.div aria-hidden className="pointer-events-none absolute inset-x-0 h-px" style={{ background: "linear-gradient(90deg,transparent,rgba(160,200,255,0.6),transparent)", boxShadow: "0 0 18px rgba(160,200,255,0.5)" }}
        animate={{ top: ["0%", "100%"] }} transition={{ duration: 3.2, repeat: Infinity, ease: "linear" }} />

      {/* header: stages + progress */}
      <div className="relative z-[1] border-b border-white/10 px-5 pt-5 pb-4 md:px-10">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.24em", color: "rgba(255,255,255,0.75)" }}>
            {run.mode === "live" ? t("SELF-BUILD // RESUME CHANGE DETECTED", "SELBSTBAU // LEBENSLAUF GEÄNDERT") : t("SELF-BUILD // REPLAY", "SELBSTBAU // WIEDERHOLUNG")}
          </div>
          <div className="max-w-full truncate" style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.14em", color: "rgba(255,255,255,0.6)" }}>
            {run.source} · v{from}{to ? ` → v${to}` : " → …"}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-5 gap-1.5">
          {STAGES.map((s, i) => {
            const done = ready || i < stageIdx, active = !ready && i === stageIdx && run.status === "running";
            return (
              <div key={s.key} className="min-w-0">
                <div className="h-[3px] overflow-hidden bg-white/10">
                  <motion.div className="h-full bg-white" initial={{ width: "0%" }} animate={{ width: done ? "100%" : active ? "55%" : "0%" }} transition={{ duration: active ? 6 : 0.4, ease: "easeOut" }} />
                </div>
                {/* five labels share a phone's width: tighter tracking there, ellipsis if still too long */}
                <div className="mt-2 flex min-w-0 items-center gap-1.5 tracking-[0.04em] md:gap-2 md:tracking-[0.16em]" style={{ fontFamily: MN, fontSize: "11.5px", color: done || active ? "#fff" : "rgba(255,255,255,0.4)" }}>
                  {active && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" style={{ animation: "ledBlink .8s infinite" }} />}
                  <span className="truncate">{done && "✓ "}{t(s.en, s.de)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="relative z-[1] grid min-h-0 flex-1 grid-rows-[minmax(0,40%)_1fr] md:grid-cols-[minmax(320px,38%)_1fr] md:grid-rows-1">
        {/* console */}
        <div className="flex min-h-0 flex-col border-b border-white/10 md:border-b-0 md:border-r">
          <div className="flex items-center justify-between px-5 py-3 md:px-8" style={{ fontFamily: MN, fontSize: "11.5px", letterSpacing: "0.2em", color: "rgba(255,255,255,0.55)" }}>
            <span>{t("ASSEMBLY CONSOLE", "MONTAGEKONSOLE")}</span>
            <span>{Math.round(pct * 100)}%</span>
          </div>
          <div ref={logRef} data-lenis-prevent className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 md:px-8" style={{ fontFamily: MN, fontSize: "13px", lineHeight: 1.9 }}>
            {run.logs.map((line, i) => (
              <motion.div key={i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25 }}
                style={{ color: line.startsWith("+") ? "#9effc4" : line.startsWith("-") ? "#ff9e9e" : line.startsWith("~") ? "#ffe39e" : line.startsWith("✕") ? "#ff7a7a" : line.startsWith("  ") ? "rgba(200,220,255,0.85)" : "rgba(255,255,255,0.78)", whiteSpace: "pre-wrap" }}>
                <span style={{ color: "rgba(255,255,255,0.3)" }}>{String(i + 1).padStart(3, "0")} </span>{line}
              </motion.div>
            ))}
            {run.status === "running" && <span style={{ animation: "termBlink 1s steps(1) infinite" }}>▌</span>}
          </div>
        </div>

        {/* blueprint + arm */}
        <div className="relative min-h-0 p-5 md:p-10">
          <motion.div ref={panel} className="relative mx-auto h-full max-w-[760px]"
            animate={deploying ? { scale: 1.12, opacity: 0, filter: "blur(6px)" } : { scale: 1, opacity: 1, filter: "blur(0px)" }} transition={{ duration: 0.7, ease: [0.76, 0, 0.24, 1] }}>
            <div className="grid h-full grid-cols-6 content-start gap-2 overflow-hidden" style={{ gridAutoRows: "minmax(0,1fr)" }}>
              {blocks.map((b, i) => {
                const on = i < placed;
                return (
                  <div key={b.key} ref={(el) => { blockRefs.current[i] = el; }} className="relative min-h-[26px]" style={{ gridColumn: `span ${b.span}` }}>
                    <div className="absolute inset-0 border border-dashed" style={{ borderColor: "rgba(150,190,255,0.22)" }} />
                    <AnimatePresence>
                      {on && (
                        <motion.div className="absolute inset-0 flex items-center justify-between gap-2 overflow-hidden px-3"
                          initial={{ opacity: 0, scale: 0.7, y: -18 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ type: "spring", stiffness: 380, damping: 24 }}
                          style={{ background: b.tone === "light" ? "#eeeae3" : b.tone === "hero" ? "linear-gradient(120deg,#1a1a1a,#0c0c0c)" : "#111", border: `1px solid ${b.mark ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.18)"}`, color: b.tone === "light" ? "#0a0a0a" : "#fff" }}>
                          <motion.span aria-hidden className="absolute inset-0" initial={{ opacity: 0.9 }} animate={{ opacity: 0 }} transition={{ duration: 0.6 }} style={{ background: "rgba(200,225,255,0.6)" }} />
                          <span className="truncate" style={{ fontFamily: b.tone === "hero" ? BG : MN, fontWeight: b.tone === "hero" ? 900 : 400, fontSize: b.tone === "hero" ? "clamp(14px,2.2vw,26px)" : "11.5px", letterSpacing: b.tone === "hero" ? "-0.02em" : "0.12em" }}>{b.label}</span>
                          {b.mark && (
                            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.15, type: "spring" }} className="shrink-0 px-1.5"
                              style={{ fontFamily: MN, fontSize: "11.5px", letterSpacing: "0.14em", background: b.mark === "new" ? "#9effc4" : "#ffe39e", color: "#000" }}>
                              {b.mark === "new" ? t("NEW", "NEU") : t("UPD", "AKT")}
                            </motion.span>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
            <svg ref={svg} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
              <line data-k="l1b" stroke="#000" strokeWidth="20" strokeLinecap="round" />
              <line data-k="l1" stroke="#e8e8e8" strokeWidth="14" strokeLinecap="round" />
              <line data-k="l2b" stroke="#000" strokeWidth="15" strokeLinecap="round" />
              <line data-k="l2" stroke="#cfcfcf" strokeWidth="10" strokeLinecap="round" />
              <line data-k="beam" stroke="rgba(160,200,255,0.8)" strokeWidth="2" strokeDasharray="3 3" />
              <circle data-k="j0" r="22" fill="#151515" stroke="#e8e8e8" strokeWidth="3" />
              <circle data-k="j1" r="11" fill="#151515" stroke="#e8e8e8" strokeWidth="3" />
              <circle data-k="j2" r="7" fill="#fff" />
            </svg>
          </motion.div>
        </div>
      </div>

      {/* footer: result */}
      <div className="relative z-[1] flex min-h-[64px] flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-4 md:px-10">
        <AnimatePresence mode="wait">
          <motion.div key={run.status} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            style={{ fontFamily: BODY, fontSize: "16px", color: run.status === "error" ? "#ff9e9e" : "rgba(255,255,255,0.85)" }}>
            {run.status === "running" && t("Reading the resume and rebuilding every section…", "Lebenslauf wird gelesen, jede Sektion wird neu gebaut …")}
            {run.status === "done" && (run.diff?.summary?.length ? t(`${run.diff.summary.length} changes deployed`, `${run.diff.summary.length} Änderungen ausgeliefert`) : t("Rebuilt", "Neu gebaut"))}
            {run.status === "skip" && t("No changes in the resume: the site is already up to date.", "Keine Änderungen im Lebenslauf: Die Seite ist aktuell.")}
            {run.status === "error" && `${t("Build failed", "Build fehlgeschlagen")}: ${run.error}`}
          </motion.div>
        </AnimatePresence>
        {run.status !== "running" && !deploying && (
          <button onClick={onClose} className="border border-white/25 px-4 py-2 transition-colors hover:bg-white hover:text-black" style={{ fontFamily: MN, fontSize: "12px", letterSpacing: "0.16em" }}>
            {t("CLOSE", "SCHLIESSEN")}
          </button>
        )}
      </div>
    </motion.div>
  );
}

/* replay: the same sequence driven by the stored diff, for returning visitors and the badge */
export function replayRun(next: Portfolio, diff: Diff | undefined, fromVersion: number): BuildRun {
  return { id: `replay-${Date.now()}`, mode: "replay", source: next.meta?.source || "resume", stage: "ingest", progress: 0, logs: [`v${fromVersion} → v${next.meta?.version ?? "?"} · ${next.meta?.source ?? ""}`], status: "running", diff, version: next.meta?.version, replayOf: next };
}
/* scripted stages and log lines for a replay */
export function replayScript(next: Portfolio, diff?: Diff): { at: number; patch: (r: BuildRun) => BuildRun }[] {
  const add = (line: string) => (r: BuildRun) => ({ ...r, logs: [...r.logs, line] });
  const stage = (s: string, progress: number) => (r: BuildRun) => ({ ...r, stage: s, progress });
  const steps: { at: number; patch: (r: BuildRun) => BuildRun }[] = [
    { at: 150, patch: add(`engine ${next.meta?.engine ?? "seed"} · built ${next.meta?.builtAt ? new Date(next.meta.builtAt).toLocaleString() : "—"}`) },
    { at: 350, patch: stage("extract", 0.2) },
  ];
  let at = 450;
  for (const p of next.projects) steps.push({ at: (at += 110), patch: add(`  project · ${p.title.en}`) });
  for (const e of next.timeline) steps.push({ at: (at += 110), patch: add(`  entry · ${e.role.en}`) });
  for (const s of next.skills) steps.push({ at: (at += 90), patch: add(`  skill domain · ${s.label.en}`) });
  steps.push({ at: (at += 200), patch: stage("validate", 0.72) });
  steps.push({ at: (at += 250), patch: stage("diff", 0.84) });
  for (const line of diff?.summary?.length ? diff.summary : ["no differences recorded"]) steps.push({ at: (at += 120), patch: add(line) });
  steps.push({ at: (at += 300), patch: stage("publish", 0.94) });
  steps.push({ at: (at += 300), patch: (r) => ({ ...r, status: "done", next, progress: 1, logs: [...r.logs, `version ${next.meta?.version ?? "?"} live`] }) });
  return steps;
}

/* ─── badge: which resume version is on screen, live connection, replay ─ */
export function BuildBadge({ connected, source, onReplay, onOpenStudio }: { connected: boolean; source: string; onReplay: () => void; onOpenStudio: () => void }) {
  const [open, setOpen] = useState(false);
  const meta = getContent().meta;
  const ago = meta?.builtAt ? relTime(meta.builtAt) : null;
  const summary = meta && "diff" in meta ? ((meta as { diff?: Diff }).diff?.summary ?? []) : [];
  // phones: stay out of the hero's buttons until the visitor scrolls past it
  const [pastHero, setPastHero] = useState(false);
  useEffect(() => {
    let raf = 0;
    const check = () => { raf = 0; setPastHero(window.scrollY > window.innerHeight * 0.6); };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(check); };
    window.addEventListener("scroll", onScroll, { passive: true });
    check();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", onScroll); };
  }, []);
  return (
    <div className={`fixed bottom-4 left-4 z-[61] transition-opacity duration-300 lg:bottom-[78px] lg:left-6 ${pastHero || open ? "" : "max-lg:pointer-events-none max-lg:opacity-0"}`}>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: 10, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.97 }}
            className="absolute bottom-full left-0 mb-3 w-[min(340px,calc(100vw-32px))] border border-white/15 bg-[#0a0a0a]/95 p-5 backdrop-blur-xl">
            <div style={{ fontFamily: MN, fontSize: "11.5px", letterSpacing: "0.2em", color: "rgba(255,255,255,0.6)" }}>{t("BUILT FROM RESUME", "AUS DEM LEBENSLAUF GEBAUT")}</div>
            <div className="mt-2" style={{ fontFamily: BG, fontWeight: 850, fontSize: "1.35rem" }}>v{meta?.version ?? 0}{ago ? <span style={{ fontFamily: MN, fontWeight: 400, fontSize: "12.5px", color: "rgba(255,255,255,0.6)" }}> · {ago}</span> : null}</div>
            <div className="mt-1" style={{ fontFamily: BODY, fontSize: "14px", color: "rgba(255,255,255,0.7)" }}>{meta?.source ?? t("bundled content", "mitgelieferter Inhalt")}{meta?.engine ? ` · ${meta.engine}` : ""}</div>
            {summary.length > 0 && (
              <ul className="mt-4 max-h-40 space-y-1 overflow-y-auto" data-lenis-prevent style={{ fontFamily: MN, fontSize: "12px", lineHeight: 1.6, color: "rgba(255,255,255,0.75)" }}>
                {summary.slice(0, 12).map((s) => <li key={s}>{s}</li>)}
              </ul>
            )}
            <div className="mt-5 flex gap-2">
              <button onClick={() => { setOpen(false); onReplay(); }} className="flex-1 bg-white px-3 py-2.5 text-black" style={{ fontFamily: MN, fontSize: "12px", letterSpacing: "0.14em" }}>{t("REPLAY BUILD", "BUILD ABSPIELEN")}</button>
              {(source === "live" || connected || parseReady) && <button onClick={onOpenStudio} className="border border-white/25 px-3 py-2.5" style={{ fontFamily: MN, fontSize: "12px", letterSpacing: "0.14em" }}>STUDIO</button>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} data-cur="BUILD"
        className="flex items-center gap-2.5 rounded-full border border-white/15 bg-black/60 px-4 py-2.5 backdrop-blur-xl transition-colors hover:border-white/40"
        style={{ fontFamily: MN, fontSize: "11.5px", letterSpacing: "0.16em", color: "rgba(255,255,255,0.8)" }}>
        <span className="relative flex h-2 w-2">
          {connected && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-60" />}
          <span className={`relative inline-flex h-2 w-2 rounded-full ${connected ? "bg-emerald-300" : "bg-white/40"}`} />
        </span>
        v{meta?.version ?? 0} · {connected ? t("LIVE", "LIVE") : source === "bundled" ? t("STATIC", "STATISCH") : t("SNAPSHOT", "SNAPSHOT")}
      </button>
    </div>
  );
}

/* small "NEW" / "UPDATED" tag on items the latest build touched */
export function ChangeTag({ section, id, dark = true }: { section: "projects" | "timeline" | "skills" | "phases" | "sections" | "pages"; id: string; dark?: boolean }) {
  const c = changeOf(section, id);
  if (!c) return null;
  return (
    <motion.span initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 400, damping: 18, delay: 0.4 }}
      className="inline-flex items-center gap-1.5 px-2 py-1"
      style={{ fontFamily: MN, fontSize: "11.5px", letterSpacing: "0.16em", background: c === "new" ? "#9effc4" : "#ffe39e", color: "#000", border: dark ? "none" : "1px solid rgba(0,0,0,0.2)" }}>
      <span className="h-1.5 w-1.5 rounded-full bg-black" style={{ animation: "ledBlink 1.2s infinite" }} />
      {c === "new" ? t("NEW", "NEU") : t("UPDATED", "AKTUALISIERT")}
    </motion.span>
  );
}

function relTime(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 90) return t("just now", "gerade eben");
  if (s < 3600) return t(`${Math.round(s / 60)} min ago`, `vor ${Math.round(s / 60)} Min.`);
  if (s < 86400) return t(`${Math.round(s / 3600)} h ago`, `vor ${Math.round(s / 3600)} Std.`);
  return t(`${Math.round(s / 86400)} d ago`, `vor ${Math.round(s / 86400)} T.`);
}
