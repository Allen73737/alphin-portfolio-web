import { useState, useEffect, useCallback, useRef, lazy, Suspense, Fragment } from "react";
import { AnimatePresence, MotionConfig } from "motion/react";
import Lenis from "lenis";
import { Preloader3D, RobotShowcase } from "@/app/components/robot3d/robots";
import { useLowPowerMode, lenisRef, scrollToTarget, SIMPLE, setSimpleFlag, PROFILE, setContent, getContent, CONTENT_VERSION, setBackendLive, usePerfLite, startFrameMonitor, PAGES, pageSections } from "./lib";

/* smooth scrolling owns the scroll position: the browser restoring an old
   offset on reload made Lenis glide down the page on its own */
if(typeof history!=="undefined"&&"scrollRestoration" in history)history.scrollRestoration="manual";
import { fetchPortfolio, subscribeBuilds, lastSeenVersion, markSeen, isPreviewMode, type Source, type Diff, type Portfolio } from "./portfolio/store";
import { CustomSection } from "./components/custom-section";
import { PageView } from "./components/page-view";
import { parseReady } from "./portfolio/parseClient";
import { SelfBuild, replayRun, replayScript, type BuildRun } from "./components/builder";
import { useLang, t } from "./i18n";
import { initAnalytics, track } from "./services";
import { SITE } from "./config";
import { RoboticTransition, Cursor, RobotBuddy, ProgressBar } from "./components/fx";
import { Hero } from "./components/hero";
import { Nav } from "./components/nav";
import { Ticker, WorkSection, KinematicsLab, Statement, About, Timeline, Skills, SystemsLab } from "./components/sections";
import { Contact, Footer } from "./components/contact";

/* overlays only load when first opened (and are prefetched once the page is idle) */
const loadOverlays=()=>import("./components/overlays");
const HireModal=lazy(()=>loadOverlays().then(m=>({default:m.HireModal})));
const CVViewer=lazy(()=>loadOverlays().then(m=>({default:m.CVViewer})));
/* live chat needs the backend, so its code loads only once that answers */
const ChatWidget=lazy(()=>import("./components/chat-widget"));
const RecruiterMode=lazy(()=>loadOverlays().then(m=>({default:m.RecruiterMode})));

/* title + description for search engines and link previews, per language */
function applyMeta() {
  document.title=`${PROFILE.name} — ${PROFILE.headline}`;
  const desc=t(`Portfolio of ${PROFILE.name}, ${PROFILE.headline}. ${getContent().about.lede.en}`,`Portfolio von ${PROFILE.name}, ${PROFILE.headline}. ${getContent().about.lede.de}`);
  const set=(sel:string,attr:string,key:string,val:string)=>{
    let m=document.head.querySelector<HTMLMetaElement>(sel);
    if(!m){m=document.createElement("meta");m.setAttribute(attr,key);document.head.appendChild(m);}
    m.content=val;
  };
  set('meta[name="description"]',"name","description",desc);
  set('meta[property="og:title"]',"property","og:title",document.title);
  set('meta[property="og:description"]',"property","og:description",desc);
  set('meta[name="twitter:title"]',"name","twitter:title",document.title);
  set('meta[name="twitter:description"]',"name","twitter:description",desc);
  if(SITE.url)set('meta[property="og:url"]',"property","og:url",SITE.url);
  document.documentElement.lang=t("en","de");
}

const BASE=(import.meta.env.BASE_URL||"/").replace(/\/$/,"");
const pageFromPath=()=>location.pathname.slice(BASE.length).match(/^\/p\/([a-z0-9-]+)\/?$/)?.[1]||"";

/* ─── APP ────────────────────────────────────────────────────────── */
export default function App() {
  const [preview]=useState(isPreviewMode);
  const [returning] = useState(()=>{try{return sessionStorage.getItem("portfolio-restore-scroll")==="1";}catch{return false;}});
  const [loading,setLoading]=useState(()=>!SIMPLE&&!returning),[ready,setReady]=useState(()=>SIMPLE||returning);
  const [transitioning,setTransitioning]=useState(false);
  const [transitionTone,setTransitionTone]=useState<"black"|"white">("black");
  const [transitionLabel,setTransitionLabel]=useState("SECTION");
  const [hireOpen,setHireOpen]=useState(false);
  const [cvOpen,setCVOpen]=useState(false);
  const [recruiterOpen,setRecruiterOpen]=useState(false);
  const lang=useLang();
  // simple mode: native cursor, no smooth scroll, reduced motion; remembered per visitor
  const [simple,setSimple]=useState(()=>SIMPLE);
  setSimpleFlag(simple);
  useEffect(()=>{try{localStorage.setItem("simple",simple?"1":"0");}catch{/* storage blocked */}},[simple]);
  const perfLite=usePerfLite();
  const lowPower=useLowPowerMode()||simple||perfLite;
  // watch real frame rates once the intro is done; slow devices switch to lite
  useEffect(()=>{if(ready&&!lowPower)return startFrameMonitor();},[ready,lowPower]);
  const done=useCallback(()=>{setLoading(false);setTimeout(()=>setReady(true),80);},[]);
  /* ── self-building content ── */
  const [rev,setRev]=useState(0);                 // bumps re-mount the page with new content
  const [source,setSource]=useState<Source>("bundled");
  const [connected,setConnected]=useState(false);
  const [run,setRun]=useState<BuildRun|null>(null);
  const [pendingReplay,setPendingReplay]=useState<{next:Portfolio;diff?:Diff;from:number}|null>(null);
  const apply=useCallback((next:Portfolio,diff:Diff={})=>{
    setContent(next,diff);setRev(r=>r+1);
    if(next.meta?.version)markSeen(next.meta.version);
  },[]);
  const metaDiff=(p:Portfolio)=>(p.meta as {diff?:Diff}|undefined)?.diff;
  const runRef=useRef<BuildRun|null>(null);
  runRef.current=run;
  const knownVersion=useRef<number|null>(null); // newest version fetched so far
  const helloVersion=useRef(0);                   // version the live stream announced before that
  // load the newest content; a returning visitor watches it rebuild with what changed
  useEffect(()=>{
    let alive=true;
    fetchPortfolio().then(({data,source})=>{
      if(!alive)return;
      setSource(s=>s==="live"?s:source);if(source==="live")setBackendLive(true);
      const v=data.meta?.version??0,seen=lastSeenVersion();
      knownVersion.current=v;
      // the stream connected first and knows a newer version (e.g. this fetch timed out)
      if(helloVersion.current>v){
        knownVersion.current=helloVersion.current;
        fetchPortfolio().then(({data:fresh})=>{if(alive&&fresh.meta?.version)apply(fresh,metaDiff(fresh));});
        return;
      }
      if(v===CONTENT_VERSION&&source==="bundled")return;
      if(seen&&v>seen&&!SIMPLE)setPendingReplay({next:data,diff:metaDiff(data),from:seen});
      else apply(data,seen&&v>seen?metaDiff(data):{});
    });
    return()=>{alive=false;};
  },[apply]);
  // replays wait for the preloader so the two intros never overlap
  useEffect(()=>{
    if(!ready||!pendingReplay)return;
    setRun(replayRun(pendingReplay.next,pendingReplay.diff,pendingReplay.from));
    setPendingReplay(null);
  },[ready,pendingReplay]);
  // scripted replay timeline
  const runId=run?.id,replayOf=run?.mode==="replay"?run.replayOf:undefined;
  useEffect(()=>{
    if(!runId||!replayOf)return;
    const timers=replayScript(replayOf,runRef.current?.diff).map(s=>setTimeout(()=>setRun(r=>r&&r.id===runId?s.patch(r):r),s.at));
    return()=>timers.forEach(clearTimeout);
  },[runId,replayOf]);
  // live builds from the backend (not while previewing a draft: live content would replace it)
  useEffect(()=>preview?undefined:subscribeBuilds(ev=>{
    if(ev.type==="hello"){
      setSource("live");setBackendLive(true);
      if(knownVersion.current===null){helloVersion.current=ev.version??0;return;}
      // a build finished while this page was offline
      if(ev.version&&ev.version>knownVersion.current){
        knownVersion.current=ev.version;
        fetchPortfolio().then(({data})=>apply(data,metaDiff(data)));
      }
      return;
    }
    if(ev.type==="build:start")return setRun({id:ev.jobId,mode:"live",source:ev.source,stage:"ingest",progress:0.02,logs:[],status:"running"});
    setRun(r=>{
      if(!r||r.id!==ev.jobId)return r;
      if(ev.type==="build:stage")return {...r,stage:ev.stage,progress:ev.progress};
      if(ev.type==="build:log")return {...r,logs:[...r.logs,ev.line]};
      if(ev.type==="build:skip")return {...r,status:"skip",progress:1};
      if(ev.type==="build:error")return {...r,status:"error",error:ev.error};
      if(ev.type==="build:done")return {...r,status:"done",version:ev.version,diff:ev.diff};
      return r;
    });
    if(ev.type==="build:done"){
      knownVersion.current=ev.version;
      fetchPortfolio().then(({data})=>{
        if(SIMPLE){apply(data,ev.diff);setRun(null);return;}
        setRun(r=>r&&r.id===ev.jobId?{...r,next:data}:r);
      });
    }
  },setConnected),[apply]);
  // the blueprint is complete: swap the content in behind the overlay, then lift it
  const onDeploy=useCallback(()=>{
    const r=runRef.current;
    if(r?.next)apply(r.next,r.diff??{});
    setTimeout(()=>setRun(null),750);
  },[apply]);
  const closeRun=useCallback(()=>setRun(null),[]);
  /* ── pages at /p/<id> ── */
  const [pageId,setPageId]=useState(pageFromPath);
  const pageRef=useRef(pageId);pageRef.current=pageId;
  const pendingHash=useRef("");
  useEffect(()=>{
    const onPop=()=>{setPageId(pageFromPath());scrollToTarget(0,true);};
    window.addEventListener("popstate",onPop);
    return()=>window.removeEventListener("popstate",onPop);
  },[]);
  // arriving home from a page with a section link (#about): scroll there once the sections are mounted
  useEffect(()=>{
    if(pageId||!pendingHash.current)return;
    const hash=pendingHash.current;pendingHash.current="";
    requestAnimationFrame(()=>{const el=document.querySelector(hash) as HTMLElement|null;if(el)scrollToTarget(el,true);});
  },[pageId]);
  useEffect(()=>{
    applyMeta();
    const page=PAGES.find(p=>p.id===pageId);
    if(page)document.title=`${page.title} — ${PROFILE.name}`;
  },[lang,rev,pageId]);
  useEffect(()=>{
    initAnalytics();
    const w=window as Window&{requestIdleCallback?:(cb:()=>void)=>number};
    const prefetch=()=>{loadOverlays();};
    if(w.requestIdleCallback)w.requestIdleCallback(prefetch);else setTimeout(prefetch,2500);
  },[]);
  const openHire=()=>{track("Hire Me Open");setHireOpen(true);};
  const openCV=()=>{track("CV View");setCVOpen(true);};
  const openRecruiter=()=>{track("Recruiter Mode Open");setRecruiterOpen(true);};
  useEffect(()=>{
    if(lowPower)return;
    const lenis=new Lenis({
      lerp:0.11,
      smoothWheel:true,
      wheelMultiplier:1,
      allowNestedScroll:true,
    });
    lenisRef.current=lenis;
    let raf=0;
    const frame=(time:number)=>{
      lenis.raf(time);
      raf=requestAnimationFrame(frame);
    };
    raf=requestAnimationFrame(frame);
    return()=>{cancelAnimationFrame(raf);lenis.destroy();lenisRef.current=null;};
  },[lowPower]);
  // restore scroll offset when returning from /studio ("OPEN SITE")
  useEffect(()=>{
    if(!ready)return;
    try{
      if(sessionStorage.getItem("portfolio-restore-scroll")==="1"){
        const y=Number(sessionStorage.getItem("portfolio-last-scroll")||"0");
        sessionStorage.removeItem("portfolio-restore-scroll");
        sessionStorage.removeItem("portfolio-last-scroll");
        if(Number.isFinite(y)&&y>0){
          setTimeout(()=>scrollToTarget(y,true),80);
        }
      }
    }catch{/* storage blocked */}
  },[ready]);
  // freeze page scroll while an overlay is open
  const anyOverlay=hireOpen||cvOpen||recruiterOpen;
  useEffect(()=>{
    const l=lenisRef.current;if(!l)return;
    if(anyOverlay)l.stop();else l.start();
  },[anyOverlay]);
  // Intercept anchor clicks for robotic transition
  useEffect(()=>{
    const go=(path:string,label:string,then:()=>void)=>{
      history.pushState(null,"",`${path}${location.search}`); // keeps ?preview=1 while previewing
      if(SIMPLE){then();return;}
      setTransitionTone("white");setTransitionLabel(label);setTransitioning(true);
      setTimeout(then,220);
    };
    const fn=(e:MouseEvent)=>{
      if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
      // links to pages open in place, behind the same robotic wipe as section links
      const pageLink=(e.target as HTMLElement).closest(`a[href^='${BASE}/p/']`) as HTMLAnchorElement|null;
      if(pageLink&&!pageLink.target){
        const id=pageLink.getAttribute("href")!.slice(BASE.length+3).replace(/[/?#].*$/,"");
        e.preventDefault();
        go(`${BASE}/p/${id}`,PAGES.find(p=>p.id===id)?.title||"page",()=>{setPageId(id);scrollToTarget(0,true);});
        return;
      }
      const a=(e.target as HTMLElement).closest("a[href^='#']");
      if(!a)return;
      const href=a.getAttribute("href");
      if(!href||href==="#")return;
      e.preventDefault();
      // on a page, section links lead home first
      if(pageRef.current){
        pendingHash.current=href;
        go(`${BASE}/`,href.slice(1),()=>setPageId(""));
        return;
      }
      const target=document.querySelector(href) as HTMLElement|null;
      // simple mode: plain smooth scroll, no robotic wipe
      if(SIMPLE){if(target)scrollToTarget(target);return;}
      const lightDestination=target?.dataset.theme==="light"||target?.id==="site-footer";
      setTransitionTone(lightDestination?"black":"white");
      setTransitionLabel((target?.id||href.slice(1)||"section").replace(/-/g," "));
      setTransitioning(true);
      setTimeout(()=>{
        if(target){
          const root=document.documentElement;
          const previous=root.style.scrollBehavior;
          root.style.scrollBehavior="auto";
          scrollToTarget(target,true);
          requestAnimationFrame(()=>{root.style.scrollBehavior=previous;});
        }
      },220);
    };
    document.addEventListener("click",fn);
    return()=>document.removeEventListener("click",fn);
  },[]);
  return (
    <MotionConfig reducedMotion={simple?"always":"user"}>
    <div className={`bg-background text-foreground min-h-screen w-full overflow-x-clip ${lowPower?"performance-lite":""} ${simple?"simple-mode":""}`}>
      <style>{`
        *,*::before,*::after{cursor:none!important}
        html{scroll-behavior:smooth;position:relative;overflow-x:clip;max-width:100%}
        html.lenis,html.lenis body{height:auto}
        .lenis.lenis-smooth{scroll-behavior:auto!important}
        .lenis.lenis-smooth [data-lenis-prevent]{overscroll-behavior:contain}
        .lenis.lenis-stopped{overflow:hidden}
        body{overflow-x:clip;position:relative}
        ::selection{background:rgba(255,255,255,0.1)}
        ::-webkit-scrollbar{width:5px}
        ::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.22);border-radius:9px}
        :focus-visible{outline:1.5px solid rgba(255,255,255,0.85);outline-offset:3px}
        [data-theme=light] :focus-visible,#site-footer :focus-visible{outline-color:#0a0a0a}
        body{-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
        ::-webkit-scrollbar-track{background:transparent}
        @keyframes gs{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        @keyframes ticker{from{transform:translateX(0)}to{transform:translateX(-33.333%)}}
        @keyframes ping{75%,100%{transform:scale(2);opacity:0}}
        @keyframes termBlink{0%,100%{opacity:1}50%{opacity:0}}
        @keyframes dataFlicker{0%,100%{opacity:0.07}50%{opacity:0.13}}
        @keyframes ledBlink{0%,100%{opacity:1}50%{opacity:.25}}
        @keyframes buddyBlink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
        @keyframes kinPulse{0%{transform:scale(1);opacity:.6}100%{transform:scale(1.9);opacity:0}}
        @keyframes cardScan{0%{top:0%}100%{top:100%}}
        .card-scan{top:0}
        .group:hover .card-scan{animation:cardScan 1.8s linear infinite}
        .ambient-loop:hover{animation-play-state:paused}
        .animate-ping{animation:ping 2s cubic-bezier(0,0,.2,1) infinite}
        .work-swipe::-webkit-scrollbar{display:none}        .kin-range{-webkit-appearance:none;appearance:none;height:28px;background:transparent;cursor:none}
        .kin-range::-webkit-slider-runnable-track{height:3px;background:rgba(255,255,255,.25);border-radius:99px}
        .kin-range::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;margin-top:-9.5px;border-radius:50%;background:#fff;border:4px solid #111;box-shadow:0 0 0 1px rgba(255,255,255,.55)}
        .kin-range::-moz-range-track{height:3px;background:rgba(255,255,255,.25);border-radius:99px}
        .kin-range::-moz-range-thumb{width:18px;height:18px;border-radius:50%;background:#fff;border:4px solid #111}
        .performance-lite .ambient-loop,.performance-lite .ambient-loop *{animation-play-state:paused!important}
        .performance-lite svg [style*="animation:"]{animation-play-state:paused!important}
        /* lite tier: blur behind glass panels and cursor shadows cost a full repaint per frame */
        .performance-lite *,.performance-lite *::before{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}
        .performance-lite .robot-cursor{filter:none!important}
        @media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important}}
        @media (max-width:767px){
          .hero-name-display{letter-spacing:-0.04em!important}
          .mobile-safe-type{overflow-wrap:anywhere}
          section{scroll-margin-top:78px}
          a,button{touch-action:manipulation}
          .kin-range{cursor:auto}
        }
        @media (pointer:coarse){
          *,*::before,*::after{cursor:auto!important}
          .robot-cursor{display:none!important}
        }
        @media (prefers-reduced-motion:reduce){
          html{scroll-behavior:auto}
          .animate-ping{animation:none}
        }
        .simple-mode *,.simple-mode *::before,.simple-mode *::after{cursor:auto!important;animation-duration:.001ms!important;animation-iteration-count:1!important}
        .simple-mode a,.simple-mode button,.simple-mode label,.simple-mode [data-drag]{cursor:pointer!important}
        .simple-mode input,.simple-mode textarea{cursor:text!important}
        .simple-mode .robot-cursor{display:none!important}
        .simple-mode{scroll-behavior:auto}
      `}</style>
      <Cursor/>
      <ProgressBar/>
      <AnimatePresence>{loading&&<Preloader3D onDone={done}/>}</AnimatePresence>
      <AnimatePresence>{transitioning&&<RoboticTransition tone={transitionTone} label={transitionLabel} onDone={()=>setTransitioning(false)}/>}</AnimatePresence>
      <AnimatePresence>{run&&<SelfBuild key={run.id} run={run} onDeploy={onDeploy} onClose={closeRun}/>}</AnimatePresence>
      {!loading&&(source==="live"||connected||parseReady)&&<Suspense fallback={null}><ChatWidget/></Suspense>}
      {/* keyed by language and content revision: either change re-mounts the page so every section rebuilds */}
      <Fragment key={`${lang}-${simple?1:0}-${rev}`}>
      <Suspense fallback={null}>
        <AnimatePresence>{hireOpen&&<HireModal onClose={()=>setHireOpen(false)}/>}</AnimatePresence>
        <AnimatePresence>{cvOpen&&<CVViewer onClose={()=>setCVOpen(false)}/>}</AnimatePresence>
        <AnimatePresence>{recruiterOpen&&<RecruiterMode onClose={()=>setRecruiterOpen(false)} onViewCV={()=>{setRecruiterOpen(false);openCV();}}/>}</AnimatePresence>
      </Suspense>
      <Nav onHireClick={openHire} onRecruiterClick={openRecruiter} simple={simple} onToggleSimple={()=>setSimple(s=>!s)}/>
      {!simple&&<RobotBuddy/>}
      <main style={{position:"relative"}}>
        {pageId?<PageView key={pageId} id={pageId}/>:<>
        <Hero ready={ready} lowPower={lowPower} onViewCV={openCV}/>
        <Ticker/>
        {/* sections in the order and visibility set in the Studio */}
        {pageSections(simple).map(id=>id.startsWith("custom:")?<CustomSection key={id} id={id.slice(7)}/>:
          <Fragment key={id}>{({work:<WorkSection/>,lab:<KinematicsLab/>,statement:<Statement/>,anatomy:<RobotShowcase lowPower={lowPower}/>,about:<About/>,experience:<Timeline/>,skills:<Skills/>,systems:<SystemsLab/>,contact:<Contact/>} as Record<string,React.ReactNode>)[id]}</Fragment>)}
        </>}
      </main>
      {preview&&<div role="status" className="pointer-events-none fixed left-1/2 top-[72px] z-[70] -translate-x-1/2 whitespace-nowrap border border-amber-300/60 bg-black/90 px-3 py-1.5 text-amber-100 md:top-[76px] md:px-4 md:py-2" style={{fontFamily:"'DM Mono', monospace",fontSize:"11.5px",letterSpacing:"0.12em"}}>{t("PREVIEW · NOT PUBLISHED","VORSCHAU · NICHT VERÖFFENTLICHT")}</div>}
      <Footer/>
      </Fragment>
    </div>
    </MotionConfig>
  );
}
