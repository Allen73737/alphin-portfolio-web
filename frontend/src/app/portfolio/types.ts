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
  projects: { id: string; title: L; short: L; type: L; year: L; spec: L; desc: L; tags: L[]; visual: Visual }[];
  timeline: { id: string; period: L; role: L; org: L; detail: L; kind: "work" | "education" }[];
  skills: { id: string; label: L; score: number; items: string[] }[];
  phases: { id: string; title: L; meta: L; body: L }[];
  meta?: { version?: number; builtAt?: string; source?: string; engine?: string; hash?: string; diff?: Diff };
};

/* per-section list of item ids that were added or changed in a build */
export type SectionKey = "profile" | "roles" | "about" | "projects" | "timeline" | "skills" | "phases";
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
