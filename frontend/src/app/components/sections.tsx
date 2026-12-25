import { useState, useEffect, useRef, useCallback } from "react";
import {
  motion, useScroll, useTransform, useSpring,
  useMotionValue, useInView, AnimatePresence, useMotionTemplate,
  type MotionValue,
} from "motion/react";
import Lenis from "lenis";
import { t } from "../i18n";
import { ArrowUpRight, Github, Linkedin, Mail, ExternalLink } from "lucide-react";
import { ImageWithFallback } from "@/app/components/figma/ImageWithFallback";
import alphinPhoto from "@/imports/alphin-portrait.jpg";
import alphinCV from "@/imports/AlphinFrancis.pdf";
import alphinCVPage1 from "@/imports/AlphinFrancis-page-1.png";
import alphinCVPage2 from "@/imports/AlphinFrancis-page-2.png";
import { type V3, type Face, type Cam, m3T, m3Ry, m3Rx, m3Rz, m3Mul, m3P, v3Sub, v3Dot, v3Norm, addBox, addCyl, makeCam, proj, runCanvas } from "@/app/components/robot3d/engine";
import { Preloader3D, RobotShowcase, RobotHeadCompanion } from "@/app/components/robot3d/robots";

import { BG, MN, BODY, BRD, LIGHT_BG, useMediaQuery, PROJECTS, SKILLS_DOMAINS, TIMELINE, AUTOMATION_PHASES, SIMPLE, PROFILE, ABOUT, mailHref, perf, sectionNo, pageForProject, pageHref } from "../lib";
import { ChangeTag } from "./builder";
import { GearDecor, TypeBot, WorkMiniCanvas, HUDFrame, CircuitBg, HexDotBg, SkillRadar, WordReveal, Counter, ScanReveal, useTilt } from "./fx";

/* ─── TICKER ─────────────────────────────────────────────────────── */
export function Ticker() {
  const items=["ROS1","Python","OpenCV","MATLAB","Open3D","URScript","VAL3","Stäubli","UR RTDE","Gazebo","RViz","RoboDK","Fusion 360","Intel RealSense","CubeEye","SensoPart","C++","Linux","GitLab","VTK","Blender"];
  return (
    <div className="overflow-hidden border-y py-4" style={{borderColor:BRD}}>
      <div className="ambient-loop flex whitespace-nowrap" style={{animation:"ticker 36s linear infinite"}}>
        {[0,1,2].map(r=>(
          <span key={r} className="flex items-center shrink-0">
            {items.map((t,i)=>(
              <span key={i} className="flex items-center">
                <span style={{fontFamily:MN,fontSize:"12px",padding:"0 20px",color:"rgba(255,255,255,0.68)",letterSpacing:"0.22em"}}>{t}</span>
                <span style={{color:"rgba(255,255,255,0.07)",fontSize:"0.3rem"}}>◆</span>
              </span>
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ─── WORK SECTION — REFINED HORIZONTAL NARRATIVE ─────────────── */
export function WorkPanel({project,i,mobile=false}:{project:typeof PROJECTS[0];i:number;mobile?:boolean}) {
  const tilt=useTilt(7);
  return (
    <motion.article initial={mobile?false:{opacity:0,y:24}} whileInView={mobile?undefined:{opacity:1,y:0}} viewport={{once:false,margin:"-8%"}} transition={{duration:0.7,ease:[0.22,1,0.36,1]}}
      {...(mobile?{}:tilt.handlers)}
      className={`group relative h-full w-full overflow-hidden border bg-[#0b0b0b]`}
      style={{borderColor:"rgba(255,255,255,0.13)",...(mobile?{}:tilt.style)}}>
      <motion.img src={`https://images.unsplash.com/photo-${project.img}?w=${mobile?800:1600}&h=${mobile?1000:1100}&fit=crop&auto=format`} alt={project.title} loading="lazy" draggable={false}
        className="absolute inset-0 h-full w-full select-none object-cover"
        style={{filter:"saturate(0) brightness(0.28) contrast(1.1)"}} whileHover={{scale:1.035,filter:"saturate(0) brightness(0.38) contrast(1.1)"}} transition={{duration:0.8,ease:[0.22,1,0.36,1]}}/>
      <div className="absolute inset-0" style={{background:"linear-gradient(90deg,rgba(0,0,0,0.92) 0%,rgba(0,0,0,0.66) 48%,rgba(0,0,0,0.2) 100%),linear-gradient(to top,rgba(0,0,0,0.92),transparent 60%)"}}/>
      {!mobile&&<motion.div className="pointer-events-none absolute inset-0 z-[1]" style={{background:tilt.glare}}/>}
      <div className="card-scan pointer-events-none absolute left-0 right-0 z-[1] h-px opacity-0 group-hover:opacity-100" style={{background:"linear-gradient(90deg,transparent,rgba(255,255,255,0.55),transparent)",boxShadow:"0 0 14px rgba(255,255,255,0.35)"}}/>
      <CircuitBg opacity={0.025}/>
      <HUDFrame sublabel={`${project.num}/${String(PROJECTS.length).padStart(2,"0")} · ${project.year}`}/>
      {/* target-lock brackets on hover */}
      {[["left-5 top-5","border-l border-t"],["right-5 top-5","border-r border-t"],["left-5 bottom-5","border-l border-b"],["right-5 bottom-5","border-r border-b"]].map(([pos,b])=>(
        <span key={pos} className={`pointer-events-none absolute z-[2] h-7 w-7 scale-150 border-white/70 opacity-0 transition-all duration-500 group-hover:scale-100 group-hover:opacity-100 ${pos} ${b}`}/>
      ))}
      {!mobile&&<WorkMiniCanvas type={i%5}/>}
      <div className="absolute inset-0 z-[3] flex flex-col justify-between p-5 pt-10 md:p-12 md:pt-16" style={{transform:mobile?undefined:"translateZ(30px)"}}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="mb-2 md:mb-3"><ChangeTag section="projects" id={project.id}/></div>
            <div style={{fontFamily:MN,fontSize:mobile?"11px":"12.5px",color:"rgba(255,255,255,0.72)",letterSpacing:"0.14em"}}>{project.type.toUpperCase()}</div>
            <div className="mt-1.5 md:mt-2" style={{fontFamily:MN,fontSize:mobile?"11px":"12.5px",color:"rgba(255,255,255,0.68)",letterSpacing:"0.1em"}}>{project.spec}</div>
          </div>
          <span style={{fontFamily:BG,fontWeight:900,fontSize:"clamp(3.2rem,8.5vw,8rem)",color:"rgba(255,255,255,0.16)",lineHeight:0.7}}>{project.num}</span>
        </div>
        <div className="max-w-3xl">
          <h3 style={{fontFamily:BG,fontWeight:900,fontSize:mobile?"clamp(1.65rem,6.4vw,2.8rem)":"clamp(3.2rem,6.3vw,7rem)",letterSpacing:"-0.052em",lineHeight:0.86}}>{project.title}</h3>
          <p className="mt-3.5 line-clamp-4 md:mt-6 md:line-clamp-none" style={{fontFamily:BODY,fontSize:mobile?"14px":"16.5px",color:"rgba(255,255,255,0.76)",lineHeight:mobile?1.65:1.85,maxWidth:"58ch"}}>{project.desc}</p>
          <div className="mt-4 flex flex-wrap items-center gap-1.5 md:mt-6 md:gap-2">
            {project.tags.map(tag=><span key={tag} className="border border-white/15 bg-black/30 px-2.5 py-1 transition-colors duration-300 group-hover:border-white/30 md:px-3 md:py-1.5" style={{fontFamily:MN,fontSize:mobile?"11px":"12.5px",color:"rgba(255,255,255,0.75)",letterSpacing:"0.08em"}}>{tag}</span>)}
            {pageForProject(project.id)&&<a href={pageHref(pageForProject(project.id)!.id)} data-cur="READ" className="ml-auto flex h-10 items-center gap-2 rounded-full bg-white px-4 text-black transition-transform duration-300 hover:scale-[1.04] md:h-11 md:px-5" style={{fontFamily:MN,fontSize:"12px",letterSpacing:"0.12em",textDecoration:"none"}}>{t("CASE STUDY","FALLSTUDIE")}<ArrowUpRight size={14}/></a>}
            <a href="#contact" className={`${pageForProject(project.id)?"":"ml-auto "}flex h-10 w-10 items-center justify-center rounded-full border border-white/30 transition-all duration-300 hover:rotate-45 hover:bg-white hover:text-black md:h-11 md:w-11`} aria-label={`Discuss ${project.title}`}><ArrowUpRight size={15}/></a>
          </div>
        </div>
      </div>
    </motion.article>
  );
}

/* desktop: each card swings through a 3D coverflow as the track moves */
export function CoverflowSlot({progress,i,children}:{progress:MotionValue<number>;i:number;children:React.ReactNode}) {
  const span=Math.max(1,PROJECTS.length-1);
  const c=i/span,w=1/span;
  const rotateY=useTransform(progress,[c-w,c,c+w],[16,0,-16]);
  const scale=useTransform(progress,[c-w,c,c+w],[0.9,1,0.9]);
  const dim=useTransform(progress,[c-w,c,c+w],[0.55,0,0.55]);
  return (
    <motion.div className="relative h-[calc(100svh-11.5rem)] max-h-[580px] min-h-[380px] w-[84vw] shrink-0 md:h-[calc(100svh-10rem)] md:max-h-[760px] md:min-h-[560px] md:w-[76vw]" style={{rotateY,scale,transformPerspective:1800}}>
      {children}
      <motion.div className="pointer-events-none absolute inset-0 z-10 bg-black" style={{opacity:dim}}/>
    </motion.div>
  );
}

/* touch / tablet: native swipe + snap, with arrows, dots and mouse drag */
export function CarouselSlot({progress,i,children}:{progress:MotionValue<number>;i:number;children:React.ReactNode}) {
  const c=i/(PROJECTS.length-1),w=1/(PROJECTS.length-1);
  const scale=useTransform(progress,[c-w,c,c+w],[0.96,1,0.96]);
  const opacity=useTransform(progress,[c-w,c,c+w],[0.72,1,0.72]);
  return (
    <motion.div data-card className="h-[62svh] max-h-[560px] min-h-[410px] shrink-0 snap-start sm:h-[68svh] sm:min-h-[480px]" style={{width:"var(--cw)",scale,opacity}}>
      {children}
    </motion.div>
  );
}

export function WorkCarousel() {
  const ref=useRef<HTMLDivElement>(null);
  const {scrollXProgress}=useScroll({container:ref});
  const bar=useSpring(scrollXProgress,{stiffness:200,damping:30});
  const [idx,setIdx]=useState(0);
  const touched=useRef(false);
  const inView=useInView(ref,{once:true,margin:"-25% 0px"});
  const cards=()=>Array.from(ref.current?.querySelectorAll<HTMLElement>("[data-card]")??[]);
  const go=(i:number)=>{
    const el=ref.current,card=cards()[Math.max(0,Math.min(PROJECTS.length-1,i))];
    if(!el||!card)return;
    el.scrollTo({left:Math.max(0,card.offsetLeft-20),behavior:"smooth"});
  };
  useEffect(()=>{
    const el=ref.current;if(!el)return;
    let raf=0;
    const onScroll=()=>{
      if(raf)return;
      raf=requestAnimationFrame(()=>{
        raf=0;
        const left=el.scrollLeft+28;
        let best=0,bd=Infinity;
        cards().forEach((c,i)=>{const d=Math.abs(c.offsetLeft-left);if(d<bd){bd=d;best=i;}});
        setIdx(best);
      });
    };
    el.addEventListener("scroll",onScroll,{passive:true});
    return()=>{cancelAnimationFrame(raf);el.removeEventListener("scroll",onScroll);};
  },[]);
  // teach the gesture once: subtle horizontal nudge when the carousel comes into view
  useEffect(()=>{
    const el=ref.current;
    if(!inView||!el||touched.current||window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const a=setTimeout(()=>{if(!touched.current)el.scrollTo({left:56,behavior:"smooth"});},450);
    const b=setTimeout(()=>{if(!touched.current)el.scrollTo({left:0,behavior:"smooth"});},1050);
    return()=>{clearTimeout(a);clearTimeout(b);};
  },[inView]);
  // mouse drag for tablets with trackpads / narrow desktop windows
  const drag=useRef<{x:number;left:number;moved:boolean}|null>(null);
  const suppressClick=useRef(false);
  const onPointerDown=(e:React.PointerEvent<HTMLDivElement>)=>{
    touched.current=true;
    if(e.pointerType!=="mouse")return;
    drag.current={x:e.clientX,left:e.currentTarget.scrollLeft,moved:false};
    e.currentTarget.style.scrollSnapType="none";
  };
  const onPointerMove=(e:React.PointerEvent<HTMLDivElement>)=>{
    const d=drag.current;if(!d)return;
    const dx=e.clientX-d.x;
    if(Math.abs(dx)>4)d.moved=true;
    e.currentTarget.scrollLeft=d.left-dx;
  };
  const endDrag=(e:React.PointerEvent<HTMLDivElement>)=>{
    const d=drag.current;if(!d)return;
    drag.current=null;
    const el=e.currentTarget;
    el.style.scrollSnapType="";
    if(d.moved){
      suppressClick.current=true;
      setTimeout(()=>{suppressClick.current=false;},0);
      const dx=e.clientX-d.x;
      go(idx+(dx<-60?1:dx>60?-1:0));
    }
  };
  return (
    <section className="relative overflow-hidden border-y py-14 md:py-20" style={{borderColor:BRD}}>
      <CircuitBg opacity={0.02}/>
      <div className="relative mb-6 flex items-end justify-between gap-4 px-5 md:mb-8 md:px-10">
        <div>
          <TypeBot text={`${sectionNo("work")} / ${t("SELECTED PROJECTS","AUSGEWÄHLTE PROJEKTE")}`} speed={24} style={{fontFamily:MN,fontSize:"12.5px",color:"rgba(255,255,255,0.7)",letterSpacing:"0.24em"}}/>
          <p className="mt-2.5 flex items-center gap-2" style={{fontFamily:MN,fontSize:"11.5px",color:"rgba(255,255,255,0.72)",letterSpacing:"0.12em"}}>
            {t("HORIZONTAL SWIPE · 01–05","HORIZONTAL WISCHEN · 01–05")} <motion.span animate={{x:[0,6,0]}} transition={{duration:1.4,repeat:Infinity,ease:"easeInOut"}}>→</motion.span>
          </p>
        </div>
        <span style={{fontFamily:BG,fontWeight:900,fontSize:"1.9rem",letterSpacing:"-0.04em",lineHeight:1}}>
          {String(idx+1).padStart(2,"0")}<span style={{color:"rgba(255,255,255,0.46)"}}>/{String(PROJECTS.length).padStart(2,"0")}</span>
        </span>
      </div>
      <div ref={ref} role="region" aria-roledescription="carousel" aria-label="Selected projects" tabIndex={0}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag} onPointerLeave={endDrag}
        onKeyDown={e=>{if(e.key==="ArrowRight"){e.preventDefault();go(idx+1);}if(e.key==="ArrowLeft"){e.preventDefault();go(idx-1);}}}
        onTouchStart={()=>{touched.current=true;}}
        onClickCapture={e=>{if(suppressClick.current){e.preventDefault();e.stopPropagation();}}}
        className="work-swipe relative flex w-full snap-x snap-proximity gap-3.5 overflow-x-auto overflow-y-hidden px-5 pb-6 pt-2 outline-none scroll-pl-5"
        style={{["--cw" as string]:"min(77vw,500px)",scrollbarWidth:"none",WebkitOverflowScrolling:"touch",overscrollBehaviorX:"contain",touchAction:"pan-x pan-y"} as React.CSSProperties}>
        {PROJECTS.map((project,i)=>(
          <CarouselSlot key={project.num} progress={scrollXProgress} i={i}>
            <WorkPanel project={project} i={i} mobile/>
          </CarouselSlot>
        ))}
        <div aria-hidden className="w-2 shrink-0"/>
      </div>
      <div className="relative mt-2 flex items-center gap-3 px-5 md:mt-4 md:gap-4 md:px-10">
        <button aria-label="Previous project" onClick={()=>{touched.current=true;go(idx-1);}} disabled={idx===0}
          className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/25 bg-white/[0.03] text-white transition-all active:scale-90 disabled:opacity-25" style={{fontFamily:MN}}>←</button>
        <div className="flex flex-1 items-center gap-1.5">
          {PROJECTS.map((p,i)=>(
            <button key={p.num} aria-label={`Go to project ${i+1}`} onClick={()=>{touched.current=true;go(i);}} className="flex h-11 flex-1 items-center">
              <motion.span className="block h-[2.5px] w-full origin-left bg-white" animate={{opacity:i===idx?1:0.2,scaleY:i===idx?1.5:1}} transition={{duration:0.3}}/>
            </button>
          ))}
        </div>
        <button aria-label="Next project" onClick={()=>{touched.current=true;go(idx+1);}} disabled={idx===PROJECTS.length-1}
          className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/25 bg-white/[0.03] text-white transition-all active:scale-90 disabled:opacity-25" style={{fontFamily:MN}}>→</button>
      </div>
      <div className="mx-5 mt-2 h-[2px] overflow-hidden bg-white/10 md:mx-10"><motion.div className="h-full origin-left bg-white/75" style={{scaleX:bar}}/></div>
    </section>
  );
}

export function WorkSection() {
  return <div id="work">{SIMPLE?<WorkCarousel/>:<WorkTrack/>}</div>;
}

export function WorkTrack() {
  const ref=useRef<HTMLElement>(null);
  const mobile=useMediaQuery("(max-width: 767px)");
  const {scrollYProgress}=useScroll({target:ref,offset:["start start","end end"]});
  const cardVw=mobile?84:76;
  const gapVw=mobile?4:2;
  const padVw=8;
  const overflowVw=Math.max(0,PROJECTS.length*cardVw+(PROJECTS.length-1)*gapVw+padVw*2-100);
  const x=useTransform(scrollYProgress,[0,1],["0vw",`${-overflowVw}vw`]);
  const progress=useTransform(scrollYProgress,[0,1],["0%","100%"]);
  return (
      <section ref={ref} className="relative" style={{height:`${100+(PROJECTS.length-1)*(mobile?60:78)}vh`}}>
        <div className="sticky top-0 h-[100svh] overflow-hidden border-y" style={{borderColor:BRD}}>
          <CircuitBg opacity={0.02}/><HUDFrame label="01_SELECTED_WORK" sublabel="DIRECT_SCROLL_MAPPING · NO_SPRING_LAG"/>
          <div className="absolute left-5 right-5 top-20 z-20 flex items-center justify-between md:left-14 md:right-14 md:top-7">
            <TypeBot text={`${sectionNo("work")} / ${t("SELECTED PROJECTS","AUSGEWÄHLTE PROJEKTE")}`} speed={24} style={{fontFamily:MN,fontSize:"clamp(11px,2.8vw,12.5px)",color:"rgba(255,255,255,0.7)",letterSpacing:"0.22em"}}/>
            <span style={{fontFamily:MN,fontSize:"clamp(11px,2.8vw,12.5px)",color:"rgba(255,255,255,0.68)",letterSpacing:"0.12em"}}>SCROLL ↓ / TRACK →</span>
          </div>
          <motion.div className="flex h-full items-center gap-[4vw] px-[8vw] pb-12 pt-28 will-change-transform md:gap-[2vw] md:pb-8 md:pt-24" style={{x}}>
            {PROJECTS.map((project,i)=>(
              <CoverflowSlot key={project.num} progress={scrollYProgress} i={i}>
                <WorkPanel project={project} i={i} mobile={mobile}/>
              </CoverflowSlot>
            ))}
          </motion.div>
          <div className="absolute bottom-6 left-5 right-5 z-20 flex items-center gap-4 md:bottom-5 md:left-14 md:right-14">
            <span style={{fontFamily:MN,fontSize:"11.5px",color:"rgba(255,255,255,0.58)"}}>01</span>
            <div className="h-px flex-1 overflow-hidden bg-white/10"><motion.div className="h-full bg-white" style={{width:progress}}/></div>
            <span style={{fontFamily:MN,fontSize:"11.5px",color:"rgba(255,255,255,0.58)"}}>{String(PROJECTS.length).padStart(2,"0")}</span>
          </div>
        </div>
      </section>
  );
}

/* ─── INTERACTIVE KINEMATICS LAB ─────────────────────────────────── */
export function KinematicsLab() {
  const [angles,setAngles]=useState([34,58,-42]);
  const [auto,setAuto]=useState(!SIMPLE);
  const [dragging,setDragging]=useState(false);
  const svgRef=useRef<SVGSVGElement>(null);
  const trail=useRef<Array<[number,number]>>([]);
  const inView=useInView(svgRef,{margin:"-10% 0px"});
  const rad=(deg:number)=>deg*Math.PI/180;
  const base={x:122,y:252},lengths=[104,82,58];
  const LIM:[number,number][]=[[-10,145],[-100,110],[-100,110]];
  const a1=rad(angles[0]),a2=a1+rad(angles[1]),a3=a2+rad(angles[2]);
  const j2={x:base.x+Math.cos(a1)*lengths[0],y:base.y-Math.sin(a1)*lengths[0]};
  const j3={x:j2.x+Math.cos(a2)*lengths[1],y:j2.y-Math.sin(a2)*lengths[1]};
  const ee={x:j3.x+Math.cos(a3)*lengths[2],y:j3.y-Math.sin(a3)*lengths[2]};
  trail.current.push([ee.x,ee.y]);
  if(trail.current.length>70)trail.current.shift();
  const stopAuto=()=>setAuto(false);
  const update=(i:number,value:number)=>{stopAuto();setAngles(current=>current.map((angle,index)=>index===i?value:angle));};

  // idle demo: smooth joint-space motion while nobody is interacting
  useEffect(()=>{
    if(!auto||!inView||window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    let raf=0,last=0;const t0=performance.now();
    const tick=(now:number)=>{
      // each step re-renders the lab's SVG: 30 fps on devices in the lite tier
      if(perf.lite&&now-last<32){raf=requestAnimationFrame(tick);return;}
      last=now;
      const t=(now-t0)/1000;
      setAngles([62+44*Math.sin(t*0.62),18+52*Math.sin(t*0.94+1.1),-28+56*Math.sin(t*0.78+2.3)]);
      raf=requestAnimationFrame(tick);
    };
    raf=requestAnimationFrame(tick);
    return()=>cancelAnimationFrame(raf);
  },[auto,inView]);

  // analytic IK: hold the current wrist orientation, solve the 2-link chain to the wrist
  const solveTo=(tx:number,ty:number)=>{
    const [L1,L2,L3]=lengths;
    const wx=tx-Math.cos(a3)*L3,wy=ty+Math.sin(a3)*L3;
    const dx=wx-base.x,dy=base.y-wy;
    const D=Math.min(L1+L2-0.5,Math.max(Math.abs(L1-L2)+1,Math.hypot(dx,dy)));
    const cl=(v:number)=>Math.min(1,Math.max(-1,v));
    const t1=Math.atan2(dy,dx)+Math.acos(cl((L1*L1+D*D-L2*L2)/(2*L1*D)));
    const t2=-(Math.PI-Math.acos(cl((L1*L1+L2*L2-D*D)/(2*L1*L2))));
    const deg=[t1,t2,a3-t1-t2].map(r=>{const d=r*180/Math.PI;return ((d+540)%360)-180;});
    setAngles(deg.map((d,i)=>Math.min(LIM[i][1],Math.max(LIM[i][0],d))));
  };
  const toSvg=(e:React.PointerEvent)=>{
    const svg=svgRef.current,m=svg?.getScreenCTM();
    if(!svg||!m)return null;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
    return {x:p.x,y:p.y};
  };
  const onDown=(e:React.PointerEvent<SVGSVGElement>)=>{
    const onHandle=(e.target as Element).closest("[data-drag]");
    if(e.pointerType!=="mouse"&&!onHandle)return;   // touch: only the handle captures, so the page still scrolls
    const p=toSvg(e);if(!p)return;
    stopAuto();setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    solveTo(p.x,p.y);
  };
  const onMove=(e:React.PointerEvent<SVGSVGElement>)=>{if(!dragging)return;const p=toSvg(e);if(p)solveTo(p.x,p.y);};
  const onUp=()=>setDragging(false);

  return (
    <section id="lab" data-theme="light" className="relative overflow-hidden px-5 py-16 md:px-14 md:py-40" style={{background:LIGHT_BG,color:"#0a0a0a"}}>
      <HexDotBg opacity={0.036} dark={false}/>
      <HUDFrame label="02_KINEMATICS_LAB" sublabel="FORWARD_KINEMATICS · 3DOF" dark={false}/>
      <div className="relative mx-auto max-w-screen-2xl">
        <div className="mb-8 grid gap-5 border-b pb-6 md:mb-16 md:gap-8 md:pb-8 lg:grid-cols-[1fr_0.8fr] lg:items-end" style={{borderColor:"rgba(0,0,0,0.12)"}}>
          <div>
            <TypeBot text={t("INTERACTIVE / ROBOT LAB","INTERAKTIV / ROBOTERLABOR")} speed={26} style={{fontFamily:MN,fontSize:"11.5px",color:"rgba(0,0,0,0.62)",letterSpacing:"0.3em"}}/>
            <h2 className="mt-4 md:mt-7" style={{fontFamily:BG,fontWeight:900,fontSize:"clamp(2.2rem,7.5vw,7.5rem)",letterSpacing:"-0.055em",lineHeight:0.84}}>
              <WordReveal text={t("MOVE THE","BEWEGEN SIE DIE")} stagger={0.08}/><br/><WordReveal text={t("MACHINE.","MASCHINE.")} delay={0.16} color="rgba(0,0,0,0.42)"/>
            </h2>
          </div>
          <p style={{fontFamily:BODY,fontSize:"clamp(15px,1.4vw,17px)",color:"rgba(0,0,0,0.74)",lineHeight:1.68,maxWidth:"55ch"}}>{t("Drag the gripper and an analytic inverse-kinematics solver computes every joint angle in real time, or set each joint directly with the sliders. It's a working engineering demo.","Ziehen Sie den Greifer: Ein analytischer Inverse-Kinematik-Solver berechnet jeden Gelenkwinkel in Echtzeit. Oder stellen Sie jedes Gelenk direkt mit den Schiebereglern ein – eine funktionierende Engineering-Demo.")}</p>
        </div>

        <ScanReveal dark={false}>
        <div className="grid overflow-hidden border border-black/15 bg-[#e8e4dc] lg:grid-cols-[1.35fr_0.65fr]">
          <div className="relative border-b border-black/10 p-3.5 sm:p-5 lg:min-h-[400px] lg:border-b-0 lg:border-r lg:p-8">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 md:mb-4">
              <span style={{fontFamily:MN,fontSize:"11px",color:"rgba(0,0,0,0.66)",letterSpacing:"0.16em"}}>{dragging?"IK SOLVER · TRACKING":auto?"FK SOLVER · AUTO DEMO":"FK SOLVER · XY PLANE"}</span>
              <span style={{fontFamily:MN,fontSize:"11px",color:"rgba(0,0,0,0.72)",letterSpacing:"0.1em"}}>X {(ee.x-base.x).toFixed(1)} · Y {(base.y-ee.y).toFixed(1)}</span>
            </div>
            <svg ref={svgRef} viewBox="0 0 480 300" className="h-[220px] w-full select-none sm:h-[290px] md:h-[350px]" fill="none" aria-label="Interactive three joint robot arm. Drag the gripper to move it."
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
              <defs><pattern id="kin-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" stroke="rgba(0,0,0,0.07)" strokeWidth=".6"/></pattern></defs>
              <rect width="480" height="300" fill="url(#kin-grid)"/>
              <path d="M28 252H452M122 270V28" stroke="rgba(0,0,0,0.13)" strokeDasharray="4 7"/>
              <path d={`M122 252 A244 244 0 0 1 366 8`} stroke="rgba(0,0,0,0.12)" strokeDasharray="5 9"/>
              <polyline points={trail.current.map(p=>p.join(",")).join(" ")} stroke="rgba(0,0,0,0.22)" strokeWidth="1" strokeDasharray="2 3"/>
              <rect x={base.x-34} y={base.y+14} width="68" height="10" fill="#111"/>
              <path d={`M${base.x} ${base.y}L${j2.x} ${j2.y}L${j3.x} ${j3.y}L${ee.x} ${ee.y}`} stroke="rgba(0,0,0,0.12)" strokeWidth="17" strokeLinecap="round" strokeLinejoin="round" transform="translate(3 4)"/>
              <path d={`M${base.x} ${base.y}L${j2.x} ${j2.y}L${j3.x} ${j3.y}L${ee.x} ${ee.y}`} stroke="#111" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round"/>
              <path d={`M${base.x} ${base.y}L${j2.x} ${j2.y}L${j3.x} ${j3.y}L${ee.x} ${ee.y}`} stroke="rgba(255,255,255,0.28)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="3 6"/>
              {[base,j2,j3].map((point,i)=><g key={i} transform={`translate(${point.x} ${point.y})`}>
                <circle r={i===0?16:13} fill="#e8e4dc" stroke="#111" strokeWidth="1.4"/><circle r={4} fill="#111"/>
                <g style={{transformBox:"fill-box",transformOrigin:"center",animation:`gs ${6+i*2}s linear infinite${i%2?" reverse":""}`}}><circle r={i===0?10:8} stroke="rgba(0,0,0,0.3)" strokeDasharray="3 3"/></g>
                <text x={18} y={-14} fill="rgba(0,0,0,0.5)" fontSize="10" fontFamily="DM Mono">J{i+1} {Math.round(angles[i])}°</text>
              </g>)}
              <g transform={`translate(${ee.x} ${ee.y}) rotate(${-a3*180/Math.PI})`}>
                <path d="M0 -7H10V-3H16M0 7H10V3H16" stroke="#111" strokeWidth="2.2"/>
              </g>
              <g transform={`translate(${ee.x} ${ee.y})`} data-drag="" style={{touchAction:"none"}}>
                <circle r="30" fill="transparent"/>
                <circle r={dragging?22:18} stroke="rgba(0,0,0,0.45)" strokeDasharray="2 5" style={{transition:"r .2s"}}/>
                {!dragging&&<circle r="18" stroke="rgba(0,0,0,0.5)" style={{transformBox:"fill-box",transformOrigin:"center",animation:"kinPulse 1.8s ease-out infinite"}}/>}
                <path d="M-12 0H12M0-12V12" stroke="#111"/>
                <circle r="3" fill="#111"/>
              </g>
              <text x="32" y="28" fill="rgba(0,0,0,0.42)" fontSize="10" fontFamily="DM Mono" letterSpacing="1.5">WORKSPACE ENVELOPE</text>
              <text x={ee.x+22} y={ee.y-14} fill="rgba(0,0,0,0.7)" fontSize="10" fontFamily="DM Mono">{dragging?"IK LOCK":"DRAG ME"}</text>
            </svg>
          </div>
          <div className="flex flex-col justify-between bg-[#111] p-5 text-white md:p-10">
            <div>
              <div className="mb-5 flex items-center justify-between gap-3 border-b border-white/10 pb-3.5 md:mb-8 md:pb-4">
                <span style={{fontFamily:MN,fontSize:"11.5px",color:"rgba(255,255,255,0.62)",letterSpacing:"0.18em"}}>{t("JOINT CONTROL","GELENKSTEUERUNG")}</span>
                <div className="flex gap-2">
                  <button onClick={()=>setAuto(a=>!a)} className="border px-3 py-1.5 transition-colors md:py-2" style={{fontFamily:MN,fontSize:"11.5px",letterSpacing:"0.12em",color:auto?"#111":"rgba(255,255,255,0.72)",background:auto?"#fff":"transparent",borderColor:auto?"#fff":"rgba(255,255,255,0.2)"}}>{auto?"■ AUTO":"▶ AUTO"}</button>
                  <button onClick={()=>{stopAuto();trail.current=[];setAngles([34,58,-42]);}} className="border border-white/20 px-3 py-1.5 transition-colors hover:border-white/50 md:py-2" style={{fontFamily:MN,fontSize:"11.5px",color:"rgba(255,255,255,0.72)",letterSpacing:"0.12em",background:"transparent"}}>RESET</button>
                </div>
              </div>
              <div className="space-y-5 md:space-y-9">
                {angles.map((angle,i)=>(
                  <label key={i} className="block">
                    <span className="mb-2 flex items-center justify-between md:mb-3">
                      <span style={{fontFamily:MN,fontSize:"12px",color:"rgba(255,255,255,0.7)",letterSpacing:"0.16em"}}>J{i+1} / {[t("BASE","BASIS"),t("ELBOW","ELLBOGEN"),t("WRIST","HANDGELENK")][i]}</span>
                      <span style={{fontFamily:BG,fontWeight:800,fontSize:"1.15rem",fontVariantNumeric:"tabular-nums"}}>{angle>0?"+":""}{Math.round(angle)}°</span>
                    </span>
                    <input aria-label={`Joint ${i+1} angle`} type="range" min={LIM[i][0]} max={LIM[i][1]} step={1} value={Math.round(angle)} onChange={event=>update(i,Number(event.target.value))} className="kin-range w-full"/>
                  </label>
                ))}
              </div>
            </div>
            <div className="mt-6 grid grid-cols-4 border-l border-t border-white/10 sm:grid-cols-2 md:mt-12">
              {[["X",ee.x-base.x],["Y",base.y-ee.y],["REACH",Math.hypot(ee.x-base.x,ee.y-base.y)],["DOF",3]].map(([label,value])=><div key={label as string} className="border-b border-r border-white/10 p-2.5 sm:p-4"><div style={{fontFamily:MN,fontSize:"10.5px",color:"rgba(255,255,255,0.58)",letterSpacing:"0.12em"}}>{label}</div><div className="mt-1 sm:mt-2" style={{fontFamily:BG,fontWeight:850,fontSize:"clamp(1rem,3vw,1.35rem)",fontVariantNumeric:"tabular-nums"}}>{typeof value==="number"&&label!=="DOF"?value.toFixed(1):value}</div></div>)}
            </div>
          </div>
        </div>
        </ScanReveal>
      </div>
    </section>
  );
}

/* ─── STATEMENT ──────────────────────────────────────────────────── */
export function Statement() {
  const ref=useRef<HTMLElement>(null);
  const {scrollYProgress}=useScroll({target:ref,offset:["start end","end start"]});
  const scale=useTransform(scrollYProgress,[0,0.4,0.6,1],[0.88,1,1,0.88]);
  const op=useTransform(scrollYProgress,[0,0.28,0.72,1],[0,1,1,0]);
  return (
    <section ref={ref} className="min-h-[70svh] md:min-h-[82svh] py-20 md:py-32 flex items-center justify-center overflow-hidden border-b" style={{borderColor:BRD,position:"relative"}}>
      <CircuitBg opacity={0.038}/><HexDotBg opacity={0.026}/>
      <GearDecor size={320} teeth={22} speed={52} opacity={0.038} x="-5%" y="-18%"/>
      <GearDecor size={200} teeth={16} speed={36} opacity={0.04} x="83%" y="58%" reverse/>
      <HUDFrame label="ENGINEERING_PHILOSOPHY"/>
      <div className="absolute inset-0 pointer-events-none" style={{background:"radial-gradient(ellipse 60% 50% at 50% 50%,rgba(255,255,255,0.016) 0%,transparent 100%)"}}/>
      <motion.div style={{scale,opacity:op}} className="px-6 md:px-14 text-center max-w-6xl">
        <div className="mb-12 flex items-center justify-center gap-3">
          <div style={{width:20,height:1,background:"rgba(255,255,255,0.14)"}}/>
          <TypeBot text={t("ENGINEERING PHILOSOPHY","ENGINEERING-PHILOSOPHIE")} delay={0.2} speed={28} style={{fontFamily:MN,fontSize:"11.5px",color:"rgba(255,255,255,0.74)",letterSpacing:"0.35em"}}/>
          <div style={{width:20,height:1,background:"rgba(255,255,255,0.14)"}}/>
        </div>
        <h2 style={{fontFamily:BG,fontWeight:900,letterSpacing:"-0.046em",lineHeight:0.86,fontSize:"clamp(2.05rem,8.2vw,9rem)"}}>
          <WordReveal text={t("Automation only","Automation zählt")} delay={0} stagger={0.1}/><br className="hidden md:block"/>{" "}
          <WordReveal text={t("counts when it","nur, wenn sie")} delay={0.22} stagger={0.068}/><br className="hidden md:block"/>{" "}
          <WordReveal text={t("works every time,","jedes Mal funktioniert,")} delay={0.46} stagger={0.068} color="rgba(255,255,255,0.58)"/><br className="hidden md:block"/>{" "}
          <WordReveal text={t("not just in demos.","nicht nur in Demos.")} delay={0.7} stagger={0.068} color="rgba(255,255,255,0.58)"/>
        </h2>
        <motion.div initial={{scaleX:0}} whileInView={{scaleX:1}} viewport={{once:false}} transition={{delay:1.1,duration:1.2,ease:[0.22,1,0.36,1]}} className="mt-14 mx-auto origin-left" style={{width:72,height:1,background:"rgba(255,255,255,0.18)"}}/>
      </motion.div>
    </section>
  );
}

/* ─── ABOUT ──────────────────────────────────────────────────────── */
export function About() {
  const ref=useRef<HTMLElement>(null);
  const isDesktop=useMediaQuery("(min-width: 1024px)");
  const {scrollYProgress}=useScroll({target:ref,offset:["start end","end start"]});
  const imgY=useTransform(scrollYProgress,[0,1],[-80,80]);
  const numY=useTransform(scrollYProgress,[0,1],[60,-60]);
  const STATS=ABOUT.stats;
  const [s1="",s2="",s3=""]=ABOUT.statement;
  const place=PROFILE.location.toUpperCase();
  const school=TIMELINE.find(e=>e.kind==="education")?.org.split("·")[0].trim().toUpperCase();
  return (
    <section ref={ref} id="about" data-theme="light" className="overflow-hidden" style={{background:LIGHT_BG,position:"relative"}}>
      <HexDotBg opacity={0.044} dark={false}/>
      <div className="absolute inset-0 pointer-events-none" style={{backgroundImage:"repeating-linear-gradient(45deg,rgba(0,0,0,0.016) 0px,rgba(0,0,0,0.016) 1px,transparent 1px,transparent 30px)"}}/>
      <HUDFrame label="02_ABOUT" dark={false}/>
      <GearDecor size={250} teeth={20} speed={44} opacity={0.05} dark={false} x="76%" y="5%"/>
      <GearDecor size={130} teeth={12} speed={28} opacity={0.044} dark={false} x="-2%" y="66%" reverse/>
      <motion.div style={{y:numY}} className="absolute right-0 top-0 pointer-events-none select-none overflow-hidden" aria-hidden>
        <span style={{fontFamily:BG,fontWeight:900,fontSize:"clamp(12rem,30vw,26rem)",color:"rgba(0,0,0,0.036)",lineHeight:1,letterSpacing:"-0.055em"}}>{sectionNo("about")}</span>
      </motion.div>
      <div className="relative px-5 md:px-14 py-20 md:py-36 max-w-screen-2xl mx-auto">
        <div className="flex justify-between items-baseline border-b pb-6 mb-12 md:pb-7 md:mb-20" style={{borderColor:"rgba(0,0,0,0.1)"}}>
          <TypeBot text={`${sectionNo("about")} / ${t("ABOUT","ÜBER MICH")}`} delay={0.1} speed={28} style={{fontFamily:MN,fontSize:"13.5px",color:"rgba(0,0,0,0.62)",letterSpacing:"0.26em"}}/>
          <span className="hidden sm:block" style={{fontFamily:MN,fontSize:"12.5px",color:"rgba(0,0,0,0.66)",letterSpacing:"0.12em"}}>{[place.split(",")[0],school].filter(Boolean).join(" · ")}</span>
        </div>
        <div className="mb-14 md:mb-24 max-w-6xl">
          <p style={{fontFamily:BG,fontWeight:900,letterSpacing:"-0.038em",fontSize:"clamp(2rem,5.2vw,4.8rem)",lineHeight:1.03,color:"#0a0a0a"}}>
            <WordReveal text={s1} delay={0} stagger={0.07}/>{" "}
            {s2&&<><WordReveal text={s2} delay={0.22} stagger={0.065}/>{" "}</>}
            {s3&&<WordReveal text={s3} delay={0.46} stagger={0.06}/>}
          </p>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 border-t border-l mb-12 md:mb-24" style={{borderColor:"rgba(0,0,0,0.08)"}}>
          {STATS.map((s,i)=>(
            <motion.div key={s.l} initial={{opacity:0,y:22}} whileInView={{opacity:1,y:0}} viewport={{once:false}} transition={{delay:i*0.07}} className="border-r border-b px-4 py-6 sm:px-6 sm:py-7 md:px-7 md:py-9" style={{borderColor:"rgba(0,0,0,0.08)"}}>
              <div style={{fontFamily:BG,fontWeight:900,fontSize:"clamp(2.05rem,6.5vw,3.8rem)",lineHeight:1,color:"#0a0a0a"}}><Counter to={s.to} suffix={s.suf}/></div>
              <div style={{fontFamily:MN,fontSize:"12.5px",color:"rgba(0,0,0,0.62)",marginTop:"10px",letterSpacing:"0.12em",lineHeight:1.5}}>{s.l.toUpperCase()}</div>
            </motion.div>
          ))}
        </div>
        <div className="grid gap-16 items-start lg:grid-cols-[1fr_400px]">
          {/* ── Left column ── */}
          <div className="flex flex-col gap-12">
            {/* Lede paragraph — BG font, large */}
            <motion.p initial={{opacity:0,y:18}} whileInView={{opacity:1,y:0}} viewport={{once:false}} transition={{duration:0.9,ease:[0.22,1,0.36,1]}}
              style={{fontFamily:BG,fontWeight:600,fontSize:"clamp(1.18rem,2.2vw,1.62rem)",letterSpacing:"-0.018em",lineHeight:1.52,color:"#0a0a0a"}}>
              {ABOUT.lede}
            </motion.p>

            {/* Two supporting paras — DM Mono, tighter */}
            <div className="space-y-5">
              {ABOUT.paragraphs.map((t,i)=>(
                <motion.p key={i} initial={{opacity:0,clipPath:"inset(0 100% 0 0)"}} whileInView={{opacity:1,clipPath:"inset(0 0% 0 0)"}} viewport={{once:false}} transition={{delay:i*0.14,duration:1.1,ease:[0.22,1,0.36,1]}}
                  style={{fontFamily:BODY,fontSize:"clamp(16px,1.35vw,18px)",color:"rgba(0,0,0,0.72)",lineHeight:1.75,maxWidth:"68ch"}}>{t}</motion.p>
              ))}
            </div>

            {/* Languages + social */}
            <div className="flex flex-col gap-8">
              {/* Languages */}
              <div>
                <div style={{fontFamily:MN,fontSize:"12.5px",color:"rgba(0,0,0,0.72)",letterSpacing:"0.22em",marginBottom:16}}>{t("LANGUAGES","SPRACHEN")}</div>
                <div className="flex flex-col gap-4">
                  {ABOUT.languages.map(({l,code,level,pct},i)=>(
                    <div key={l} className="flex items-center gap-4">
                      <span style={{fontFamily:MN,fontSize:"12.5px",color:"rgba(0,0,0,0.72)",letterSpacing:"0.14em",minWidth:24}}>{code}</span>
                      <div style={{flex:1,height:1,background:"rgba(0,0,0,0.08)",position:"relative",overflow:"hidden"}}>
                        <motion.div initial={{width:"0%"}} whileInView={{width:`${pct}%`}} viewport={{once:false}} transition={{delay:i*0.15+0.4,duration:1.1,ease:[0.22,1,0.36,1]}} style={{position:"absolute",top:0,left:0,height:"100%",background:"rgba(0,0,0,0.35)"}}/>
                      </div>
                      <span style={{fontFamily:BG,fontWeight:800,fontSize:"1rem",color:"#0a0a0a",letterSpacing:"-0.01em",minWidth:24}}>{level}</span>
                      <span style={{fontFamily:MN,fontSize:"12.5px",color:"rgba(0,0,0,0.72)",letterSpacing:"0.08em"}}>{l}</span>
                    </div>
                  ))}
                </div>
              </div>
              {/* Social links */}
              <div className="flex gap-6">
                {[{I:Linkedin,l:"LinkedIn",href:PROFILE.linkedin},{I:Github,l:"GitHub",href:PROFILE.github},{I:Mail,l:t("Email","E-Mail"),href:mailHref()}].filter(x=>x.href).map(({I,l,href})=>(
                  <a key={l} href={href} className="flex items-center gap-2 transition-opacity hover:opacity-100" style={{fontFamily:MN,fontSize:"13.5px",color:"rgba(0,0,0,0.68)",letterSpacing:"0.08em",opacity:0.8,textDecoration:"none"}}><I size={13}/> {l}</a>
                ))}
              </div>
            </div>
          </div>

          {/* ── Right column — minimized full portrait on mobile, architectural gallery plate on desktop ── */}
          <div className="mx-auto flex w-[74%] max-w-[260px] flex-col sm:max-w-[300px] lg:mx-0 lg:w-full lg:max-w-none">
            <div className="flex items-center justify-between border border-b-0 border-black/15 bg-[#e6e1d8] px-3 py-1.5 lg:hidden" style={{borderRadius:"2px 2px 0 0"}}>
              <span style={{fontFamily:MN,fontSize:"10px",color:"rgba(0,0,0,0.62)",letterSpacing:"0.18em"}}>ID // AF-01</span>
              <span style={{fontFamily:MN,fontSize:"10px",color:"rgba(0,0,0,0.48)",letterSpacing:"0.14em"}}>FULL FRAME</span>
            </div>
            <ScanReveal dark={false} className="aspect-[900/1067] overflow-hidden border border-black/15 bg-[#e6e1d8] lg:aspect-auto lg:h-[480px] lg:border-0" style={{borderRadius:"2px 2px 0 0"}}>
              <motion.div className="relative h-full lg:h-[128%]" style={{y:isDesktop?imgY:0}}>
                <ImageWithFallback src={alphinPhoto} alt={PROFILE.name} className="h-full w-full object-contain lg:object-cover lg:object-top" style={{filter:"contrast(1.06) brightness(0.95)"}}/>
              </motion.div>
              <HUDFrame dark={false} sublabel="SUBJECT_001·2026"/>
              <div className="hidden lg:flex absolute bottom-0 left-0 right-0 px-4 py-3 justify-between" style={{borderTop:"1px solid rgba(0,0,0,0.1)"}}>
                <TypeBot text={[PROFILE.name.toUpperCase(),school].filter(Boolean).join(" · ")} delay={0.3} speed={30} style={{fontFamily:MN,fontSize:"11.5px",color:"rgba(0,0,0,0.69)",letterSpacing:"0.12em"}}/>
                <span style={{fontFamily:MN,fontSize:"11.5px",color:"rgba(0,0,0,0.69)",letterSpacing:"0.12em"}}>{place}</span>
              </div>
            </ScanReveal>
            <div className="flex flex-col gap-1 border border-t-0 border-black/15 bg-[#e6e1d8] px-3 py-2.5 lg:hidden">
              <TypeBot text={[PROFILE.name.toUpperCase(),school].filter(Boolean).join(" · ")} delay={0.3} speed={30} style={{fontFamily:MN,fontSize:"10.5px",color:"rgba(0,0,0,0.75)",letterSpacing:"0.1em"}}/>
              <span style={{fontFamily:MN,fontSize:"10px",color:"rgba(0,0,0,0.58)",letterSpacing:"0.12em"}}>{place}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ─── TIMELINE ───────────────────────────────────────────────────── */
export function Timeline() {
  return (
    <section id="experience" className="overflow-hidden px-5 md:px-14 py-16 md:py-32 border-t" style={{borderColor:BRD,position:"relative"}}>
      <CircuitBg opacity={0.032}/>
      <GearDecor size={190} teeth={16} speed={38} opacity={0.042} x="88%" y="8%" reverse/>
      <HUDFrame label="03_EXPERIENCE"/>
      <div className="relative max-w-screen-xl mx-auto">
        <div className="flex justify-between items-baseline border-b pb-5 mb-6 md:pb-7 md:mb-20" style={{borderColor:BRD}}>
            <TypeBot text={`${sectionNo("experience")} / ${t("EXPERIENCE","ERFAHRUNG")}`} delay={0.1} speed={28} style={{fontFamily:MN,fontSize:"12.5px",color:"rgba(255,255,255,0.68)",letterSpacing:"0.26em"}}/>
        </div>
        {TIMELINE.map((item,i)=>(
          <motion.div key={item.id} initial={{opacity:0,y:26}} whileInView={{opacity:1,y:0}} viewport={{once:false,margin:"-12%"}} transition={{delay:i*0.07,duration:0.7,ease:[0.22,1,0.36,1]}} className="grid md:grid-cols-[minmax(170px,210px)_1fr] border-b" style={{borderColor:BRD}}>
            <div className="pt-5 pb-1.5 md:py-8 md:pr-10">
              <div style={{fontFamily:MN,fontWeight:600,fontSize:"clamp(0.85rem,1.6vw,1.1rem)",lineHeight:1,color:"rgba(255,255,255,0.58)",letterSpacing:"0.06em",whiteSpace:"nowrap"}}>{item.year}</div>
            </div>
            <div className="relative pb-6 pt-1 md:py-8 md:pl-12 md:border-l" style={{borderColor:BRD}}>
              <motion.span aria-hidden className="absolute -left-[5px] top-10 hidden h-[9px] w-[9px] rounded-full border border-white/60 bg-[#080808] md:block" initial={{scale:0}} whileInView={{scale:1}} viewport={{once:false}} transition={{delay:i*0.09+0.25,type:"spring",stiffness:300,damping:15}}/>
              <div className="mb-3 overflow-hidden md:mb-4">
                <motion.div initial={{y:"105%"}} whileInView={{y:"0%"}} viewport={{once:false,margin:"-15%"}} transition={{delay:i*0.08+0.14,duration:0.72,ease:[0.22,1,0.36,1]}}>
                  <div className="flex items-baseline gap-2.5 flex-wrap md:gap-4">
                    <TypeBot text={item.role} delay={i*0.1+0.2} speed={36} style={{fontFamily:BG,fontWeight:900,fontSize:"clamp(1.28rem,2.8vw,2.1rem)",letterSpacing:"-0.022em"}}/>
                    <span style={{fontFamily:MN,fontSize:"11.5px",color:"rgba(255,255,255,0.7)",letterSpacing:"0.08em",border:"1px solid rgba(255,255,255,0.18)",padding:"3px 9px",borderRadius:99}}>{item.org}</span>
                    <ChangeTag section="timeline" id={item.id}/>
                  </div>
                </motion.div>
              </div>
              <motion.p initial={{opacity:0,clipPath:"inset(0 100% 0 0)"}} whileInView={{opacity:1,clipPath:"inset(0 0% 0 0)"}} viewport={{once:false}} transition={{delay:i*0.08+0.3,duration:1.0,ease:[0.22,1,0.36,1]}} style={{fontFamily:BODY,fontSize:"clamp(14.5px,1.5vw,16.5px)",color:"rgba(255,255,255,0.76)",lineHeight:1.68,maxWidth:"92ch"}}>{item.detail}</motion.p>
            </div>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

/* ─── SKILLS ─────────────────────────────────────────────────────── */
export function Skills() {
  return (
    <section id="skills" className="overflow-hidden px-5 md:px-14 py-16 md:py-32 border-t" style={{borderColor:BRD,position:"relative"}}>
      <CircuitBg opacity={0.036}/><HexDotBg opacity={0.024}/>
      <HUDFrame label="04_SKILLS"/>
      <GearDecor size={240} teeth={20} speed={42} opacity={0.04} x="-4%" y="58%"/>
      <div className="relative">
        <div className="flex flex-wrap justify-between items-baseline gap-2 border-b pb-6 mb-10 md:pb-7 md:mb-20" style={{borderColor:BRD}}>
          <TypeBot text={`${sectionNo("skills")} / ${t("SKILLS & STACK","SKILLS & TOOLS")}`} delay={0.1} speed={28} style={{fontFamily:MN,fontSize:"12.5px",color:"rgba(255,255,255,0.68)",letterSpacing:"0.26em"}}/>
          <TypeBot text={t("ENGINEERING DOMAINS","FACHBEREICHE")} delay={0.4} speed={25} style={{fontFamily:MN,fontSize:"12.5px",color:"rgba(255,255,255,0.70)",letterSpacing:"0.12em"}}/>
        </div>
        <div className="grid md:grid-cols-[280px_1fr] gap-10 md:gap-16 items-start justify-items-center md:justify-items-stretch">
          <motion.div initial={{opacity:0,scale:0.9}} whileInView={{opacity:1,scale:1}} viewport={{once:false}} transition={{duration:1.0,ease:[0.22,1,0.36,1]}}>
            <SkillRadar/>
          </motion.div>
          <div className="grid w-full grid-cols-1 border-t border-l md:grid-cols-2" style={{borderColor:BRD}}>
            {SKILLS_DOMAINS.map((row,ri)=>(
              <motion.div key={row.label} initial={{opacity:0,y:22}} whileInView={{opacity:1,y:0}} viewport={{once:false}} transition={{delay:ri*0.08,duration:0.78,ease:[0.22,1,0.36,1]}}
                className="border-r border-b transition-colors duration-300" style={{borderColor:BRD}}
                onMouseEnter={e=>{(e.currentTarget as HTMLElement).style.background="rgba(255,255,255,0.02)";}}
                onMouseLeave={e=>{(e.currentTarget as HTMLElement).style.background="transparent";}}>
                <div className="px-4 pt-4 pb-3 md:px-7 md:pt-7 md:pb-4" style={{borderBottom:`1px solid ${BRD}`}}>
                  <div className="flex items-center gap-2.5">
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" style={{opacity:0.3}}><circle cx="5" cy="5" r="4" stroke="white" strokeWidth="0.8"/><circle cx="5" cy="5" r="2" stroke="white" strokeWidth="0.7"/></svg>
                    <TypeBot text={row.label.toUpperCase()} delay={ri*0.08} speed={30} style={{fontFamily:MN,fontSize:"11.5px",color:"rgba(255,255,255,0.7)",letterSpacing:"0.24em"}}/>
                    <span className="ml-auto flex items-center gap-2">
                      <ChangeTag section="skills" id={row.id}/>
                      <span style={{fontFamily:MN,fontSize:"10.5px",color:"rgba(255,255,255,0.46)",letterSpacing:"0.12em"}}>{Math.round(row.score*100)}%</span>
                    </span>
                  </div>
                  <div className="mt-2.5 h-[1.5px] w-full bg-white/[0.08] overflow-hidden">
                    <motion.div className="h-full bg-white/45" initial={{width:"0%"}} whileInView={{width:`${Math.round(row.score*100)}%`}} viewport={{once:false}} transition={{delay:0.2+ri*0.08,duration:0.9,ease:[0.22,1,0.36,1]}}/>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 px-4 py-4 md:gap-2.5 md:px-7 md:py-6">
                  {row.items.map((s,si)=>(
                    <motion.span key={s} initial={{opacity:0,scale:0.9}} whileInView={{opacity:1,scale:1}} viewport={{once:false}} transition={{delay:ri*0.06+si*0.04}}
                      className="px-2.5 py-1 md:px-3.5 md:py-1.5"
                      style={{fontFamily:BG,fontWeight:700,fontSize:"clamp(0.84rem,1.7vw,1.2rem)",letterSpacing:"-0.014em",border:`1px solid ${BRD}`,borderRadius:2,display:"inline-block"}}>{s}</motion.span>
                  ))}
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ─── AUTOMATION LOOP ────────────────────────────────────────────── */
export function SystemsLab() {
  return (
    <section className="relative overflow-hidden border-t px-5 py-20 md:px-14 md:py-32" style={{borderColor:BRD}}>
      <CircuitBg opacity={0.028}/>
      <HUDFrame label="05_AUTOMATION_LOOP" sublabel="PERCEPTION_TO_DEPLOYMENT"/>
      <motion.div
        className="absolute left-0 right-0 top-0 h-px"
        style={{background:"linear-gradient(90deg,transparent,rgba(255,255,255,0.5),transparent)"}}
        animate={{x:["-100%","100%"]}}
        transition={{duration:5,repeat:Infinity,repeatDelay:4,ease:"linear"}}
      />
      <div className="relative mx-auto max-w-screen-xl">
        <div className="mb-8 grid gap-5 border-b pb-6 md:mb-16 md:gap-8 md:pb-8 md:grid-cols-[1fr_1.2fr] md:items-end" style={{borderColor:BRD}}>
          <div>
            <TypeBot text={`${sectionNo("systems")} / ${t("AUTOMATION LOOP","AUTOMATIONSKREISLAUF")}`} speed={28} style={{fontFamily:MN,fontSize:"12.5px",color:"rgba(255,255,255,0.7)",letterSpacing:"0.26em"}}/>
            <h2 className="mt-4 md:mt-6" style={{fontFamily:BG,fontWeight:900,fontSize:"clamp(2.05rem,7vw,7rem)",letterSpacing:"-0.05em",lineHeight:0.84}}>
              {t("FROM SENSOR","VOM SENSOR")}<br/><span style={{color:"rgba(255,255,255,0.58)"}}>{t("TO SYSTEM.","ZUM SYSTEM.")}</span>
            </h2>
          </div>
          <motion.p initial={{opacity:0,y:20}} whileInView={{opacity:1,y:0}} viewport={{once:false}} transition={{duration:0.8}}
            style={{fontFamily:BODY,fontSize:"clamp(15px,1.4vw,17px)",color:"rgba(255,255,255,0.78)",lineHeight:1.68,maxWidth:"58ch"}}>
            {t("I work across the complete automation lifecycle. The interface below visualizes how I turn raw sensor data into simulated robot behavior, then a commissioned and documented workflow.","Ich arbeite über den gesamten Automatisierungszyklus. Die Übersicht unten zeigt, wie aus rohen Sensordaten simuliertes Roboterverhalten und daraus ein in Betrieb genommener, dokumentierter Workflow wird.")}
          </motion.p>
        </div>

        <div className="mb-3 flex items-center justify-between lg:hidden" style={{fontFamily:MN,fontSize:"10.5px",color:"rgba(255,255,255,0.55)",letterSpacing:"0.16em"}}>
          <span>{t("SWIPE STAGES →","PHASEN WISCHEN →")}</span>
          <span>01 — 0{AUTOMATION_PHASES.length}</span>
        </div>
        <div className="work-swipe -mx-5 flex snap-x snap-proximity gap-3 overflow-x-auto px-5 pb-2 lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-0 lg:overflow-visible lg:border-l lg:border-t lg:px-0 lg:pb-0" style={{borderColor:BRD,scrollbarWidth:"none"}}>
          {AUTOMATION_PHASES.map((project,i)=>(
            <motion.article
              key={project.id}
              initial={{opacity:0,y:34}}
              whileInView={{opacity:1,y:0}}
              viewport={{once:false,margin:"-10%"}}
              transition={{delay:i*0.1,duration:0.8,ease:[0.22,1,0.36,1]}}
              whileHover={{backgroundColor:"rgba(255,255,255,0.035)"}}
              className="group relative min-h-[290px] w-[82vw] max-w-[340px] shrink-0 snap-start overflow-hidden border p-5 md:min-h-[360px] md:p-9 lg:w-auto lg:max-w-none lg:border-0 lg:border-b lg:border-r"
              style={{borderColor:BRD}}
            >
              <motion.div className="absolute left-0 top-0 h-px bg-white" initial={{width:"0%"}} whileInView={{width:"100%"}} viewport={{once:false}} transition={{delay:0.35+i*0.12,duration:1.2}}/>
              <span style={{fontFamily:MN,fontSize:"12px",color:"rgba(255,255,255,0.74)",letterSpacing:"0.2em"}}>{project.id}</span>
              <div className="my-5 h-14 md:my-10 md:h-20">
                <svg viewBox="0 0 260 80" className="h-full w-full overflow-visible" fill="none" aria-hidden="true">
                  <path d="M0 58 H42 L58 22 H91 L108 58 H145 L160 35 H201 L216 58 H260" stroke="rgba(255,255,255,0.12)" strokeWidth="1"/>
                  <motion.path d="M0 58 H42 L58 22 H91 L108 58 H145 L160 35 H201 L216 58 H260" stroke="rgba(255,255,255,0.48)" strokeWidth="1.2" strokeDasharray="24 236" animate={{strokeDashoffset:[260,0]}} transition={{duration:3.4,repeat:Infinity,ease:"linear",delay:i*0.45}}/>
                  {[42,58,91,108,145,160,201,216].map((x,n)=><circle key={x} cx={x} cy={[58,22,22,58,58,35,35,58][n]} r="2.3" fill={n%3===i?"rgba(255,255,255,0.72)":"rgba(255,255,255,0.24)"}/>)}
                </svg>
              </div>
              <h3 style={{fontFamily:BG,fontWeight:900,fontSize:"clamp(1.45rem,3vw,2.6rem)",letterSpacing:"-0.035em",lineHeight:0.95}}>{project.title}</h3>
              <div className="mt-3 md:mt-4" style={{fontFamily:MN,fontSize:"12px",color:"rgba(255,255,255,0.62)",letterSpacing:"0.08em",lineHeight:1.6}}>{project.meta}</div>
              <p className="mt-4 md:mt-7" style={{fontFamily:BODY,fontSize:"clamp(14.5px,1.4vw,16px)",color:"rgba(255,255,255,0.76)",lineHeight:1.65}}>{project.body}</p>
              <ArrowUpRight size={16} className="absolute bottom-5 right-5 text-white/30 transition-all duration-300 group-hover:-translate-y-1 group-hover:translate-x-1 group-hover:text-white md:bottom-7 md:right-7"/>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}
