import type { Portfolio, Diff, CustomSection, Page, Layout, SectionStyle } from "./types";

export const VISUALS = ["manipulator", "circuit", "mobile-robot", "ai", "vehicle", "lab", "vision", "code"] as const;

export class ValidationError extends Error {}

const clean = (s: unknown, max = 1200) =>
  typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "";

const loc = (v: any, max = 1200) => {
  if (typeof v === "string") v = { en: v, de: v };
  const en = clean(v?.en, max);
  return { en, de: clean(v?.de, max) || en };
};

const slug = (s: string) =>
  clean(s)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "item";

const clamp = (n: unknown, lo: number, hi: number, d: number) =>
  Number.isFinite(Number(n)) ? Math.min(hi, Math.max(lo, Number(n))) : d;

const url = (s: unknown) => {
  let str = clean(s, 300);
  if (!str) return "";
  if (!/^https?:\/\//i.test(str)) str = `https://${str}`;
  try {
    const u = new URL(str);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href.replace(/\/$/, "") : "";
  } catch {
    return "";
  }
};

const VALID_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
function withIds<T extends { _id?: unknown }>(list: T[], key: (item: Omit<T, "_id">) => string) {
  const seen = new Map<string, number>();
  return list.map(({ _id, ...item }) => {
    let id = typeof _id === "string" && VALID_ID.test(_id) ? _id : slug(key(item));
    const n = (seen.get(id) || 0) + 1;
    seen.set(id, n);
    if (n > 1) id = `${id}-${n}`;
    return { id, ...item };
  });
}

const suffix = (v: any) => {
  if (typeof v === "string") v = { en: v, de: v };
  const one = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trimEnd().slice(0, 8) : "");
  const en = one(v?.en);
  return { en, de: one(v?.de) || en };
};

const head = (s: string) => s.split("·")[0];
const list = <T = any>(v: unknown, max: number): T[] => (Array.isArray(v) ? v.slice(0, max) : []);

export function normalizePortfolio(raw: any, fallback?: Portfolio | null): Portfolio {
  if (!raw || typeof raw !== "object") throw new ValidationError("portfolio must be a JSON object");
  const fb = fallback || ({} as Partial<Portfolio>);
  const p = raw.profile || {};
  const name = clean(p.name, 80);
  if (!name) throw new ValidationError("profile.name is missing: the resume must state a name");

  const fbL = (v: any, f?: { en: string; de: string }) => (loc(v).en ? loc(v) : f || { en: "", de: "" });
  const email = clean(p.email, 120);
  const profile = {
    name,
    headline: fbL(p.headline, fb.profile?.headline),
    location: fbL(p.location, fb.profile?.location),
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : fb.profile?.email || "",
    phone: clean(p.phone, 40),
    linkedin: url(p.linkedin),
    github: url(p.github),
    website: url(p.website),
    availability: fbL(p.availability, fb.profile?.availability),
    status: fbL(p.status, fb.profile?.status),
  };

  const roles = list(raw.roles, 6).map((r) => loc(r, 80)).filter((r) => r.en);
  if (!roles.length) roles.push(profile.headline.en ? profile.headline : { en: "Engineer", de: "Ingenieur" });

  const a = raw.about || {};
  const about = {
    statement: list(a.statement, 3).map((s) => loc(s, 80)).filter((s) => s.en),
    lede: fbL(a.lede, fb.about?.lede),
    paragraphs: list(a.paragraphs, 4).map((s) => loc(s, 700)).filter((s) => s.en),
    stats: list(a.stats, 4)
      .map((s) => ({ value: Math.round(clamp(s?.value, 0, 999, 0)), suffix: suffix(s?.suffix), label: loc(s?.label, 40) }))
      .filter((s) => s.label.en),
    languages: list(a.languages, 6)
      .map((l) => ({ name: loc(l?.name, 30), code: clean(l?.code, 4).toUpperCase(), level: clean(l?.level, 16), pct: Math.round(clamp(l?.pct, 5, 100, 50)) }))
      .filter((l) => l.name.en),
  };
  if (about.statement.length === 0) about.statement = fb.about?.statement || [profile.headline];

  const projects = withIds(
    list(raw.projects, 10)
      .map((x) => ({
        _id: x?.id,
        title: loc(x?.title, 90),
        short: loc(x?.short || x?.title, 40),
        type: loc(x?.type, 90),
        year: loc(x?.year, 20),
        spec: loc(x?.spec, 80),
        desc: loc(x?.desc, 600),
        tags: list(x?.tags, 6).map((t) => loc(t, 30)).filter((t) => t.en),
        visual: (VISUALS as readonly string[]).includes(x?.visual) ? x.visual : "circuit",
        _image: x && "image" in x ? url(x.image) : undefined,
      }))
      .filter((x) => x.title.en),
    (x) => x.title.en,
  ).map(({ _image, ...x }) => {
    // a resume parse knows nothing of uploaded pictures: keep the live one for the same project
    const image = _image ?? fb.projects?.find((p) => p.id === x.id)?.image ?? "";
    return image ? { ...x, image } : x; // absent rather than empty, so older versions don't all read as changed
  });
  if (!projects.length) throw new ValidationError("no projects found: the site needs at least one project");

  const timeline = withIds(
    list(raw.timeline, 12)
      .map((x) => ({
        _id: x?.id,
        period: loc(x?.period, 30),
        role: loc(x?.role, 90),
        org: loc(x?.org, 90),
        detail: loc(x?.detail, 900),
        kind: (x?.kind === "education" ? "education" : "work") as "work" | "education",
      }))
      .filter((x) => x.role.en),
    (x) => head(x.org.en) || x.role.en,
  );

  const skills = withIds(
    list(raw.skills, 6)
      .map((x) => ({
        _id: x?.id,
        label: loc(x?.label, 30),
        score: Math.round(clamp(x?.score, 0.3, 1, 0.8) * 100) / 100,
        items: list(x?.items, 8).map((s) => clean(s, 40)).filter(Boolean),
      }))
      .filter((x) => x.label.en && x.items.length),
    (x) => x.label.en,
  );
  if (skills.length < 3) throw new ValidationError("at least three skill domains are needed for the skills radar");

  let phases = withIds(
    list(raw.phases, 3).map((x) => ({ _id: x?.id, title: loc(x?.title, 40), meta: loc(x?.meta, 80), body: loc(x?.body, 400) })).filter((x) => x.title.en),
    (x) => x.title.en,
  );
  if (phases.length < 3 && fb.phases) phases = fb.phases;

  // missing entirely (an older version or a resume parse that knows nothing of them): keep the live ones
  const sections = normalizeSections(raw.sections ?? fb.sections);
  const pages = normalizePages(raw.pages ?? fb.pages, projects.map((x) => x.id));
  const layout = normalizeLayout(raw.layout ?? fb.layout, sections.map((s) => s.id));
  return { schemaVersion: 1, profile, roles, about, projects, timeline, skills, phases, sections, pages, layout };
}

/* ─── extra sections, pages, layout ───────────────────────────────── */
export const SECTION_STYLES = ["cards", "list", "timeline"] as const;
/* the site's own sections, in their default order; hero and footer always stay first and last */
export const BUILTIN_SECTIONS = ["work", "lab", "statement", "anatomy", "about", "experience", "skills", "systems", "contact"] as const;

/* keeps line breaks: page bodies use them for paragraphs, headings and bullets */
const text = (v: any, max: number) => {
  if (typeof v === "string") v = { en: v, de: v };
  const one = (s: unknown) => (typeof s === "string" ? s.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/[ \t]+/g, " ").trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : "");
  const en = one(v?.en);
  return { en, de: one(v?.de) || en };
};

function normalizeSections(v: unknown): CustomSection[] {
  return withIds(
    list<any>(v, 12)
      .map((s) => ({
        _id: s?.id,
        source: (s?.source === "resume" ? "resume" : "admin") as CustomSection["source"],
        title: loc(s?.title, 60),
        kicker: loc(s?.kicker, 60),
        style: ((SECTION_STYLES as readonly string[]).includes(s?.style) ? s.style : "cards") as SectionStyle,
        items: withIds(
          list<any>(s?.items, 30)
            .map((x) => ({ _id: x?.id, title: loc(x?.title, 120), subtitle: loc(x?.subtitle, 120), date: loc(x?.date, 30), desc: loc(x?.desc, 800), url: url(x?.url), tags: list(x?.tags, 8).map((t) => loc(t, 30)).filter((t) => t.en) }))
            .filter((x) => x.title.en),
          (x) => x.title.en,
        ),
      }))
      .filter((s) => s.title.en),
    (s) => s.title.en,
  );
}

function normalizePages(v: unknown, projectIds: string[]): Page[] {
  return withIds(
    list<any>(v, 30)
      .map((p) => ({
        _id: typeof p?.id === "string" ? slug(p.id) : undefined,
        title: loc(p?.title, 100),
        kicker: loc(p?.kicker, 60),
        summary: loc(p?.summary, 400),
        body: text(p?.body, 20000),
        cover: ((VISUALS as readonly string[]).includes(p?.cover) ? p.cover : "") as Page["cover"],
        ...(url(p?.coverUrl) ? { coverUrl: url(p.coverUrl) } : {}),
        projectId: projectIds.includes(p?.projectId) ? p.projectId : "",
        published: p?.published !== false,
      }))
      .filter((p) => p.title.en),
    (p) => p.title.en,
  );
}

function normalizeLayout(v: any, sectionIds: string[]): Layout {
  const known = [...BUILTIN_SECTIONS, ...sectionIds.map((id) => `custom:${id}`)];
  const order = [...new Set(list<string>(v?.order, 60).filter((id) => known.includes(id)))];
  // anything not placed yet: built-ins at their default spot, new custom sections just before contact
  for (const id of known) {
    if (order.includes(id)) continue;
    const def = (BUILTIN_SECTIONS as readonly string[]).indexOf(id);
    const after = def > 0 ? order.indexOf(BUILTIN_SECTIONS[def - 1]) : -1;
    const contact = order.indexOf("contact");
    order.splice(def >= 0 ? after + 1 : contact >= 0 ? contact : order.length, 0, id);
  }
  return { order, hidden: [...new Set(list<string>(v?.hidden, 60).filter((id) => known.includes(id)))] };
}

const canon = (v: any): any =>
  Array.isArray(v)
    ? v.map(canon)
    : v && typeof v === "object"
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])]))
      : v;
const eq = (a: any, b: any) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const SECTIONS = { projects: "project", timeline: "entry", skills: "skill domain", phases: "method step" } as const;
const itemLabel = (item: any) => item?.title?.en || item?.role?.en || item?.label?.en || item?.id;
export { slug };

export function diffPortfolio(prev: Portfolio | null | undefined, next: Portfolio): Diff & { summary: string[] } {
  const out: Diff & { summary: string[] } = { summary: [] };
  if (!prev) return out;

  for (const [key, noun] of Object.entries(SECTIONS)) {
    const a = new Map(((prev as any)[key] || []).map((x: any) => [x.id, x]));
    const b = new Map(((next as any)[key] || []).map((x: any) => [x.id, x]));
    const added = [...b.keys()].filter((id) => !a.has(id)) as string[];
    const removed = [...a.keys()].filter((id) => !b.has(id)) as string[];
    const changed = [...b.keys()].filter((id) => a.has(id) && !eq(a.get(id), b.get(id))) as string[];
    if (added.length || removed.length || changed.length) (out as any)[key] = { added, removed, changed };
    for (const id of added) out.summary.push(`+ ${noun}: ${itemLabel(b.get(id))}`);
    for (const id of changed) out.summary.push(`~ ${noun}: ${itemLabel(b.get(id))}`);
    for (const id of removed) out.summary.push(`- ${noun}: ${itemLabel(a.get(id))}`);
  }

  const fieldDiff = (key: "profile" | "about", a: any = {}, b: any = {}) => {
    const changed = Object.keys({ ...a, ...b }).filter((k) => !eq(a[k], b[k]));
    if (changed.length) {
      out[key] = { added: [], removed: [], changed };
      out.summary.push(`~ ${key}: ${changed.join(", ")}`);
    }
  };
  fieldDiff("profile", prev.profile, next.profile);
  fieldDiff("about", prev.about, next.about);

  // extra sections: a section and its items both count, as "section/item" ids
  const flat = (doc: Portfolio) => new Map((doc.sections || []).flatMap((s) => [[s.id, { ...s, items: [] }] as [string, any], ...s.items.map((x) => [`${s.id}/${x.id}`, x] as [string, any])]));
  const sa = flat(prev), sb = flat(next);
  const sec = { added: [...sb.keys()].filter((id) => !sa.has(id)), removed: [...sa.keys()].filter((id) => !sb.has(id)), changed: [...sb.keys()].filter((id) => sa.has(id) && !eq(sa.get(id), sb.get(id))) };
  if (sec.added.length || sec.removed.length || sec.changed.length) out.sections = sec;
  for (const [k, ids] of [["+", sec.added], ["~", sec.changed], ["-", sec.removed]] as const)
    for (const id of ids) out.summary.push(`${k} ${id.includes("/") ? "section item" : "section"}: ${itemLabel((k === "-" ? sa : sb).get(id))}`);

  const pa = new Map((prev.pages || []).map((p) => [p.id, p])), pb = new Map((next.pages || []).map((p) => [p.id, p]));
  const pg = { added: [...pb.keys()].filter((id) => !pa.has(id)), removed: [...pa.keys()].filter((id) => !pb.has(id)), changed: [...pb.keys()].filter((id) => pa.has(id) && !eq(pa.get(id), pb.get(id))) };
  if (pg.added.length || pg.removed.length || pg.changed.length) out.pages = pg;
  for (const [k, ids] of [["+", pg.added], ["~", pg.changed], ["-", pg.removed]] as const)
    for (const id of ids) out.summary.push(`${k} page: ${((k === "-" ? pa : pb).get(id) as Page).title.en}`);

  if (!eq(prev.layout || null, next.layout || null) && prev.layout) {
    out.layout = { added: [], removed: [], changed: ["order"] };
    out.summary.push("~ layout: section order or visibility");
  }

  const ra = (prev.roles || []).map((r) => r.en);
  const rb = (next.roles || []).map((r) => r.en);
  if (!eq(ra, rb)) {
    out.roles = { added: rb.filter((r) => !ra.includes(r)), removed: ra.filter((r) => !rb.includes(r)), changed: [] };
    out.summary.push(`~ headline roles: ${rb.join(" / ")}`);
  }
  return out;
}
