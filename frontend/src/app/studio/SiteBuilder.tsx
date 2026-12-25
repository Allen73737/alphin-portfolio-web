/* ─── SITE BUILDER ────────────────────────────────────────────────────
   The admin arranges the site without code: section order and visibility,
   extra sections (cards / list / timeline), and standalone pages. Edits
   stay a draft until published; Preview shows the draft on the real site. */
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence, Reorder, useDragControls } from "motion/react";
import { normalizePortfolio, slug, VISUALS, SECTION_STYLES } from "../portfolio/validate";
import type { Portfolio, CustomSection, SectionItem, Page, L, SectionStyle } from "../portfolio/types";
import { VISUAL_IMG, imageSrc } from "../lib";

const BG = "'Bricolage Grotesque', sans-serif", MN = "'DM Mono', monospace";
const label: React.CSSProperties = { fontFamily: MN, fontSize: "12px", letterSpacing: "0.18em", color: "rgba(255,255,255,0.62)" };
const mono: React.CSSProperties = { fontFamily: MN, fontSize: "12px", letterSpacing: "0.12em" };
const btn = "border border-white/25 px-4 py-2.5 transition-colors hover:bg-white hover:text-black disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-white";
const field = "mt-1.5 block w-full border border-white/20 bg-black px-3 py-2.5 text-white outline-none transition-colors focus:border-white/70";
const ease = [0.22, 1, 0.36, 1] as const;

const BUILTIN_NAMES: Record<string, [string, string]> = {
  work: ["Projects", "the scrolling project cards"], lab: ["Kinematics lab", "interactive 3D arm (full mode only)"], statement: ["Statement", "the big quote interlude"],
  anatomy: ["Robot anatomy", "exploded 3D robot (full mode only)"], about: ["About", "summary, stats, languages, photo"], experience: ["Experience", "jobs and degrees"],
  skills: ["Skills", "skill radar and domains"], systems: ["Method", "the three working phases"], contact: ["Contact", "contact details and form"],
};
const STYLE_INFO: Record<SectionStyle, [string, string]> = {
  cards: ["Cards", "a grid of tilting cards, good for certificates and awards"],
  list: ["List", "clean rows, good for publications, courses, interests"],
  timeline: ["Timeline", "dated entries like Experience, good for volunteering"],
};
const emptyL = (): L => ({ en: "", de: "" });
const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 7)}`;
type Draft = Pick<Required<Portfolio>, "sections" | "pages" | "layout" | "projects">;
const draftOf = (doc: Portfolio): Draft => {
  const n = normalizePortfolio(doc, doc); // fills in the layout of versions made before the builder existed
  return structuredClone({ sections: n.sections!, pages: n.pages!, layout: n.layout!, projects: n.projects });
};

/* ── image upload ───────────────────────────────────────────────── */
type Uploads = { upload: (f: File) => Promise<string>; fail: (msg: string) => void };
const UploadCtx = createContext<Uploads>({ upload: () => Promise.reject(new Error("uploads unavailable")), fail: () => {} });
function ImageUpload({ onDone, children, className, style }: { onDone: (url: string) => void; children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  const { upload, fail } = useContext(UploadCtx);
  const [busy, setBusy] = useState(false);
  return (
    <motion.label whileTap={busy ? undefined : { scale: 0.96 }} className={`relative cursor-pointer overflow-hidden ${busy ? "pointer-events-none" : ""} ${className || ""}`} style={style} aria-busy={busy}>
      <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" disabled={busy}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          try { onDone(await upload(file)); } catch (err) { fail((err as Error).message); } finally { setBusy(false); }
        }} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={busy ? "busy" : "idle"} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="flex h-full items-center justify-center gap-2">
          {busy ? <><motion.span className="h-3 w-3 rounded-full border-2 border-current border-t-transparent" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: "linear" }} />UPLOADING</> : children}
        </motion.span>
      </AnimatePresence>
    </motion.label>
  );
}

/* ── projects: card images ──────────────────────────────────────── */
function ProjectsPanel({ draft, set }: { draft: Draft; set: (d: Draft) => void }) {
  const setImage = (id: string, image: string) => set({ ...draft, projects: draft.projects.map((p) => (p.id === id ? { ...p, image } : p)) });
  return (
    <div>
      <p className="mb-5 max-w-[70ch]" style={{ fontSize: "15.5px", lineHeight: 1.65, color: "rgba(255,255,255,0.75)" }}>
        Give a project card your own picture (JPG, PNG, WebP; large photos are resized automatically). Projects come from your resume; their pictures stay when you upload a new one.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {draft.projects.map((p) => (
          <motion.div key={p.id} layout className="border border-white/15 bg-[#0b0b0b]">
            <div className="relative aspect-[16/10] overflow-hidden">
              <AnimatePresence mode="wait">
                <motion.img key={p.image || p.visual} initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease }}
                  src={imageSrc(p.image || VISUAL_IMG[p.visual] || VISUAL_IMG.circuit, 640, 400)} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ filter: "saturate(0) brightness(0.55) contrast(1.1)" }} />
              </AnimatePresence>
              <span className="absolute left-3 top-3 border border-white/30 bg-black/60 px-2 py-1" style={{ ...mono, fontSize: "11.5px" }}>{p.image ? "YOUR IMAGE" : "THEME"}</span>
            </div>
            <div className="p-4">
              <div className="truncate" style={{ fontFamily: BG, fontWeight: 750, fontSize: "1.05rem" }}>{p.title.en}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                <ImageUpload onDone={(url) => setImage(p.id, url)} className={btn} style={mono}>{p.image ? "REPLACE" : "UPLOAD IMAGE"}</ImageUpload>
                {p.image && <motion.button type="button" whileTap={{ scale: 0.96 }} onClick={() => setImage(p.id, "")} className={btn} style={mono}>USE THEME</motion.button>}
              </div>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/* ── small controls ─────────────────────────────────────────────── */
function Toggle({ on, onChange, label: aria }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={aria} onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full border transition-colors duration-300 ${on ? "border-emerald-300/70 bg-emerald-300/25" : "border-white/25 bg-white/5"}`}>
      <motion.span layout transition={{ type: "spring", stiffness: 500, damping: 32 }} className={`absolute top-[3px] h-5 w-5 rounded-full ${on ? "right-[3px] bg-emerald-200" : "left-[3px] bg-white/60"}`} />
    </button>
  );
}
function LField({ name, value, onChange, area, max, placeholder }: { name: string; value: L; onChange: (v: L) => void; area?: number; max?: number; placeholder?: string }) {
  const Tag = (area ? "textarea" : "input") as "input";
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {(["en", "de"] as const).map((k) => (
        <label key={k} className="block" style={{ fontSize: "14px", color: "rgba(255,255,255,0.75)" }}>
          {name} <span style={{ ...mono, color: "rgba(255,255,255,0.45)" }}>{k === "en" ? "EN" : "DE · optional"}</span>
          <Tag {...(area ? { rows: area } : {})} maxLength={max} value={value[k]} placeholder={k === "de" ? value.en || placeholder : placeholder}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.value })}
            className={`${field} ${area ? "resize-y leading-relaxed" : ""}`} style={{ fontSize: "15px" }} />
        </label>
      ))}
    </div>
  );
}
/* two clicks to delete: the first arms the button for a few seconds */
function DeleteButton({ onConfirm, what }: { onConfirm: () => void; what: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const id = setTimeout(() => setArmed(false), 3500); return () => clearTimeout(id); }, [armed]);
  return (
    <motion.button type="button" whileTap={{ scale: 0.95 }} onClick={() => (armed ? onConfirm() : setArmed(true))} aria-label={armed ? `Confirm delete ${what}` : `Delete ${what}`}
      className={`px-3 py-2 transition-colors ${armed ? "bg-[#ff9e9e] text-black" : "border border-white/20 text-white/75 hover:border-[#ff9e9e] hover:text-[#ffb4b4]"}`} style={mono}>
      {armed ? "CONFIRM DELETE" : "DELETE"}
    </motion.button>
  );
}
function Grip({ controls }: { controls: ReturnType<typeof useDragControls> }) {
  return (
    <button type="button" aria-label="Drag to reorder" onPointerDown={(e) => controls.start(e)} className="flex h-9 w-7 shrink-0 cursor-grab touch-none items-center justify-center text-white/45 hover:text-white active:cursor-grabbing">
      <svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor">{[3, 9, 15].flatMap((y) => [<circle key={`a${y}`} cx="3" cy={y} r="1.6" />, <circle key={`b${y}`} cx="9" cy={y} r="1.6" />])}</svg>
    </button>
  );
}

/* ── layout ─────────────────────────────────────────────────────── */
function LayoutRow({ id, n, draft, set }: { id: string; n: number | null; draft: Draft; set: (d: Draft) => void }) {
  const controls = useDragControls();
  const custom = id.startsWith("custom:") ? draft.sections.find((s) => `custom:${s.id}` === id) : null;
  const [name, info] = custom ? [custom.title.en || "Untitled section", `extra section · ${STYLE_INFO[custom.style][0].toLowerCase()} · ${custom.items.length} ${custom.items.length === 1 ? "item" : "items"}${custom.source === "resume" ? " · from resume" : ""}`] : BUILTIN_NAMES[id];
  const hidden = draft.layout.hidden.includes(id);
  return (
    <Reorder.Item value={id} dragListener={false} dragControls={controls} layout transition={{ duration: 0.25, ease }}
      whileDrag={{ scale: 1.02, boxShadow: "0 18px 50px rgba(0,0,0,0.6)", zIndex: 5 }}
      className="relative flex items-center gap-3 border-b border-white/10 bg-[#0b0b0b] px-3 py-3.5">
      <Grip controls={controls} />
      <span className="w-8 shrink-0 text-right" style={{ fontFamily: MN, fontSize: "13px", color: hidden ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.7)" }}>{n === null ? "·" : String(n).padStart(2, "0")}</span>
      <motion.div animate={{ opacity: hidden ? 0.45 : 1 }} className="min-w-0 flex-1">
        <div className="truncate" style={{ fontFamily: BG, fontWeight: 750, fontSize: "1.1rem" }}>{name}</div>
        <div className="truncate" style={{ fontSize: "13.5px", color: "rgba(255,255,255,0.6)" }}>{info}</div>
      </motion.div>
      {custom && <span className="hidden shrink-0 border border-sky-300/40 px-2 py-1 text-sky-200 sm:inline" style={{ ...mono, fontSize: "11.5px" }}>EXTRA</span>}
      <Toggle on={!hidden} label={`Show ${name}`} onChange={(on) => set({ ...draft, layout: { ...draft.layout, hidden: on ? draft.layout.hidden.filter((x) => x !== id) : [...draft.layout.hidden, id] } })} />
    </Reorder.Item>
  );
}
function LayoutPanel({ draft, set }: { draft: Draft; set: (d: Draft) => void }) {
  let n = 0;
  const numbers = draft.layout.order.map((id) => (draft.layout.hidden.includes(id) || ["lab", "statement", "anatomy"].includes(id) ? null : ++n));
  const fixed = (t: string, s: string) => (
    <div className="flex items-center gap-3 border-b border-white/10 bg-white/[0.02] px-3 py-3.5 opacity-70">
      <span className="flex h-9 w-7 items-center justify-center text-white/30">⌁</span><span className="w-8" />
      <div><div style={{ fontFamily: BG, fontWeight: 750, fontSize: "1.1rem" }}>{t}</div><div style={{ fontSize: "13.5px", color: "rgba(255,255,255,0.6)" }}>{s}</div></div>
    </div>
  );
  return (
    <div>
      <p className="mb-5 max-w-[70ch]" style={{ fontSize: "15.5px", lineHeight: 1.65, color: "rgba(255,255,255,0.75)" }}>
        Drag sections by their handle to reorder, switch them on or off. Section numbers, the menu and the footer follow automatically.
      </p>
      <div className="border-t border-white/10">
        {fixed("Hero", "name, roles and the robot arm · always first")}
        <Reorder.Group axis="y" values={draft.layout.order} onReorder={(order) => set({ ...draft, layout: { ...draft.layout, order } })}>
          {draft.layout.order.map((id, i) => <LayoutRow key={id} id={id} n={numbers[i]} draft={draft} set={set} />)}
        </Reorder.Group>
        {fixed("Footer", "always last")}
      </div>
    </div>
  );
}

/* ── extra sections ─────────────────────────────────────────────── */
function ItemRow({ item, open, onOpen, onChange, onDelete }: { item: SectionItem; open: boolean; onOpen: () => void; onChange: (x: SectionItem) => void; onDelete: () => void }) {
  const controls = useDragControls();
  return (
    <Reorder.Item value={item} dragListener={false} dragControls={controls} layout transition={{ duration: 0.25, ease }} whileDrag={{ scale: 1.015, zIndex: 5, boxShadow: "0 16px 40px rgba(0,0,0,0.55)" }}
      initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="border-b border-white/10 bg-[#0b0b0b]">
      <div className="flex items-center gap-2 px-2 py-2.5">
        <Grip controls={controls} />
        <button type="button" onClick={onOpen} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <motion.span animate={{ rotate: open ? 90 : 0 }} className="text-white/50">›</motion.span>
          <span className="truncate" style={{ fontSize: "15.5px" }}>{item.title.en || <em className="text-white/45">Untitled item</em>}</span>
          {item.date.en && <span className="ml-auto shrink-0" style={{ ...mono, color: "rgba(255,255,255,0.55)" }}>{item.date.en}</span>}
        </button>
        <DeleteButton what={item.title.en || "item"} onConfirm={onDelete} />
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} className="overflow-hidden">
            <div className="space-y-4 px-4 pb-5 pt-1 md:pl-12">
              <LField name="Title" value={item.title} max={120} onChange={(title) => onChange({ ...item, title })} />
              <LField name="Issuer, place or subtitle" value={item.subtitle} max={120} onChange={(subtitle) => onChange({ ...item, subtitle })} />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block" style={{ fontSize: "14px", color: "rgba(255,255,255,0.75)" }}>Date <span style={{ ...mono, color: "rgba(255,255,255,0.45)" }}>e.g. 2024 or 03.23—NOW</span>
                  <input value={item.date.en} maxLength={30} onChange={(e) => onChange({ ...item, date: { en: e.target.value, de: e.target.value.replace(/NOW$/, "HEUTE") } })} className={field} style={{ fontSize: "15px" }} />
                </label>
                <label className="block" style={{ fontSize: "14px", color: "rgba(255,255,255,0.75)" }}>Link <span style={{ ...mono, color: "rgba(255,255,255,0.45)" }}>optional</span>
                  <input type="url" value={item.url} maxLength={300} placeholder="https://" onChange={(e) => onChange({ ...item, url: e.target.value })} className={field} style={{ fontSize: "15px" }} />
                </label>
              </div>
              <LField name="Description" value={item.desc} area={3} max={800} onChange={(desc) => onChange({ ...item, desc })} />
              <label className="block" style={{ fontSize: "14px", color: "rgba(255,255,255,0.75)" }}>Tags <span style={{ ...mono, color: "rgba(255,255,255,0.45)" }}>comma separated</span>
                <input value={item.tags.map((t) => t.en).join(", ")} onChange={(e) => onChange({ ...item, tags: e.target.value.split(",").map((t) => t.trimStart()).filter((t, i, a) => t || i === a.length - 1).slice(0, 8).map((t) => ({ en: t, de: t })) })} className={field} style={{ fontSize: "15px" }} />
              </label>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Reorder.Item>
  );
}
function SectionEditor({ sec, onChange, onDelete }: { sec: CustomSection; onChange: (s: CustomSection) => void; onDelete: () => void }) {
  const [openItem, setOpenItem] = useState("");
  const addItem = () => {
    const item: SectionItem = { id: uid("item"), title: emptyL(), subtitle: emptyL(), date: emptyL(), desc: emptyL(), url: "", tags: [] };
    onChange({ ...sec, items: [...sec.items, item] });
    setOpenItem(item.id);
  };
  return (
    <motion.div key={sec.id} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, ease }} className="space-y-6">
      {sec.source === "resume" && (
        <div className="border border-sky-300/30 bg-sky-300/5 p-4" style={{ fontSize: "14.5px", lineHeight: 1.6 }}>
          Made from your resume. Each upload refreshes its items; the title, subtitle and style you set here are kept. To stop that, remove the heading from your resume.
        </div>
      )}
      <LField name="Section title" value={sec.title} max={60} placeholder="Certifications" onChange={(title) => onChange({ ...sec, title })} />
      <LField name="Small label (top right)" value={sec.kicker} max={60} placeholder="Credentials" onChange={(kicker) => onChange({ ...sec, kicker })} />
      <div>
        <div className="mb-2" style={label}>STYLE</div>
        <div className="grid gap-2 sm:grid-cols-3">
          {SECTION_STYLES.map((st) => (
            <motion.button key={st} type="button" whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} onClick={() => onChange({ ...sec, style: st })} aria-pressed={sec.style === st}
              className={`relative border p-4 text-left transition-colors ${sec.style === st ? "border-white bg-white/[0.07]" : "border-white/20 hover:border-white/50"}`}>
              {/* tiny diagram of each style */}
              <div className="mb-3 flex h-10 gap-1">
                {st === "cards" && [0, 1, 2].map((i) => <span key={i} className="flex-1 border border-white/40" />)}
                {st === "list" && <div className="flex flex-1 flex-col justify-between">{[0, 1, 2].map((i) => <span key={i} className="h-px bg-white/50" />)}</div>}
                {st === "timeline" && <div className="flex flex-1 gap-2"><span className="w-3 border-r border-white/50" /><div className="flex flex-1 flex-col justify-around">{[0, 1].map((i) => <span key={i} className="h-1.5 w-3/4 bg-white/40" />)}</div></div>}
              </div>
              <div style={{ fontFamily: BG, fontWeight: 750, fontSize: "1.02rem" }}>{STYLE_INFO[st][0]}</div>
              <div style={{ fontSize: "13px", color: "rgba(255,255,255,0.6)", lineHeight: 1.45 }}>{STYLE_INFO[st][1]}</div>
              {sec.style === st && <motion.span layoutId="style-dot" className="absolute right-3 top-3 h-2.5 w-2.5 rounded-full bg-emerald-300" />}
            </motion.button>
          ))}
        </div>
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between"><span style={label}>ITEMS · {sec.items.length}</span><span style={{ fontSize: "13px", color: "rgba(255,255,255,0.5)" }}>drag to reorder</span></div>
        <div className="border-t border-white/10">
          <Reorder.Group axis="y" values={sec.items} onReorder={(items) => onChange({ ...sec, items })}>
            <AnimatePresence initial={false}>
              {sec.items.map((item) => (
                <ItemRow key={item.id} item={item} open={openItem === item.id} onOpen={() => setOpenItem(openItem === item.id ? "" : item.id)}
                  onChange={(x) => onChange({ ...sec, items: sec.items.map((y) => (y.id === x.id ? x : y)) })}
                  onDelete={() => onChange({ ...sec, items: sec.items.filter((y) => y.id !== item.id) })} />
              ))}
            </AnimatePresence>
          </Reorder.Group>
        </div>
        <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={addItem} className={`${btn} mt-3`} style={mono}>+ ADD ITEM</motion.button>
      </div>
      <div className="flex justify-end border-t border-white/10 pt-5"><DeleteButton what={`section ${sec.title.en}`} onConfirm={onDelete} /></div>
    </motion.div>
  );
}
function SectionsPanel({ draft, set }: { draft: Draft; set: (d: Draft) => void }) {
  const [sel, setSel] = useState(draft.sections[0]?.id || "");
  const sec = draft.sections.find((s) => s.id === sel);
  const add = () => {
    const s: CustomSection = { id: uid("section"), source: "admin", title: emptyL(), kicker: emptyL(), style: "cards", items: [] };
    const order = [...draft.layout.order];
    const at = order.indexOf("contact");
    order.splice(at < 0 ? order.length : at, 0, `custom:${s.id}`); // new sections land just before Contact
    set({ ...draft, sections: [...draft.sections, s], layout: { ...draft.layout, order } });
    setSel(s.id);
  };
  const remove = (id: string) => {
    set({ ...draft, sections: draft.sections.filter((s) => s.id !== id), layout: { order: draft.layout.order.filter((x) => x !== `custom:${id}`), hidden: draft.layout.hidden.filter((x) => x !== `custom:${id}`) } });
    setSel("");
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      <div>
        <div className="border-t border-white/10">
          {draft.sections.length === 0 && <p className="py-5" style={{ fontSize: "15px", lineHeight: 1.6, color: "rgba(255,255,255,0.65)" }}>No extra sections yet. Resume headings like Certifications, Awards or Publications become sections automatically; or add one here.</p>}
          {draft.sections.map((s) => (
            <motion.button key={s.id} layout type="button" onClick={() => setSel(s.id)} className={`relative block w-full border-b border-white/10 px-4 py-3.5 text-left transition-colors ${sel === s.id ? "bg-white/[0.08]" : "hover:bg-white/[0.04]"}`}>
              {sel === s.id && <motion.span layoutId="sec-bar" className="absolute inset-y-0 left-0 w-[3px] bg-white" />}
              <span className="block truncate" style={{ fontFamily: BG, fontWeight: 750, fontSize: "1.05rem" }}>{s.title.en || "Untitled section"}</span>
              <span style={{ fontSize: "13px", color: "rgba(255,255,255,0.6)" }}>{STYLE_INFO[s.style][0]} · {s.items.length} {s.items.length === 1 ? "item" : "items"}{s.source === "resume" ? " · from resume" : ""}{draft.layout.hidden.includes(`custom:${s.id}`) ? " · hidden" : ""}</span>
            </motion.button>
          ))}
        </div>
        <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={add} className="mt-3 w-full bg-white px-4 py-3 text-black" style={mono}>+ NEW SECTION</motion.button>
      </div>
      <div className="min-w-0">
        <AnimatePresence mode="wait">
          {sec ? <SectionEditor key={sec.id} sec={sec} onChange={(s) => set({ ...draft, sections: draft.sections.map((x) => (x.id === s.id ? s : x)) })} onDelete={() => remove(sec.id)} />
            : <motion.p key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-5" style={{ fontSize: "15px", color: "rgba(255,255,255,0.55)" }}>Choose a section to edit.</motion.p>}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ── pages ──────────────────────────────────────────────────────── */
function PageEditor({ page, projects, taken, onChange, onDelete, onPreview }: { page: Page; projects: Portfolio["projects"]; taken: string[]; onChange: (p: Page) => void; onDelete: () => void; onPreview: () => void }) {
  const clash = taken.includes(page.id);
  return (
    <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, ease }} className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <Toggle on={page.published} label="Published" onChange={(published) => onChange({ ...page, published })} />
        <span style={{ fontSize: "15px" }}>{page.published ? "Published: listed in the menu and footer" : "Draft: hidden from visitors"}</span>
        <button type="button" onClick={onPreview} className={`${btn} ml-auto`} style={mono}>PREVIEW PAGE ↗</button>
      </div>
      <LField name="Title" value={page.title} max={100} placeholder="Mobile manipulator for cleaning validation" onChange={(title) => onChange({ ...page, title })} />
      <label className="block" style={{ fontSize: "14px", color: "rgba(255,255,255,0.75)" }}>Address
        <div className="mt-1.5 flex items-stretch border border-white/20 focus-within:border-white/70">
          <span className="flex items-center bg-white/5 px-3" style={{ ...mono, color: "rgba(255,255,255,0.55)" }}>/p/</span>
          <input value={page.id} maxLength={60} onChange={(e) => onChange({ ...page, id: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+/, "") })} className="min-w-0 flex-1 bg-black px-3 py-2.5 outline-none" style={{ fontFamily: MN, fontSize: "14px" }} />
        </div>
        {clash && <span className="mt-1 block text-[#ffb4b4]" style={{ fontSize: "13.5px" }}>Another page already uses this address.</span>}
      </label>
      <LField name="Small label" value={page.kicker} max={60} placeholder="Case study" onChange={(kicker) => onChange({ ...page, kicker })} />
      <LField name="Summary (shown under the title)" value={page.summary} area={2} max={400} onChange={(summary) => onChange({ ...page, summary })} />
      <div>
        <LField name="Body" value={page.body} area={12} max={20000} onChange={(body) => onChange({ ...page, body })} />
        <p className="mt-2" style={{ fontSize: "13.5px", color: "rgba(255,255,255,0.55)", lineHeight: 1.6 }}>Leave an empty line between paragraphs. Start a line with <code style={{ fontFamily: MN }}>## </code> for a heading or <code style={{ fontFamily: MN }}>- </code> for a bullet.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block" style={{ fontSize: "14px", color: "rgba(255,255,255,0.75)" }}>Linked project <span style={{ ...mono, color: "rgba(255,255,255,0.45)" }}>adds a case-study button to its card</span>
          <select value={page.projectId} onChange={(e) => onChange({ ...page, projectId: e.target.value })} className={field} style={{ fontSize: "15px" }}>
            <option value="">None</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.title.en}</option>)}
          </select>
        </label>
        <div>
          <div style={{ fontSize: "14px", color: "rgba(255,255,255,0.75)" }}>Cover image</div>
          <div className="mt-1.5 grid grid-cols-5 gap-1.5">
            <ImageUpload onDone={(coverUrl) => onChange({ ...page, coverUrl })} className={`aspect-[4/3] border ${page.coverUrl ? "border-white" : "border-dashed border-white/35 hover:border-white/70"}`} style={{ ...mono, fontSize: "11px" }}>
              {page.coverUrl ? <img src={page.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover grayscale" /> : "UPLOAD"}
            </ImageUpload>
            {["", ...VISUALS].filter((v, i, a) => a.findIndex((x) => VISUAL_IMG[x] === VISUAL_IMG[v]) === i).map((v) => (
              <motion.button key={v || "none"} type="button" whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} onClick={() => onChange({ ...page, cover: v as Page["cover"], coverUrl: "" })} aria-label={v || "No cover"} aria-pressed={!page.coverUrl && page.cover === v}
                className={`relative aspect-[4/3] overflow-hidden border ${!page.coverUrl && page.cover === v ? "border-white" : "border-white/20"}`}>
                {v ? <img src={imageSrc(VISUAL_IMG[v], 160, 120)} alt="" className="h-full w-full object-cover grayscale" loading="lazy" /> : <span className="flex h-full items-center justify-center" style={{ ...mono, fontSize: "11px" }}>{page.projectId ? "project" : "none"}</span>}
                {!page.coverUrl && page.cover === v && <motion.span layoutId="cover-ring" className="absolute inset-0 ring-2 ring-inset ring-white" />}
              </motion.button>
            ))}
          </div>
        </div>
      </div>
      <div className="flex justify-end border-t border-white/10 pt-5"><DeleteButton what={`page ${page.title.en}`} onConfirm={onDelete} /></div>
    </motion.div>
  );
}
function PagesPanel({ draft, set, projects, onPreview }: { draft: Draft; set: (d: Draft) => void; projects: Portfolio["projects"]; onPreview: (path: string) => void }) {
  const [selIdx, setSelIdx] = useState(draft.pages.length ? 0 : -1);
  const page = draft.pages[selIdx];
  const add = () => {
    let n = draft.pages.length + 1;
    while (draft.pages.some((p) => p.id === `page-${n}`)) n++;
    set({ ...draft, pages: [...draft.pages, { id: `page-${n}`, title: emptyL(), kicker: emptyL(), summary: emptyL(), body: emptyL(), cover: "", projectId: "", published: false }] });
    setSelIdx(draft.pages.length);
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      <div>
        <div className="border-t border-white/10">
          {draft.pages.length === 0 && <p className="py-5" style={{ fontSize: "15px", lineHeight: 1.6, color: "rgba(255,255,255,0.65)" }}>No pages yet. Pages are good for case studies, a longer story, or anything that needs more room than a section.</p>}
          {draft.pages.map((p, i) => (
            <motion.button key={i} layout type="button" onClick={() => setSelIdx(i)} className={`relative block w-full border-b border-white/10 px-4 py-3.5 text-left transition-colors ${selIdx === i ? "bg-white/[0.08]" : "hover:bg-white/[0.04]"}`}>
              {selIdx === i && <motion.span layoutId="page-bar" className="absolute inset-y-0 left-0 w-[3px] bg-white" />}
              <span className="block truncate" style={{ fontFamily: BG, fontWeight: 750, fontSize: "1.05rem" }}>{p.title.en || "Untitled page"}</span>
              <span style={{ fontFamily: MN, fontSize: "12px", color: p.published ? "#9effc4" : "rgba(255,255,255,0.55)" }}>/p/{p.id} · {p.published ? "published" : "draft"}</span>
            </motion.button>
          ))}
        </div>
        <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={add} className="mt-3 w-full bg-white px-4 py-3 text-black" style={mono}>+ NEW PAGE</motion.button>
      </div>
      <div className="min-w-0">
        <AnimatePresence mode="wait">
          {page ? (
            <PageEditor key={selIdx} page={page} projects={projects} taken={draft.pages.filter((_, i) => i !== selIdx).map((p) => p.id)}
              onChange={(p) => set({ ...draft, pages: draft.pages.map((x, i) => (i === selIdx ? p : x)) })}
              onDelete={() => { set({ ...draft, pages: draft.pages.filter((_, i) => i !== selIdx) }); setSelIdx(-1); }}
              onPreview={() => onPreview(`p/${slug(page.id || page.title.en)}`)} />
          ) : <motion.p key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-5" style={{ fontSize: "15px", color: "rgba(255,255,255,0.55)" }}>Choose a page to edit.</motion.p>}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ── the builder ────────────────────────────────────────────────── */
export function SiteBuilder({ doc, busy, onPublish, onPreview, onUpload, onError }: { doc: Portfolio; busy: boolean; onPublish: (next: Portfolio) => Promise<void>; onPreview: (next: Portfolio, path?: string) => void; onUpload: (f: File) => Promise<string>; onError: (msg: string) => void }) {
  const base = useMemo(() => draftOf(doc), [doc]);
  const [draft, setDraft] = useState(base);
  const [panel, setPanel] = useState<"layout" | "sections" | "pages" | "projects">("layout");
  const uploads = useMemo(() => ({ upload: onUpload, fail: onError }), [onUpload, onError]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(base);
  // a new live version arrived and nothing is being edited: follow it
  useEffect(() => { if (!dirty) setDraft(base); }, [base]); // eslint-disable-line react-hooks/exhaustive-deps
  const duplicateAddress = new Set(draft.pages.map((p) => p.id)).size !== draft.pages.length;
  const full = (): Portfolio => ({ ...doc, ...draft, meta: undefined });

  return (
    <UploadCtx.Provider value={uploads}>
    <div className="mt-8 pb-28">
      <div className="relative mb-8 flex gap-1 overflow-x-auto border-b border-white/10">
        {(["layout", "sections", "pages", "projects"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setPanel(k)} aria-pressed={panel === k} className={`relative shrink-0 whitespace-nowrap px-3 py-3 transition-colors sm:px-5 ${panel === k ? "text-white" : "text-white/55 hover:text-white/85"}`} style={{ ...mono, fontSize: "12.5px" }}>
            {k === "layout" ? "LAYOUT" : k === "sections" ? `SECTIONS · ${draft.sections.length}` : k === "pages" ? `PAGES · ${draft.pages.length}` : `PROJECT IMAGES · ${draft.projects.length}`}
            {panel === k && <motion.span layoutId="builder-tab" className="absolute inset-x-0 -bottom-px h-[2px] bg-white" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={panel} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25, ease }}>
          {panel === "layout" && <LayoutPanel draft={draft} set={setDraft} />}
          {panel === "sections" && <SectionsPanel draft={draft} set={setDraft} />}
          {panel === "pages" && <PagesPanel draft={draft} set={setDraft} projects={doc.projects} onPreview={(path) => onPreview(full(), path)} />}
          {panel === "projects" && <ProjectsPanel draft={draft} set={setDraft} />}
        </motion.div>
      </AnimatePresence>

      {/* unpublished changes */}
      <AnimatePresence>
        {dirty && (
          <motion.div initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 90, opacity: 0 }} transition={{ type: "spring", stiffness: 320, damping: 30 }}
            className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-3xl flex-wrap items-center gap-3 border border-white/25 bg-[#0d0d0d] p-3 shadow-[0_20px_60px_rgba(0,0,0,0.7)] md:inset-x-6 md:p-4">
            <span className="flex items-center gap-2.5" style={{ fontSize: "15px" }}><span className="h-2 w-2 animate-pulse rounded-full bg-amber-300" />Unpublished changes</span>
            {duplicateAddress && <span className="text-[#ffb4b4]" style={{ fontSize: "13.5px" }}>Two pages share an address.</span>}
            <div className="ml-auto flex flex-wrap gap-2">
              <motion.button type="button" whileTap={{ scale: 0.96 }} onClick={() => setDraft(base)} className={btn} style={mono}>DISCARD</motion.button>
              <motion.button type="button" whileTap={{ scale: 0.96 }} onClick={() => onPreview(full())} className={btn} style={mono}>PREVIEW ↗</motion.button>
              <motion.button type="button" whileTap={{ scale: 0.96 }} disabled={busy || duplicateAddress} onClick={() => onPublish(full())} className="bg-white px-5 py-2.5 text-black disabled:opacity-40" style={mono}>
                {busy ? "PUBLISHING…" : "PUBLISH"}
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </UploadCtx.Provider>
  );
}
