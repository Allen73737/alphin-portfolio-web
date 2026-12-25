/* ─── PORTFOLIO DATA MODEL ───────────────────────────────────────────
   One JSON document drives every section of the site. The backend builds
   it from the resume; src/app/portfolio/default.json is the bundled copy
   used when no backend is reachable.                                   */

export type L = { en: string; de: string };

export type Visual = "manipulator" | "circuit" | "mobile-robot" | "ai" | "vehicle" | "lab" | "vision" | "code";

export type Portfolio = {
  schemaVersion: 1;
  profile: {
    name: string;
    headline: L;
    location: L;
    email: string;
    phone: string;
    linkedin: string;
    github: string;
    website: string;
    availability: L;
    status: L;
  };
  roles: L[];
  about: {
    statement: L[];
    lede: L;
    paragraphs: L[];
    stats: { value: number; suffix: L; label: L }[];
    languages: { name: L; code: string; level: string; pct: number }[];
  };
  /* image: an uploaded picture (URL) that replaces the visual theme */
  projects: { id: string; title: L; short: L; type: L; year: L; spec: L; desc: L; tags: L[]; visual: Visual; image?: string }[];
  timeline: { id: string; period: L; role: L; org: L; detail: L; kind: "work" | "education" }[];
  skills: { id: string; label: L; score: number; items: string[] }[];
  phases: { id: string; title: L; meta: L; body: L }[];
  /* extra sections: from resume headings (certifications, awards…) or made in the Studio */
  sections?: CustomSection[];
  /* standalone pages at /p/<id>, written in the Studio */
  pages?: Page[];
  /* section order and visibility, managed in the Studio */
  layout?: Layout;
  meta?: { version?: number; builtAt?: string; source?: string; engine?: string; hash?: string; diff?: Diff };
};

export type SectionStyle = "cards" | "list" | "timeline";
export type SectionItem = { id: string; title: L; subtitle: L; date: L; desc: L; url: string; tags: L[] };
/* "resume" sections are rebuilt from each upload (keeping their style and title); "admin" ones are never touched by uploads */
export type CustomSection = { id: string; source: "resume" | "admin"; title: L; kicker: L; style: SectionStyle; items: SectionItem[] };
/* body: blank line = new paragraph, "## " = heading, "- " = bullet */
export type Page = { id: string; title: L; kicker: L; summary: L; body: L; cover: Visual | ""; coverUrl?: string; projectId: string; published: boolean };
/* ids: built-in section keys (see BUILTIN_SECTIONS) or "custom:<section id>" */
export type Layout = { order: string[]; hidden: string[] };

/* per-section list of item ids that were added or changed in a build */
export type SectionKey = "profile" | "roles" | "about" | "projects" | "timeline" | "skills" | "phases" | "sections" | "pages" | "layout";
export type Diff = {
  [K in SectionKey]?: { added: string[]; removed: string[]; changed: string[] };
} & { summary?: string[] };

export type BuildEvent =
  | { type: "hello"; version: number | null; clients: number }
  | { type: "build:start"; jobId: string; source: string }
  | { type: "build:stage"; jobId: string; stage: string; label: string; progress: number }
  | { type: "build:log"; jobId: string; line: string }
  | { type: "build:done"; jobId: string; version: number; diff: Diff }
  | { type: "build:skip"; jobId: string; reason: string }
  | { type: "build:error"; jobId: string; error: string };
