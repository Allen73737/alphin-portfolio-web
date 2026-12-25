import { useState, useEffect, useRef, useCallback } from "react";
import {
  motion, useScroll, useTransform, useSpring,
  useMotionValue, useInView, AnimatePresence, useMotionTemplate,
  type MotionValue,
} from "motion/react";
import Lenis from "lenis";
import { t, onLang } from "./i18n";
import { ArrowUpRight, Github, Linkedin, Mail, ExternalLink } from "lucide-react";
import { ImageWithFallback } from "@/app/components/figma/ImageWithFallback";
import alphinPhoto from "@/imports/Picture3.png";
import alphinCV from "@/imports/AlphinFrancis.pdf";
import alphinCVPage1 from "@/imports/AlphinFrancis-page-1.png";
import alphinCVPage2 from "@/imports/AlphinFrancis-page-2.png";
import { type V3, type Face, type Cam, m3T, m3Ry, m3Rx, m3Rz, m3Mul, m3P, v3Sub, v3Dot, v3Norm, addBox, addCyl, makeCam, proj, runCanvas } from "@/app/components/robot3d/engine";
import { Preloader3D, RobotShowcase, RobotHeadCompanion } from "@/app/components/robot3d/robots";
import { BUNDLED, getLiveResumeUrl, type Portfolio, type Diff } from "./portfolio/store";



/* ─── CONSTANTS ──────────────────────────────────────────────────── */
export const BG  = "'Bricolage Grotesque', sans-serif";
export const MN  = "'DM Mono', monospace";
export const BODY = "'Inter', system-ui, sans-serif";
export const BRD = "rgba(255,255,255,0.065)";
export const LIGHT_BG = "#eeeae3";
export const NOISE = `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;
export const SC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+-./=∑∇∫ΩΔΠ";

export function useMediaQuery(query:string) {
  const [match,setMatch]=useState(()=>typeof window!=="undefined"&&window.matchMedia(query).matches);
  useEffect(()=>{
    const mq=window.matchMedia(query);
    const fn=()=>setMatch(mq.matches);
    fn();mq.addEventListener("change",fn);
    return()=>mq.removeEventListener("change",fn);
  },[query]);
  return match;
}
export function useLowPowerMode() {
  const reduced=useMediaQuery("(prefers-reduced-motion: reduce)");
  const compact=useMediaQuery("(max-width: 767px)");
  const [limited,setLimited]=useState(false);
  useEffect(()=>{
    const nav=navigator as Navigator&{deviceMemory?:number;connection?:{saveData?:boolean}};
    setLimited((nav.deviceMemory??8)<4||(nav.hardwareConcurrency??8)<4||Boolean(nav.connection?.saveData));
  },[]);
  return reduced||compact||limited;
}

/* ─── RUNTIME QUALITY TIER ───────────────────────────────────────────
   Device hints (cores, memory, reduced motion) miss many slow machines:
   a 4-core laptop with a weak GPU can drop to single-digit frame rates.
   The frame monitor watches real frame times and switches the whole
   site to "lite" (fewer canvases, no backdrop blur, 30 fps canvases,
   1x pixel density) when the device can't hold a smooth frame rate.
   The switch is one-way for the visit, so the page never flip-flops. */
export const perf={lite:false};
const perfSubs=new Set<()=>void>();
export function setPerfLite(v:boolean){
  if(perf.lite===v)return;
  perf.lite=v;
  try{sessionStorage.setItem("perf-lite",v?"1":"0");}catch{/* storage blocked */}
  perfSubs.forEach(f=>f());
}
try{if(sessionStorage.getItem("perf-lite")==="1")perf.lite=true;}catch{/* storage blocked */}
export function usePerfLite(){
  const [v,setV]=useState(perf.lite);
  useEffect(()=>{const f=()=>setV(perf.lite);perfSubs.add(f);f();return()=>{perfSubs.delete(f);};},[]);
  return v;
}
/* samples frame times in 1.5 s windows; two slow windows in a row (< 42 fps,
   or any frame over 250 ms) mean the device is struggling. Hidden tabs and
   the first second after start are ignored. Returns a stop function. */
export function startFrameMonitor(){
  if(perf.lite||typeof requestAnimationFrame==="undefined")return()=>{};
  let raf=0,frames=0,worst=0,last=0,windowStart=0,bad=0,good=0;
  const t0=performance.now();
  const tick=(now:number)=>{
    raf=requestAnimationFrame(tick);
    if(document.hidden||now-t0<1000){last=now;windowStart=now;frames=0;worst=0;return;}
    if(last)worst=Math.max(worst,now-last);
    last=now;frames++;
    const span=now-windowStart;
    if(span<1500)return;
    const fps=frames*1000/span;
    if(fps<42||worst>250){bad++;good=0;}else{bad=0;good++;}
    frames=0;worst=0;windowStart=now;
    if(bad>=2){setPerfLite(true);cancelAnimationFrame(raf);}
    else if(good>=12)cancelAnimationFrame(raf); // 18 s of smooth frames: stop watching
  };
  raf=requestAnimationFrame(tick);
  return()=>cancelAnimationFrame(raf);
}

/* simple mode flag, read at render time; the App re-mounts the page when it flips */
export let SIMPLE=(()=>{try{return localStorage.getItem("simple")==="1";}catch{return false;}})();
export const setSimpleFlag=(v:boolean)=>{SIMPLE=v;};

/* shared smooth-scroll instance so every scroll goes through Lenis when active */
export const lenisRef:{current:Lenis|null}={current:null};
export function scrollToTarget(target:HTMLElement|number,immediate=false) {
  const l=lenisRef.current;
  if(l){l.scrollTo(target,{immediate,force:true});return;}
  if(typeof target==="number")window.scrollTo({top:target,behavior:immediate?"auto":"smooth"});
  else target.scrollIntoView({block:"start",behavior:immediate?"auto":"smooth"});
}

/* ─── DATA — built from the live portfolio (src/app/portfolio) and rebuilt
   on language change or a new resume build (exports are live bindings) ─ */
let CONTENT:Portfolio=BUNDLED;
const tr=(v:{en:string;de:string})=>t(v.en,v.de||v.en);
/* project image themes the resume builder can choose from (Unsplash photo ids) */
export const VISUAL_IMG:Record<string,string>={
  "manipulator":"1485827404703-89b55fcc595e","circuit":"1518770660439-4636190af475","mobile-robot":"1563770660941-10051e90e70e",
  "ai":"1555255707-c07966088b7b","vehicle":"1519003722824-194d4455a60c","lab":"1485827404703-89b55fcc595e",
  "vision":"1518770660439-4636190af475","code":"1555255707-c07966088b7b",
};
/* an image to show at w×h: an uploaded picture as is, a theme through Unsplash's resizer */
export const imageSrc=(img:string,w:number,h:number)=>/^https?:\/\//.test(img)?img:`https://images.unsplash.com/photo-${img}?w=${w}&h=${h}&fit=crop&auto=format`;
const buildFromContent=()=>({
  roles:CONTENT.roles.map(tr),
  projects:CONTENT.projects.map((p,i)=>({ id:p.id, num:String(i+1).padStart(2,"0"), title:tr(p.title), short:tr(p.short), type:tr(p.type), year:tr(p.year), spec:tr(p.spec), desc:tr(p.desc), img:p.image||VISUAL_IMG[p.visual]||VISUAL_IMG.circuit, tags:p.tags.map(tr) })),
  skills:CONTENT.skills.map(s=>({ id:s.id, label:tr(s.label), score:s.score, items:s.items })),
  timeline:CONTENT.timeline.map(e=>({ id:e.id, kind:e.kind, year:tr(e.period), role:tr(e.role), org:tr(e.org), detail:tr(e.detail) })),
  phases:CONTENT.phases.map((p,i)=>({ key:p.id, id:`SYS-${String(i+1).padStart(2,"0")}`, title:tr(p.title), meta:tr(p.meta), body:tr(p.body) })),
  profile:{ ...CONTENT.profile, headline:tr(CONTENT.profile.headline), location:tr(CONTENT.profile.location), availability:tr(CONTENT.profile.availability), status:tr(CONTENT.profile.status) },
  about:{ statement:CONTENT.about.statement.map(tr), lede:tr(CONTENT.about.lede), paragraphs:CONTENT.about.paragraphs.map(tr),
    stats:CONTENT.about.stats.map(s=>({to:s.value,suf:tr(s.suffix),l:tr(s.label)})),
    languages:CONTENT.about.languages.map(l=>({l:tr(l.name),code:l.code,level:l.level,pct:l.pct})) },
  sections:(CONTENT.sections||[]).map(s=>({ id:s.id, title:tr(s.title), kicker:tr(s.kicker), style:s.style,
    items:s.items.map(x=>({ id:x.id, title:tr(x.title), subtitle:tr(x.subtitle), date:tr(x.date), desc:tr(x.desc), url:x.url, tags:x.tags.map(tr) })) })),
  pages:(CONTENT.pages||[]).filter(p=>p.published).map(p=>({ id:p.id, title:tr(p.title), kicker:tr(p.kicker), summary:tr(p.summary), body:tr(p.body), img:p.coverUrl||(p.cover?VISUAL_IMG[p.cover]:""), projectId:p.projectId })),
  layout:CONTENT.layout||{order:[],hidden:[]},
});
type Built=ReturnType<typeof buildFromContent>;
let BUILT:Built=buildFromContent();
export let ROLES=BUILT.roles;
export let PROJECTS=BUILT.projects;
export let SKILLS_DOMAINS=BUILT.skills;
export let TIMELINE=BUILT.timeline;
export let AUTOMATION_PHASES=BUILT.phases;
export let PROFILE=BUILT.profile;
export let ABOUT=BUILT.about;
export let EXTRA_SECTIONS=BUILT.sections;
export let PAGES=BUILT.pages;
/* version of the content on screen, and what its build changed */
export let CONTENT_VERSION=CONTENT.meta?.version??0;
export let CHANGES:Diff={};
const rebuild=()=>{
  BUILT=buildFromContent();
  ROLES=BUILT.roles;PROJECTS=BUILT.projects;SKILLS_DOMAINS=BUILT.skills;TIMELINE=BUILT.timeline;
  AUTOMATION_PHASES=BUILT.phases;PROFILE=BUILT.profile;ABOUT=BUILT.about;EXTRA_SECTIONS=BUILT.sections;PAGES=BUILT.pages;
};

/* ─── LAYOUT — section order and visibility set in the Studio ─── */
const DEFAULT_ORDER=["work","lab","statement","anatomy","about","experience","skills","systems","contact"];
/* the 3D lab and the robot anatomy need the full experience; simple mode leaves them out */
const NEEDS_FULL=new Set(["lab","anatomy"]);
/* sections on the page right now, in order */
export function pageSections(simple=SIMPLE){
  const {order,hidden}=BUILT.layout;
  const ids=(order.length?order:DEFAULT_ORDER).filter(id=>!hidden.includes(id)&&!(simple&&NEEDS_FULL.has(id)));
  return ids.filter(id=>!id.startsWith("custom:")||EXTRA_SECTIONS.some(s=>`custom:${s.id}`===id));
}
/* "01", "02"… for the numbered sections, following the admin's order (interludes like the lab aren't numbered) */
export function sectionNo(id:string){
  const numbered=pageSections().filter(s=>!["lab","statement","anatomy"].includes(s));
  return String(Math.max(1,numbered.indexOf(id)+1)).padStart(2,"0");
}
export const isShown=(id:string)=>pageSections().includes(id);
export const pageHref=(id:string)=>`${(import.meta.env.BASE_URL||"/").replace(/\/$/,"")}/p/${id}`;
export const pageForProject=(projectId:string)=>PAGES.find(p=>p.projectId===projectId);
onLang(rebuild);
/* swap in new content; the App re-mounts the page so every section re-renders */
export function setContent(next:Portfolio,changes:Diff={}){
  CONTENT=next;CONTENT_VERSION=next.meta?.version??0;CHANGES=changes;rebuild();
}
export const getContent=()=>CONTENT;
/* "new" / "updated" marker for an item touched by the latest build */
export function changeOf(section:"projects"|"timeline"|"skills"|"phases"|"sections"|"pages",id:string):"new"|"updated"|null{
  const c=CHANGES[section];
  if(!c)return null;
  if(c.added.includes(id))return "new";
  if(c.changed.includes(id))return "updated";
  return null;
}
export const mailHref=()=>`mailto:${PROFILE.email}`;
/* a font size that fits a line of `chars` characters into `budgetVw` of the
   viewport, never larger than `maxVw`: display names come from the resume,
   so a long name shrinks instead of running off a phone screen */
export const fitFont=(chars:number,maxVw:number,budgetVw:number,minRem:number,maxRem:number)=>{
  const fit=budgetVw/Math.max(1,chars);
  // the floor also yields to the fit, so a long name never overflows a phone
  return `clamp(min(${minRem}rem,${fit.toFixed(2)}vw),${Math.min(maxVw,fit).toFixed(2)}vw,${maxRem}rem)`;
};
const bare=(u:string)=>u.replace(/^https?:\/\/(www\.)?/,"");
/* contact rows that exist in the resume, in display order */
export function contactLinks(){
  return [
    {kind:"email" as const,label:t("Email","E-Mail"),v:PROFILE.email,href:mailHref()},
    {kind:"phone" as const,label:t("Phone","Telefon"),v:PROFILE.phone,href:`tel:${PROFILE.phone.replace(/[^\d+]/g,"")}`},
    {kind:"linkedin" as const,label:"LinkedIn",v:bare(PROFILE.linkedin),href:PROFILE.linkedin},
    {kind:"github" as const,label:"GitHub",v:bare(PROFILE.github),href:PROFILE.github},
    {kind:"website" as const,label:t("Website","Webseite"),v:bare(PROFILE.website),href:PROFILE.website},
  ].filter(c=>c.v);
}
/* the CV download: the resume the live site was built from, else the bundled PDF */
let BACKEND=false;
export const setBackendLive=(v:boolean)=>{BACKEND=v;};
export const cvHref=()=>getLiveResumeUrl()||alphinCV;
export const cvFileName=()=>{
  const ext=BACKEND&&CONTENT.meta?.hash?(CONTENT.meta.source?.match(/\.\w+$/)?.[0]||".pdf"):".pdf";
  return `${PROFILE.name.replace(/\s+/g,"-")}-CV${ext}`;
};
