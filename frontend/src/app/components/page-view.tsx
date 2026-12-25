/* ─── PAGE ────────────────────────────────────────────────────────────
   A standalone page written in the Studio (a case study, a story…), at
   /p/<id>. Same type, motion and chrome as the home page.               */
import { motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { ArrowUpRight } from "lucide-react";
import { t } from "../i18n";
import { BG, MN, BODY, BRD, PAGES, PROJECTS, pageHref } from "../lib";
import { TypeBot, HUDFrame, CircuitBg, HexDotBg, GearDecor, WordReveal, ScanReveal } from "./fx";

const ease = [0.22, 1, 0.36, 1] as const;

/* blank line = paragraph, "## " = heading, "- " = bullet list; text only, nothing is parsed as HTML */
type Block = { kind: "h" | "p" | "ul"; lines: string[] };
export function bodyBlocks(body: string): Block[] {
  const out: Block[] = [];
  for (const chunk of body.split(/\n\s*\n/)) {
    let cur = null as Block | null; // a blank line always starts a new block
    for (const line of chunk.split("\n").map((l) => l.trim()).filter(Boolean)) {
      if (/^#{1,3}\s+/.test(line)) { out.push({ kind: "h", lines: [line.replace(/^#{1,3}\s+/, "")] }); cur = null; continue; }
      const kind = /^[-*•]\s+/.test(line) ? "ul" : "p";
      if (cur?.kind !== kind) out.push((cur = { kind, lines: [] }));
      cur.lines.push(kind === "ul" ? line.replace(/^[-*•]\s+/, "") : line);
    }
  }
  return out;
}

export function PageView({ id }: { id: string }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const coverY = useTransform(scrollYProgress, [0, 1], [0, 120]);
  const idx = PAGES.findIndex((p) => p.id === id);
  const page = PAGES[idx];

  if (!page) {
    return (
      <section className="relative flex min-h-[100svh] items-center px-5 md:px-14" style={{ borderColor: BRD }}>
        <CircuitBg opacity={0.04} /><HUDFrame />
        <div className="relative">
          <TypeBot text={t("404 / PAGE NOT FOUND", "404 / SEITE NICHT GEFUNDEN")} speed={26} style={{ fontFamily: MN, fontSize: "12.5px", color: "rgba(255,255,255,0.7)", letterSpacing: "0.24em" }} />
          <h1 className="mt-6" style={{ fontFamily: BG, fontWeight: 900, fontSize: "clamp(2.6rem,9vw,8rem)", letterSpacing: "-0.055em", lineHeight: 0.86 }}>
            <WordReveal text={t("This page moved", "Diese Seite ist")} /><br /><WordReveal text={t("or never existed.", "nicht (mehr) da.")} delay={0.15} color="rgba(255,255,255,0.45)" />
          </h1>
          <a href="#work" className="mt-10 inline-flex items-center gap-3 rounded-full bg-white px-7 py-4 text-black" style={{ fontFamily: BG, fontWeight: 800, fontSize: "1.05rem", textDecoration: "none" }}>{t("Back to the portfolio", "Zurück zum Portfolio")} <ArrowUpRight size={17} /></a>
        </div>
      </section>
    );
  }

  const project = PROJECTS.find((p) => p.id === page.projectId);
  const cover = page.img || project?.img;
  const prev = PAGES[idx - 1], next = PAGES[idx + 1];
  const blocks = bodyBlocks(page.body);
  return (
    <article>
      <section ref={ref} className="relative overflow-hidden px-5 pb-16 pt-32 md:px-14 md:pb-24 md:pt-40">
        <CircuitBg opacity={0.035} /><HexDotBg opacity={0.02} />
        <HUDFrame />
        <GearDecor size={260} teeth={20} speed={44} opacity={0.04} x="78%" y="6%" />
        <div className="relative mx-auto max-w-screen-xl">
          <motion.a href="#work" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3, duration: 0.6, ease }} className="group inline-flex items-center gap-2" style={{ fontFamily: MN, fontSize: "12.5px", color: "rgba(255,255,255,0.7)", letterSpacing: "0.18em", textDecoration: "none" }}>
            <span className="transition-transform duration-300 group-hover:-translate-x-1">←</span> {t("PORTFOLIO", "PORTFOLIO")}
          </motion.a>
          <div className="mt-10">
            <TypeBot text={(page.kicker || (project ? t("CASE STUDY", "FALLSTUDIE") : t("PAGE", "SEITE"))).toUpperCase()} delay={0.4} speed={26} style={{ fontFamily: MN, fontSize: "12.5px", color: "rgba(255,255,255,0.68)", letterSpacing: "0.26em" }} />
          </div>
          <h1 className="mt-6 max-w-[16ch] [overflow-wrap:anywhere]" style={{ fontFamily: BG, fontWeight: 900, fontSize: "clamp(2.5rem,8vw,7.5rem)", letterSpacing: "-0.055em", lineHeight: 0.88 }}>
            <WordReveal text={page.title} delay={0.5} stagger={0.06} />
          </h1>
          {page.summary && (
            <motion.p initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, duration: 0.9, ease }} className="mt-8 max-w-[56ch]"
              style={{ fontFamily: BG, fontWeight: 600, fontSize: "clamp(1.15rem,2vw,1.55rem)", letterSpacing: "-0.015em", lineHeight: 1.5, color: "rgba(255,255,255,0.86)" }}>{page.summary}</motion.p>
          )}
          {project && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1, duration: 0.8 }} className="mt-10 grid grid-cols-2 border-l border-t md:grid-cols-4" style={{ borderColor: BRD }}>
              {[[t("PROJECT", "PROJEKT"), project.title], [t("TYPE", "ART"), project.type], [t("STACK", "TECHNIK"), project.spec], [t("STATUS", "STATUS"), project.year]].map(([k, v]) => (
                <div key={k} className="border-b border-r px-5 py-5" style={{ borderColor: BRD }}>
                  <div style={{ fontFamily: MN, fontSize: "11.5px", color: "rgba(255,255,255,0.6)", letterSpacing: "0.18em" }}>{k}</div>
                  <div className="mt-2 [overflow-wrap:anywhere]" style={{ fontFamily: BODY, fontWeight: 500, fontSize: "15.5px" }}>{v}</div>
                </div>
              ))}
            </motion.div>
          )}
        </div>
      </section>

      {cover && (
        <div className="relative px-5 md:px-14">
          <ScanReveal className="relative mx-auto max-w-screen-xl overflow-hidden border" style={{ height: "clamp(240px,48vw,620px)", borderColor: BRD }}>
            <motion.img style={{ y: coverY, filter: "saturate(0) brightness(0.5) contrast(1.1)" }} src={`https://images.unsplash.com/photo-${cover}?w=1800&h=1100&fit=crop&auto=format`} alt="" loading="lazy" className="absolute inset-0 h-[120%] w-full object-cover" />
            <div className="absolute inset-0" style={{ background: "linear-gradient(to top,rgba(8,8,8,0.85),transparent 55%)" }} />
            <HUDFrame />
          </ScanReveal>
        </div>
      )}

      <section className="relative px-5 py-20 md:px-14 md:py-28">
        <div className="mx-auto max-w-[760px]">
          {blocks.map((b, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-6%" }} transition={{ duration: 0.75, ease }}>
              {b.kind === "h" && <h2 className="mb-5 mt-14 first:mt-0" style={{ fontFamily: BG, fontWeight: 850, fontSize: "clamp(1.6rem,3vw,2.3rem)", letterSpacing: "-0.035em", lineHeight: 1.05 }}>{b.lines[0]}</h2>}
              {b.kind === "p" && <p className="mb-6" style={{ fontFamily: BODY, fontSize: "clamp(16.5px,1.3vw,18px)", lineHeight: 1.8, color: "rgba(255,255,255,0.8)" }}>{b.lines.join(" ")}</p>}
              {b.kind === "ul" && (
                <ul className="mb-7 space-y-3">
                  {b.lines.map((l, j) => (
                    <li key={j} className="flex gap-4" style={{ fontFamily: BODY, fontSize: "clamp(16px,1.25vw,17.5px)", lineHeight: 1.7, color: "rgba(255,255,255,0.78)" }}>
                      <span aria-hidden className="mt-[0.7em] h-[5px] w-[5px] shrink-0 rounded-full bg-white/70" />{l}
                    </li>
                  ))}
                </ul>
              )}
            </motion.div>
          ))}
          {project && project.tags.length > 0 && (
            <div className="mt-12 flex flex-wrap gap-2 border-t pt-8" style={{ borderColor: BRD }}>
              {project.tags.map((tag) => <span key={tag} className="border border-white/15 px-3 py-1.5" style={{ fontFamily: MN, fontSize: "12.5px", color: "rgba(255,255,255,0.72)" }}>{tag}</span>)}
            </div>
          )}
          <div className="mt-14 flex flex-wrap gap-3">
            <a href="#contact" data-cur="MAIL" className="group inline-flex items-center gap-3 rounded-full bg-white px-7 py-4 text-black" style={{ fontFamily: BG, fontWeight: 800, fontSize: "1.05rem", textDecoration: "none" }}>
              {project ? t("Discuss this project", "Über dieses Projekt sprechen") : t("Get in touch", "Kontakt aufnehmen")} <ArrowUpRight size={17} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </a>
          </div>
        </div>
      </section>

      {(prev || next) && (
        <nav aria-label={t("More pages", "Weitere Seiten")} className="grid border-t md:grid-cols-2" style={{ borderColor: BRD }}>
          {[prev, next].map((p, i) => p ? (
            <a key={p.id} href={pageHref(p.id)} className={`group block px-5 py-10 transition-colors hover:bg-white/[0.03] md:px-14 md:py-14 ${i ? "md:border-l md:text-right" : ""}`} style={{ borderColor: BRD, textDecoration: "none", color: "inherit" }}>
              <div style={{ fontFamily: MN, fontSize: "12px", color: "rgba(255,255,255,0.6)", letterSpacing: "0.2em" }}>{i ? t("NEXT →", "WEITER →") : t("← PREVIOUS", "← ZURÜCK")}</div>
              <div className="mt-3 transition-transform duration-500 group-hover:translate-x-1" style={{ fontFamily: BG, fontWeight: 900, fontSize: "clamp(1.5rem,3vw,2.4rem)", letterSpacing: "-0.04em", lineHeight: 1 }}>{p.title}</div>
            </a>
          ) : <div key={i} className="hidden md:block" />)}
        </nav>
      )}
    </article>
  );
}
