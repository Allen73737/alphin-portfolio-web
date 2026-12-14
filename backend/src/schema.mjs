/* The shape Claude must return, and the validator every source
   (Claude, the text parser, hand-edited JSON) goes through before publishing. */

const str = { type: "string" };
const L = { type: "object", properties: { en: str, de: str }, required: ["en", "de"], additionalProperties: false };
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const arr = (items) => ({ type: "array", items });

export const VISUALS = ["manipulator", "circuit", "mobile-robot", "ai", "vehicle", "lab", "vision", "code"];

/* structured-output schema: every field required, empty string when the resume has nothing */
export const RESUME_SCHEMA = obj({
  profile: obj({ name: str, headline: L, location: L, email: str, phone: str, linkedin: str, github: str, website: str, availability: L, status: L }),
  roles: arr(L),
  about: obj({
    statement: arr(L),
    lede: L,
    paragraphs: arr(L),
    stats: arr(obj({ value: { type: "number" }, suffix: L, label: L })),
    languages: arr(obj({ name: L, code: str, level: str, pct: { type: "number" } })),
  }),
  projects: arr(obj({ title: L, short: L, type: L, year: L, spec: L, desc: L, tags: arr(L), visual: { type: "string", enum: VISUALS } })),
  timeline: arr(obj({ period: L, role: L, org: L, detail: L, kind: { type: "string", enum: ["work", "education"] } })),
  skills: arr(obj({ label: L, score: { type: "number" }, items: arr(str) })),
  phases: arr(obj({ title: L, meta: L, body: L })),
});

/* ─── normalize ─────────────────────────────────────────────────── */
export class ValidationError extends Error {}

const clean = (s, max = 1200) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
const loc = (v, max) => {
  if (typeof v === "string") v = { en: v, de: v };
  const en = clean(v?.en, max);
  return { en, de: clean(v?.de, max) || en };
};
const slug = (s) => clean(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "item";
const clamp = (n, lo, hi, d) => (Number.isFinite(Number(n)) ? Math.min(hi, Math.max(lo, Number(n))) : d);
const url = (s) => {
  s = clean(s, 300);
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href.replace(/\/$/, "") : "";
  } catch {
    return "";
  }
};
/* stable ids let the diff tell "changed" from "removed + added":
   keep an id the source already carries (hand-edited JSON), else derive
   one from the item's name. `_id` is the incoming id, if any. */
const VALID_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
function withIds(list, key) {
  const seen = new Map();
  return list.map(({ _id, ...item }) => {
    let id = typeof _id === "string" && VALID_ID.test(_id) ? _id : slug(key(item));
    const n = (seen.get(id) || 0) + 1;
    seen.set(id, n);
    if (n > 1) id = `${id}-${n}`;
    return { id, ...item };
  });
}
/* stat suffixes keep a leading space: "2" + " yrs" reads "2 yrs", "4" + "+" reads "4+" */
const suffix = (v) => {
  if (typeof v === "string") v = { en: v, de: v };
  const one = (s) => (typeof s === "string" ? s.replace(/\s+/g, " ").trimEnd().slice(0, 8) : "");
  const en = one(v?.en);
  return { en, de: one(v?.de) || en };
};
/* "Invite GmbH · Germany" → "Invite GmbH": the name, not the location */
const head = (s) => s.split("·")[0];
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

/* raw: anything shaped roughly like a portfolio. fallback: the live
   portfolio, used for fields the source left empty. */
export function normalize(raw, fallback) {
  if (!raw || typeof raw !== "object") throw new ValidationError("portfolio must be a JSON object");
  const fb = fallback || {};
  const p = raw.profile || {};
  const name = clean(p.name, 80);
  if (!name) throw new ValidationError("profile.name is missing: the resume must state a name");

  const fbL = (v, f) => (loc(v).en ? loc(v) : f || { en: "", de: "" });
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
        visual: VISUALS.includes(x?.visual) ? x.visual : "circuit",
      }))
      .filter((x) => x.title.en),
    (x) => x.title.en,
  );
  if (!projects.length) throw new ValidationError("no projects found: the site needs at least one project");

  const timeline = withIds(
    list(raw.timeline, 12)
      .map((x) => ({ _id: x?.id, period: loc(x?.period, 30), role: loc(x?.role, 90), org: loc(x?.org, 90), detail: loc(x?.detail, 900), kind: x?.kind === "education" ? "education" : "work" }))
      .filter((x) => x.role.en),
    (x) => head(x.org.en) || x.role.en,
  );

  const skills = withIds(
    list(raw.skills, 6)
      .map((x) => ({ _id: x?.id, label: loc(x?.label, 30), score: Math.round(clamp(x?.score, 0.3, 1, 0.8) * 100) / 100, items: list(x?.items, 8).map((s) => clean(s, 40)).filter(Boolean) }))
      .filter((x) => x.label.en && x.items.length),
    (x) => x.label.en,
  );
  if (skills.length < 3) throw new ValidationError("at least three skill domains are needed for the skills radar");

  let phases = withIds(
    list(raw.phases, 3).map((x) => ({ _id: x?.id, title: loc(x?.title, 40), meta: loc(x?.meta, 80), body: loc(x?.body, 400) })).filter((x) => x.title.en),
    (x) => x.title.en,
  );
  if (phases.length < 3) phases = fb.phases || phases;

  return { schemaVersion: 1, profile, roles, about, projects, timeline, skills, phases };
}
