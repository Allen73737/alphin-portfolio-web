/* ─── EXTRA SECTION ───────────────────────────────────────────────────
   Certifications, awards, publications, or any section the admin makes in
   the Studio. Three styles built from the site's own parts, so a new
   section looks and moves like the rest of the page.                    */
import { motion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { t } from "../i18n";
import { BG, MN, BODY, BRD, EXTRA_SECTIONS, sectionNo } from "../lib";
import { ChangeTag } from "./builder";
import { TypeBot, HUDFrame, CircuitBg, HexDotBg, GearDecor, useTilt } from "./fx";

type Section = (typeof EXTRA_SECTIONS)[number];
type Item = Section["items"][number];
const ease = [0.22, 1, 0.36, 1] as const;

function Tags({ tags }: { tags: string[] }) {
  if (!tags.length) return null;
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {tags.map((tag) => <span key={tag} className="border border-white/15 px-2.5 py-1" style={{ fontFamily: MN, fontSize: "12px", color: "rgba(255,255,255,0.7)", letterSpacing: "0.06em" }}>{tag}</span>)}
    </div>
  );
}
/* opens outside links in a new tab; items without a link stay plain */
function Linked({ url, children, className, style }: { url: string; children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return url
    ? <a href={url} target="_blank" rel="noreferrer noopener" data-cur="OPEN" className={className} style={{ ...style, textDecoration: "none", color: "inherit" }}>{children}</a>
    : <div className={className} style={style}>{children}</div>;
}

function Card({ sec, item, i }: { sec: string; item: Item; i: number }) {
  const tilt = useTilt(5);
  return (
    <motion.div initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: false, margin: "-8%" }} transition={{ delay: (i % 3) * 0.08, duration: 0.75, ease }}
      {...tilt.handlers} style={tilt.style} className="group relative">
      <Linked url={item.url} className="relative block h-full overflow-hidden border bg-[#0b0b0b] p-6 transition-colors duration-300 group-hover:border-white/35 md:p-7" style={{ borderColor: "rgba(255,255,255,0.13)" }}>
        <motion.div className="pointer-events-none absolute inset-0" style={{ background: tilt.glare }} />
        <div className="card-scan pointer-events-none absolute left-0 right-0 h-px opacity-0 group-hover:opacity-100" style={{ background: "linear-gradient(90deg,transparent,rgba(255,255,255,0.5),transparent)" }} />
        <div className="relative flex items-start justify-between gap-4">
          <span style={{ fontFamily: MN, fontSize: "12px", color: "rgba(255,255,255,0.6)", letterSpacing: "0.14em" }}>{item.date || String(i + 1).padStart(2, "0")}</span>
          <span className="flex items-center gap-2">
            <ChangeTag section="sections" id={`${sec}/${item.id}`} />
            {item.url && <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 transition-all duration-300 group-hover:rotate-45 group-hover:bg-white group-hover:text-black"><ArrowUpRight size={14} /></span>}
          </span>
        </div>
        <h3 className="relative mt-8 [overflow-wrap:anywhere]" style={{ fontFamily: BG, fontWeight: 850, fontSize: "clamp(1.35rem,2.1vw,1.8rem)", letterSpacing: "-0.03em", lineHeight: 1.05 }}>{item.title}</h3>
        {item.subtitle && <div className="relative mt-2" style={{ fontFamily: MN, fontSize: "13px", color: "rgba(255,255,255,0.66)", letterSpacing: "0.06em" }}>{item.subtitle}</div>}
        {item.desc && <p className="relative mt-4" style={{ fontFamily: BODY, fontSize: "16px", lineHeight: 1.7, color: "rgba(255,255,255,0.74)" }}>{item.desc}</p>}
        <Tags tags={item.tags} />
      </Linked>
    </motion.div>
  );
}

function Row({ sec, item, i }: { sec: string; item: Item; i: number }) {
  return (
    <motion.div initial={{ opacity: 0, x: -24 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: false, margin: "-8%" }} transition={{ delay: i * 0.05, duration: 0.65, ease }}>
      <Linked url={item.url} className="group grid gap-2 border-b py-6 transition-colors duration-300 hover:bg-white/[0.02] md:grid-cols-[1fr_auto] md:items-baseline md:gap-8 md:px-3" style={{ borderColor: BRD }}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
            <span className="[overflow-wrap:anywhere]" style={{ fontFamily: BG, fontWeight: 800, fontSize: "clamp(1.15rem,1.8vw,1.45rem)", letterSpacing: "-0.02em" }}>{item.title}</span>
            <ChangeTag section="sections" id={`${sec}/${item.id}`} />
          </div>
          {item.subtitle && <div className="mt-1.5" style={{ fontFamily: MN, fontSize: "13px", color: "rgba(255,255,255,0.64)", letterSpacing: "0.05em" }}>{item.subtitle}</div>}
          {item.desc && <p className="mt-3 max-w-[80ch]" style={{ fontFamily: BODY, fontSize: "16px", lineHeight: 1.7, color: "rgba(255,255,255,0.72)" }}>{item.desc}</p>}
          <Tags tags={item.tags} />
        </div>
        <span className="flex items-center gap-3" style={{ fontFamily: MN, fontSize: "13px", color: "rgba(255,255,255,0.6)", letterSpacing: "0.1em" }}>
          {item.date}
          {item.url && <ArrowUpRight size={15} className="transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />}
        </span>
      </Linked>
    </motion.div>
  );
}

/* the same rhythm as the Experience timeline */
function Entry({ sec, item, i }: { sec: string; item: Item; i: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 36 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: false, margin: "-12%" }} transition={{ delay: i * 0.09, duration: 0.82, ease }} className="grid border-b md:grid-cols-[minmax(170px,210px)_1fr]" style={{ borderColor: BRD }}>
      <div className="py-8 md:pr-10">
        <div style={{ fontFamily: BG, fontWeight: 900, fontSize: "clamp(1.2rem,1.9vw,1.75rem)", lineHeight: 1, color: "rgba(255,255,255,0.54)", letterSpacing: "-0.04em" }}>{item.date || "—"}</div>
      </div>
      <div className="relative border-t pb-8 md:border-l md:border-t-0 md:pl-12 md:pt-8" style={{ borderColor: BRD }}>
        <motion.span aria-hidden className="absolute -left-[5px] top-10 hidden h-[9px] w-[9px] rounded-full border border-white/60 bg-[#080808] md:block" initial={{ scale: 0 }} whileInView={{ scale: 1 }} viewport={{ once: false }} transition={{ delay: i * 0.09 + 0.25, type: "spring", stiffness: 300, damping: 15 }} />
        <div className="mb-4 flex flex-wrap items-baseline gap-4">
          <Linked url={item.url} className="[overflow-wrap:anywhere]" style={{ fontFamily: BG, fontWeight: 900, fontSize: "clamp(1.4rem,2.8vw,2.1rem)", letterSpacing: "-0.022em" }}>{item.title}{item.url && " ↗"}</Linked>
          {item.subtitle && <span style={{ fontFamily: MN, fontSize: "12.5px", color: "rgba(255,255,255,0.66)", letterSpacing: "0.1em", border: "1px solid rgba(255,255,255,0.16)", padding: "4px 10px", borderRadius: 99 }}>{item.subtitle}</span>}
          <ChangeTag section="sections" id={`${sec}/${item.id}`} />
        </div>
        {item.desc && <p style={{ fontFamily: BODY, fontSize: "16.5px", color: "rgba(255,255,255,0.76)", lineHeight: 1.75, maxWidth: "92ch" }}>{item.desc}</p>}
        <Tags tags={item.tags} />
      </div>
    </motion.div>
  );
}

export function CustomSection({ id }: { id: string }) {
  const sec = EXTRA_SECTIONS.find((s) => s.id === id);
  if (!sec) return null;
  const no = sectionNo(`custom:${id}`);
  const Item = sec.style === "list" ? Row : sec.style === "timeline" ? Entry : Card;
  return (
    <section id={`s-${sec.id}`} className="relative border-t px-5 py-20 md:px-14 md:py-32" style={{ borderColor: BRD }}>
      <CircuitBg opacity={0.03} />{sec.style === "cards" && <HexDotBg opacity={0.02} />}
      <HUDFrame />
      <GearDecor size={180} teeth={14} speed={36} opacity={0.04} x={Number(no) % 2 ? "88%" : "-3%"} y="10%" reverse={Number(no) % 2 === 0} />
      <div className="pointer-events-none absolute right-6 top-16 select-none" aria-hidden>
        <span style={{ fontFamily: BG, fontWeight: 900, fontSize: "clamp(7rem,18vw,15rem)", color: "rgba(255,255,255,0.03)", lineHeight: 1, letterSpacing: "-0.055em" }}>{no}</span>
      </div>
      <div className="relative mx-auto max-w-screen-xl">
        <div className="mb-12 flex flex-wrap items-baseline justify-between gap-4 border-b pb-6 md:mb-16 md:pb-7" style={{ borderColor: BRD }}>
          <div className="flex items-center gap-4">
            <TypeBot text={`${no} / ${sec.title.toUpperCase()}`} delay={0.1} speed={28} style={{ fontFamily: MN, fontSize: "12.5px", color: "rgba(255,255,255,0.68)", letterSpacing: "0.26em" }} />
            <ChangeTag section="sections" id={sec.id} />
          </div>
          {sec.kicker && <TypeBot text={sec.kicker.toUpperCase()} delay={0.4} speed={25} style={{ fontFamily: MN, fontSize: "12.5px", color: "rgba(255,255,255,0.6)", letterSpacing: "0.12em" }} />}
        </div>
        <motion.h2 initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: false }} transition={{ duration: 0.9, ease }} className="mb-12 md:mb-16 [overflow-wrap:anywhere]"
          style={{ fontFamily: BG, fontWeight: 900, fontSize: "clamp(2.3rem,6vw,5.4rem)", letterSpacing: "-0.05em", lineHeight: 0.9 }}>
          {sec.title}<span style={{ color: "rgba(255,255,255,0.35)" }}>.</span>
        </motion.h2>
        {sec.items.length === 0 && <p style={{ fontFamily: BODY, fontSize: "16px", color: "rgba(255,255,255,0.6)" }}>{t("Coming soon.", "Bald verfügbar.")}</p>}
        <div className={sec.style === "cards" ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : sec.style === "list" ? "border-t" : ""} style={{ borderColor: BRD }}>
          {sec.items.map((item, i) => <Item key={item.id} sec={sec.id} item={item} i={i} />)}
        </div>
      </div>
    </section>
  );
}
