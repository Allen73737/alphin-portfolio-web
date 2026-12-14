import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalize, ValidationError } from "../src/schema.mjs";
import { diff } from "../src/diff.mjs";
import { extractFromText } from "../src/extract/text.mjs";
import { extractFromPdf } from "../src/extract/pdf.mjs";

/* the frontend's bundled portfolio is the backend's first-run seed */
const seed = JSON.parse(readFileSync(new URL("../../frontend/src/app/portfolio/default.json", import.meta.url), "utf8"));

test("the bundled default passes validation unchanged", () => {
  const out = normalize(seed, null);
  assert.equal(out.projects.length, 5);
  assert.deepEqual(out.projects.map((p) => p.id), seed.projects.map((p) => p.id));
  assert.deepEqual(out.timeline.map((p) => p.id), seed.timeline.map((p) => p.id));
  assert.equal(diff(seed, out).summary.length, 0);
});

test("content without ids (as Claude returns it) maps back onto the stored ids", () => {
  const strip = (list) => list.map(({ id, ...rest }) => rest);
  const raw = { ...seed, projects: strip(seed.projects), timeline: strip(seed.timeline), skills: strip(seed.skills), phases: strip(seed.phases) };
  const out = normalize(raw, seed);
  for (const key of ["projects", "timeline", "skills", "phases"]) assert.deepEqual(out[key].map((x) => x.id), seed[key].map((x) => x.id), key);
  assert.equal(diff(seed, out).summary.length, 0);
});

test("validation rejects a resume without a name or projects", () => {
  assert.throws(() => normalize({ profile: {} }, seed), ValidationError);
  assert.throws(() => normalize({ ...seed, projects: [] }, seed), /no projects/);
});

test("validation fills German from English, drops bad links and clamps numbers", () => {
  const raw = structuredClone(seed);
  raw.projects[0].title = "Plain string title";
  raw.profile.linkedin = "javascript:alert(1)";
  raw.profile.email = "not-an-email";
  raw.skills[0].score = 7;
  const out = normalize(raw, seed);
  assert.deepEqual(out.projects[0].title, { en: "Plain string title", de: "Plain string title" });
  assert.equal(out.profile.linkedin, "");
  assert.equal(out.profile.email, seed.profile.email);
  assert.equal(out.skills[0].score, 1);
});

test("diff reports added, changed and removed items", () => {
  const next = structuredClone(seed);
  next.projects.push({ ...next.projects[0], id: "new-thing", title: { en: "New Thing", de: "Neues Ding" } });
  next.timeline[0].detail.en = "Changed.";
  next.skills.pop();
  const d = diff(seed, next);
  assert.deepEqual(d.projects.added, ["new-thing"]);
  assert.deepEqual(d.timeline.changed, [seed.timeline[0].id]);
  assert.deepEqual(d.skills.removed, [seed.skills.at(-1).id]);
  assert.ok(d.summary.some((s) => s.startsWith("+ project: New Thing")));
});

test("text parser reads a plain resume", () => {
  const resume = `Jane Doe
Robotics Engineer
jane@example.com · +49 170 1234567 · linkedin.com/in/jane-doe

Summary
Builds robot cells that ship. Ten years of commissioning.

Experience
Senior Robotics Engineer – Team Lead — Acme Robotics | 03.21 – present
- Led commissioning of 12 welding cells
- Wrote ROS2 drivers

Robotics Intern at Fraunhofer IPA
09.19 - 02.21
- Calibrated vision systems

Education
M.Sc. Mechatronics, TU Munich | 2017 – 2019

Projects
Bin Picking Cell | Python, OpenCV, UR10
Vision-guided picking of mixed parts.

Skills
Robotics: UR, KUKA, ROS2
Vision: OpenCV, Halcon
Programming: Python, C++

Languages
English (C2), German (B2)`;
  const out = normalize(extractFromText(resume, seed), seed);
  assert.equal(out.profile.name, "Jane Doe");
  assert.equal(out.profile.email, "jane@example.com");
  assert.equal(out.profile.linkedin, "https://linkedin.com/in/jane-doe");
  assert.equal(out.timeline[0].role.en, "Senior Robotics Engineer – Team Lead");
  assert.equal(out.timeline[0].org.en, "Acme Robotics");
  assert.equal(out.timeline[0].period.en, "03.21—NOW");
  assert.equal(out.timeline[1].org.en, "Fraunhofer IPA");
  assert.equal(out.timeline[2].kind, "education");
  assert.equal(out.projects[0].title.en, "Bin Picking Cell");
  assert.deepEqual(out.projects[0].tags.map((t) => t.en), ["Python", "OpenCV", "UR10"]);
  assert.deepEqual(out.skills.map((s) => s.label.en), ["Robotics", "Vision", "Programming"]);
  assert.deepEqual(out.about.languages.map((l) => l.level), ["C2", "B2"]);
});

test("PDF extractor reads multi-page real resume with repeating headers, PUA bullets, and zero blank lines", async () => {
  const pdfBuf = readFileSync(new URL("../../frontend/src/imports/AlphinFrancis.pdf", import.meta.url));
  const out = normalize(await extractFromPdf(pdfBuf, seed), seed);
  assert.equal(out.profile.name, "Alphin Francis");
  assert.equal(out.profile.headline.en, "Robotics and Automation Engineer");
  assert.equal(out.profile.email, "alphinfrancis7@gmail.com");
  assert.equal(out.profile.linkedin, "https://www.linkedin.com/in/alphin-francis");
  assert.equal(out.projects.length, 5);
  assert.equal(out.projects[0].title.en, "Mobile Manipulator Cleaning Validation");
  assert.equal(out.projects[0].year.en, "ONGOING");
  assert.equal(out.projects[0].spec.en, "Master Thesis");
  assert.equal(out.projects[2].visual, "mobile-robot");
  assert.equal(out.projects[3].visual, "ai");
  assert.equal(out.projects[4].visual, "vehicle");
  assert.equal(out.timeline.length, 4);
  assert.equal(out.timeline[0].role.en, "Robotics Engineer – Intern");
  assert.equal(out.timeline[0].org.en, "Invite GmbH · Germany");
  assert.equal(out.timeline[0].period.en, "10.25—NOW");
  assert.equal(out.timeline[2].kind, "education");
  assert.equal(out.timeline[2].role.en, "Master of Science - Automation & Robotics");
  assert.equal(out.timeline[2].org.en, "Technische Universität Dortmund");
  assert.equal(out.timeline[3].org.en, "APJ Abdul Kalam Technological University");
  assert.equal(out.skills.length, 5);
  assert.deepEqual(out.about.languages.map((l) => [l.name.en, l.level, l.pct]), [
    ["English", "C1", 88],
    ["Deutsch", "A2", 30],
  ]);
});

test("text parser handles German headings, PUA bullets, and inline project tags without blank lines", () => {
  const resume = `MAX MUSTERMANN
Automatisierungsingenieur
max@example.de | +49 171 9998887 | github.com/maxmustermann
Kurzprofil
Entwickelt zuverlässige Roboterzellen. Fokus auf Vision.
Berufserfahrung
Robotik Ingenieur, RobCo GmbH, München Okt 2023 - Heute
\uf0b7 Integration von Kamerasystemen mit Python und OpenCV
Werkstudent Robotik, TechLab AG Apr 2022 - Sep 2023
\uf0b7 Simulation in ROS2 und Gazebo
Ausbildung
M.Sc. Robotik 10/2021 - 09/2023
RWTH Aachen
Projekte
Greifsystem (2023): Automatische Erkennung mit OpenCV, Python und ROS2.
Fähigkeiten
Robotik: UR10, KUKA, ROS2
Vision: OpenCV, Open3D
Programmierung: Python, C++
Sprachen
\uf0b7 Deutsch – Muttersprache \uf0b7 Englisch – C1`;
  const out = normalize(extractFromText(resume, seed), seed);
  assert.equal(out.profile.name, "Max Mustermann");
  assert.equal(out.profile.github, "https://github.com/maxmustermann");
  assert.equal(out.timeline.length, 3);
  assert.equal(out.timeline[0].period.en, "10.23—NOW");
  assert.equal(out.timeline[0].period.de, "10.23—HEUTE");
  assert.equal(out.timeline[2].org.en, "RWTH Aachen");
  assert.equal(out.projects[0].title.en, "Greifsystem");
  assert.equal(out.projects[0].year.en, "2023");
  assert.ok(out.projects[0].tags.some((t) => t.en === "OpenCV"));
  assert.equal(out.about.languages[0].pct, 100);
  // Theme alignment: statement, phases, status & availability adapt cleanly for a new person
  assert.equal(out.about.statement.length, 3);
  assert.equal(out.phases.length, 3);
  assert.ok(out.phases[0].meta.en.includes("UR10") || out.phases[0].meta.en.includes("OPENCV"));
  assert.ok(!out.profile.status.en.includes("Leverkusen"));
});
