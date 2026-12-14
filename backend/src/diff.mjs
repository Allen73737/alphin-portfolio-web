/* What changed between two portfolio versions, per section and item id.
   The site uses it to mark NEW / UPDATED items; the build log uses the summary. */

/* compare by content, not key order: hand-edited JSON and the validator order fields differently */
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const eq = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const SECTIONS = { projects: "project", timeline: "entry", skills: "skill domain", phases: "method step" };
const label = (item) => item?.title?.en || item?.role?.en || item?.label?.en || item?.id;

export function diff(prev, next) {
  const out = { summary: [] };
  if (!prev) return out;

  for (const [key, noun] of Object.entries(SECTIONS)) {
    const a = new Map((prev[key] || []).map((x) => [x.id, x]));
    const b = new Map((next[key] || []).map((x) => [x.id, x]));
    const added = [...b.keys()].filter((id) => !a.has(id));
    const removed = [...a.keys()].filter((id) => !b.has(id));
    const changed = [...b.keys()].filter((id) => a.has(id) && !eq(a.get(id), b.get(id)));
    if (added.length || removed.length || changed.length) out[key] = { added, removed, changed };
    for (const id of added) out.summary.push(`+ ${noun}: ${label(b.get(id))}`);
    for (const id of changed) out.summary.push(`~ ${noun}: ${label(b.get(id))}`);
    for (const id of removed) out.summary.push(`- ${noun}: ${label(a.get(id))}`);
  }

  const fieldDiff = (key, a = {}, b = {}) => {
    const changed = Object.keys({ ...a, ...b }).filter((k) => !eq(a[k], b[k]));
    if (changed.length) {
      out[key] = { added: [], removed: [], changed };
      out.summary.push(`~ ${key}: ${changed.join(", ")}`);
    }
  };
  fieldDiff("profile", prev.profile, next.profile);
  fieldDiff("about", prev.about, next.about);

  const ra = (prev.roles || []).map((r) => r.en), rb = (next.roles || []).map((r) => r.en);
  if (!eq(ra, rb)) {
    out.roles = { added: rb.filter((r) => !ra.includes(r)), removed: ra.filter((r) => !rb.includes(r)), changed: [] };
    out.summary.push(`~ headline roles: ${rb.join(" / ")}`);
  }
  return out;
}

export const isEmpty = (d) => !d.summary?.length;
