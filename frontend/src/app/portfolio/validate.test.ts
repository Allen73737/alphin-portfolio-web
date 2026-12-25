// node --experimental-strip-types --test src/app/portfolio/validate.test.ts   (pnpm --filter @portfolio/frontend test)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizePortfolio, diffPortfolio, BUILTIN_SECTIONS } from "./validate.ts";

const seed = JSON.parse(readFileSync(new URL("./default.json", import.meta.url), "utf8"));

test("a version made before the builder gets the default layout and no extras", () => {
  const n = normalizePortfolio(seed, null);
  assert.deepEqual(n.layout!.order, [...BUILTIN_SECTIONS]);
  assert.deepEqual(n.layout!.hidden, []);
  assert.deepEqual(n.sections, []);
  assert.deepEqual(n.pages, []);
});

test("layout keeps the admin's order, drops unknown ids, places what is missing", () => {
  const raw = { ...seed, sections: [{ id: "awards", title: "Awards", items: [{ title: "Best thesis" }] }], layout: { order: ["contact", "bogus", "about", "work"], hidden: ["lab", "bogus"] } };
  const { layout } = normalizePortfolio(raw, null);
  assert.equal(layout!.order.indexOf("bogus"), -1);
  assert.ok(layout!.order.indexOf("contact") < layout!.order.indexOf("about"), "admin order kept");
  assert.equal(layout!.order.indexOf("custom:awards"), layout!.order.indexOf("contact") - 1, "a new custom section lands just before contact");
  for (const id of BUILTIN_SECTIONS) assert.ok(layout!.order.includes(id), `${id} placed`);
  assert.deepEqual(layout!.hidden, ["lab"]);
});

test("sections are cleaned: style, empty items, unsafe links, stable ids", () => {
  const raw = { ...seed, sections: [{ title: "Certifications", style: "weird", items: [{ title: "AWS SA", url: "javascript:alert(1)" }, { title: "  " }, { id: "keep-me", title: "Kept", url: "example.com/x" }] }, { title: "" }] };
  const [sec, ...rest] = normalizePortfolio(raw, null).sections!;
  assert.equal(rest.length, 0, "untitled section dropped");
  assert.equal(sec.id, "certifications");
  assert.equal(sec.style, "cards");
  assert.equal(sec.source, "admin");
  assert.deepEqual(sec.items.map((x) => x.id), ["aws-sa", "keep-me"]);
  assert.equal(sec.items[0].url, "", "javascript: link removed");
  assert.equal(sec.items[1].url, "https://example.com/x");
});

test("pages keep line breaks, get safe addresses and only link real projects", () => {
  const raw = { ...seed, pages: [{ id: "My Case Study!", title: "Case", body: "Intro line\n\n## Heading\n- one\n- two", projectId: "does-not-exist" }, { title: "Second", projectId: seed.projects[0].id, published: false }] };
  const [a, b] = normalizePortfolio(raw, null).pages!;
  assert.equal(a.id, "my-case-study");
  assert.equal(a.body.en, "Intro line\n\n## Heading\n- one\n- two");
  assert.equal(a.projectId, "");
  assert.equal(a.published, true);
  assert.equal(b.id, "second");
  assert.equal(b.projectId, seed.projects[0].id);
  assert.equal(b.published, false);
});

test("a resume parse without extras keeps the live sections, pages and layout", () => {
  const live = normalizePortfolio({ ...seed, sections: [{ title: "Awards", items: [{ title: "Prize" }] }], pages: [{ title: "Story" }], layout: { order: ["about"], hidden: ["skills"] } }, null);
  const fromResume = { ...seed }; // the parser output for an older resume format: no extras at all
  const next = normalizePortfolio(fromResume, live);
  assert.deepEqual(next.sections, live.sections);
  assert.deepEqual(next.pages, live.pages);
  assert.deepEqual(next.layout, live.layout);
});

test("diff reports section items, pages and layout changes", () => {
  const before = normalizePortfolio({ ...seed, sections: [{ title: "Awards", items: [{ title: "Prize" }] }] }, null);
  const after = normalizePortfolio({ ...before, sections: [{ ...before.sections![0], items: [...before.sections![0].items, { title: "Medal" }] }], pages: [{ title: "Story" }], layout: { ...before.layout!, hidden: ["lab"] } }, null);
  const d = diffPortfolio(before, after);
  assert.deepEqual(d.sections!.added, ["awards/medal"]);
  assert.deepEqual(d.pages!.added, ["story"]);
  assert.ok(d.layout);
  assert.ok(d.summary.some((s) => s === "+ section item: Medal"));
  assert.ok(d.summary.some((s) => s === "+ page: Story"));
});

test("uploaded project images survive a resume re-parse, can be removed, and old versions don't all read as changed", () => {
  const id = seed.projects[0].id;
  const live = normalizePortfolio({ ...seed, projects: seed.projects.map((p: any, i: number) => (i ? p : { ...p, image: "https://parsefiles.back4app.com/app/img-1.webp" })) }, null);
  assert.equal(live.projects[0].image, "https://parsefiles.back4app.com/app/img-1.webp");
  assert.equal("image" in live.projects[1], false, "no empty image key");
  const reparsed = normalizePortfolio({ ...seed }, live); // the parser output has no images
  assert.equal(reparsed.projects.find((p) => p.id === id)!.image, live.projects[0].image);
  const removed = normalizePortfolio({ ...live, projects: live.projects.map((p) => ({ ...p, image: "" })) }, live);
  assert.equal("image" in removed.projects[0], false);
  assert.equal(normalizePortfolio({ ...live, projects: [{ ...live.projects[0], image: "javascript:alert(1)" }] }, live).projects[0].image, undefined);
  const old = normalizePortfolio(seed, null);
  assert.equal(diffPortfolio(old, normalizePortfolio(seed, old)).summary.length, 0);
});

test("page cover uploads keep a safe URL", () => {
  const [a, b] = normalizePortfolio({ ...seed, pages: [{ title: "A", coverUrl: "https://parsefiles.back4app.com/x.webp" }, { title: "B", coverUrl: "data:text/html,hi" }] }, null).pages!;
  assert.equal(a.coverUrl, "https://parsefiles.back4app.com/x.webp");
  assert.equal("coverUrl" in b, false);
});
