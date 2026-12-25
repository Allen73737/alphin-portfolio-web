/* Browser-side PDF + OCR + Offline Resume Parser.
   Runs 100% locally in the admin's browser using pdfjs-dist and Tesseract.js
   so zero backend server is needed. */
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { createWorker } from "tesseract.js";
import type { Portfolio } from "./types";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const HEADINGS = {
  summary: /^(summary|profile|profil|about( me)?|über mich|objective|career objective|professional summary|kurzprofil)$/i,
  experience: /^(experience|work experience|professional experience|berufserfahrung|praxiserfahrung|employment( history)?|work history|career|werdegang)$/i,
  education: /^(education|ausbildung|studium|academic background|bildungsweg|qualifications)$/i,
  projects: /^(projects|projekte|selected projects|personal projects|academic projects|key projects)$/i,
  skills: /^(skills|technical skills|fähigkeiten|kenntnisse|kompetenzen|core skills|competencies|tools|tech stack|technologies)$/i,
  languages: /^(languages|language skills|sprachen|sprachkenntnisse)$/i,
  other: /^(certifications?|certificates?|licen[cs]es?( & certifications)?|zertifikate?|zertifizierungen|awards?|honou?rs?( & awards)?|auszeichnungen|achievements?|publications?|veröffentlichungen|patents?|courses?|trainings?|weiterbildungen?|conferences?|talks?|volunteer(ing| work| experience)?|ehrenamt|leadership|activities|extracurricular( activities)?|interests?|hobbies?|interessen|references?|referenzen)$/i,
};
/* references list other people's contact details: never publish them */
const PRIVATE_HEADING = /^(references?|referenzen)$/i;

const L = (s: string) => ({ en: s, de: s });
const MONTHS: Record<string, string> = {
  jan: "01", january: "01", januar: "01",
  feb: "02", february: "02", februar: "02",
  mar: "03", march: "03", mär: "03", märz: "03", mrz: "03",
  apr: "04", april: "04",
  may: "05", mai: "05",
  jun: "06", june: "06", juni: "06",
  jul: "07", july: "07", juli: "07",
  aug: "08", august: "08",
  sep: "09", sept: "09", september: "09",
  oct: "10", october: "10", okt: "10", oktober: "10",
  nov: "11", november: "11",
  dec: "12", december: "12", dez: "12", dezember: "12",
};
const MONTH_PAT = "(?:Jan(?:uary|uar)?|Feb(?:ruary|ruar)?|Mär(?:z)?|Mar(?:ch)?|Mrz|Apr(?:il)?|May|Mai|Jun(?:e|i)?|Jul(?:y|i)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Okt(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|Dez(?:ember)?)";
const DATE_TOKEN = `(?:\\d{1,2}[./]\\d{2,4}|${MONTH_PAT}\\.?\\s+\\d{4}|\\d{4})`;
const DATE = new RegExp(`(${DATE_TOKEN})\\s*(?:[-–—]|to|bis)\\s*(${DATE_TOKEN}|present|now|current|today|heute|ongoing|laufend)`, "i");

const BULLET_PREFIX = /^\s*(?:[-*•▪●◦‣⁃➢➤✓✔\uf000-\uf0ff]|\d+\.)\s+/;
const isBullet = (s: string) => BULLET_PREFIX.test(s);
const bullet = (s: string) => s.replace(BULLET_PREFIX, "").trim();

const CONTACT_LINE = /(?:@[^\s@]+\.[a-z]{2,}|linkedin\.com|github\.com|https?:\/\/)/i;
const DATELINE = /^[A-ZÄÖÜ][a-zäöüß-]+,\s*\d{1,2}\s+[A-Z][a-z]+\s+\d{4}\b/;
const PAGE_MARKER = /^(?:--\s*\d+\s+of\s+\d+\s*--|page\s+\d+(?:\s+of\s+\d+)?|\d+\s*\/\s*\d+)$/i;
const DEGREE_START = /^(?:Master|Bachelor|Doctor|Ph\.?\s*D|M\.?\s*Sc|B\.?\s*Sc|B\.?\s*Tech|M\.?\s*Tech|B\.?\s*Eng|M\.?\s*Eng|Dipl\.?-Ing)\b/i;

const KNOWN_TECH = [
  "Python", "C++", "C#", "Java", "TypeScript", "JavaScript", "Rust", "Go", "MATLAB", "SQL",
  "ROS", "ROS1", "ROS2", "RViz", "Gazebo", "Ubuntu", "Linux", "Docker", "Kubernetes", "GitLab", "GitHub",
  "OpenCV", "Open3D", "RealSense", "Intel RealSense", "CubeEye", "SensoPart", "VTK", "PCL",
  "Universal Robots", "UR10", "UR20", "URScript", "UR RTDE", "Stäubli", "VAL3", "TX2-140", "RoboDK",
  "Fusion 360", "Fusion360", "Blender", "SolidWorks", "AutoCAD", "CAD", "PLC", "Arduino", "Raspberry Pi",
  "PyTorch", "TensorFlow", "Hugging Face", "Faster Whisper", "Coqui XTTS", "OpenAI", "LangChain",
  "SLAM", "Path Planning", "Mobile Manipulator", "Computer Vision", "Machine Learning", "Validation",
  "React", "Next.js", "Vite", "Node.js", "Tailwind CSS", "PostgreSQL", "MongoDB", "AWS", "GCP",
  "Servo Motor", "Load Sensor", "QR-code", "MEMS", "Sensors", "Actuators",
];

function cleanInput(text: string) {
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/\u00ad/g, "")
    .replace(/ﬁ/g, "fi")
    .replace(/ﬂ/g, "fl")
    .replace(/ﬀ/g, "ff")
    .replace(/ﬃ/g, "ffi")
    .replace(/ﬄ/g, "ffl")
    .replace(/^[ \t]*[\uf000-\uf0ff•▪●◦‣⁃➢➤✓✔]\s*/gm, "- ")
    .replace(/[ \t]+[\uf000-\uf0ff•▪●◦]\s*/g, " | ")
    .replace(/[\uf000-\uf0ff]/g, " ")
    .replace(/,([A-Z0-9])/g, ", $1");
}

function smartNameCase(s: string) {
  const letters = s.replace(/[^a-zA-ZäöüÄÖÜß]/g, "");
  if (letters.length > 2 && letters === letters.toUpperCase()) {
    return s.toLowerCase().replace(/(^|\s|-)([a-zäöü])/g, (_, sep, ch) => sep + ch.toUpperCase());
  }
  return s;
}

function sections(text: string) {
  const out: Record<string, string[]> = { head: [] };
  let cur = "head";
  for (const raw of cleanInput(text).split("\n")) {
    const trimmed = raw.trim();
    if (PAGE_MARKER.test(trimmed)) continue;
    const line = trimmed.replace(/^#+\s*/, "").replace(/\*\*/g, "").trim();
    const plain = line.replace(/[:：]$/, "").trim();
    const hit = Object.entries(HEADINGS).find(([, re]) => re.test(plain));
    if (hit && line.length < 44) {
      // each extra heading (certifications, awards…) keeps its own name and lines
      cur = hit[0] === "other" ? (PRIVATE_HEADING.test(plain) ? "private" : `extra:${plain}`) : hit[0];
      out[cur] ||= [];
      continue;
    }
    (out[cur] ||= []).push(raw.trimEnd());
  }
  return out;
}

function fmtDateToken(s: string) {
  s = s.trim();
  if (/^(?:present|now|current|today|heute|ongoing|laufend)$/i.test(s)) return "NOW";
  const num = s.match(/^(\d{1,2})[./](\d{2,4})$/);
  if (num) return `${num[1].padStart(2, "0")}.${num[2].slice(-2)}`;
  const mon = s.match(new RegExp(`^(${MONTH_PAT})\\.?\\s+(\\d{4})$`, "i"));
  if (mon) {
    const mm = MONTHS[mon[1].toLowerCase()];
    if (mm) return `${mm}.${mon[2].slice(-2)}`;
  }
  const yr = s.match(/(\d{4})$/);
  return yr ? yr[1] : s;
}

function period(line: string) {
  const m = line.match(DATE);
  if (!m) return { period: "", rest: line };
  return {
    period: `${fmtDateToken(m[1])}—${fmtDateToken(m[2])}`,
    rest: line.replace(m[0], "").replace(/[|,·()\s–—-]+$/, "").replace(/^[|,·()\s–—-]+/, "").trim(),
  };
}

function splitChunkIntoEntries(lines: string[]) {
  const cleanLines = lines
    .map((l) => l.trim())
    .filter((l) => l && !PAGE_MARKER.test(l) && !(CONTACT_LINE.test(l) && l.includes("|")));
  const blocks: string[][] = [];
  let cur: string[] = [];

  for (let i = 0; i < cleanLines.length; i++) {
    const line = cleanLines[i];
    const next = cleanLines[i + 1] || "";
    const bulletLine = isBullet(line);
    const hasDate = !bulletLine && DATE.test(line) && line.length < 120;
    const nextIsStandaloneDate = !bulletLine && !hasDate && !isBullet(next) && DATE.test(next) && next.length < 40;
    const isDegree = !bulletLine && DEGREE_START.test(line) && line.length < 120;
    const curHasBody = cur.some((l, idx) => idx > 0 || isBullet(l));
    const curHasDate = cur.some((l) => !isBullet(l) && DATE.test(l) && l.length < 120);

    if (cur.length && ((hasDate && (curHasBody || curHasDate)) || (nextIsStandaloneDate && curHasBody) || (isDegree && curHasBody))) {
      blocks.push(cur);
      cur = [line];
      continue;
    }
    cur.push(line);
  }
  if (cur.length) blocks.push(cur);
  return blocks;
}

function entryBlocks(lines: string[] = []) {
  const rawChunks = lines.join("\n").split(/\n\s*\n/).map((c) => c.trim()).filter(Boolean);
  return rawChunks.flatMap((chunk) => splitChunkIntoEntries(chunk.split("\n")));
}

function splitRoleOrg(head: string, kind: string, hasNextOrgLine: boolean) {
  const strong = [/\s+—\s+/, /\s+(?:at|@)\s+/, /\s+\|\s+/].find((re) => re.test(head));
  if (strong) {
    const [role, ...orgParts] = head.split(strong);
    return { role: role.trim(), org: orgParts.join(" · ").trim() };
  }
  if (/,\s*/.test(head)) {
    const [role, ...orgParts] = head.split(/,\s*/);
    return { role: role.trim(), org: orgParts.map((s) => s.trim()).filter(Boolean).join(" · ") };
  }
  if (kind === "education" && hasNextOrgLine && DEGREE_START.test(head)) {
    return { role: head.trim(), org: "" };
  }
  const dash = [/\s+–\s+/, /\s+-\s+/].find((re) => re.test(head));
  if (dash) {
    const [role, ...orgParts] = head.split(dash);
    return { role: role.trim(), org: orgParts.join(" · ").trim() };
  }
  return { role: head.trim(), org: "" };
}

function joinDetails(detailLines: string[]) {
  const out: string[] = [];
  for (const raw of detailLines) {
    const isB = isBullet(raw);
    const text = bullet(raw);
    if (!text) continue;
    if (isB || !out.length) {
      out.push(text);
    } else {
      const prev = out[out.length - 1];
      if (/^(?:Focus-Modules|Thesis|Tech|Stack|Technologies)\s*:/i.test(text) || /[.!?]$/.test(prev)) {
        out.push(text);
      } else {
        out[out.length - 1] = `${prev} ${text}`;
      }
    }
  }
  return out.join(" ");
}

function entries(lines: string[], kind: "work" | "education") {
  return entryBlocks(lines).map((b) => {
    const di = b.findIndex((l) => !isBullet(l) && DATE.test(l) && l.length < 120);
    const { period: p, rest } = di >= 0 ? period(b[di]) : { period: "", rest: "" };
    const used = new Set([0, di]);
    const head = di === 0 ? rest : b[0];
    const hasNextOrgLine = Boolean(b[1] && !isBullet(b[1]) && !/^(?:Focus-Modules|Thesis)\s*:/i.test(b[1]));
    let { role, org } = splitRoleOrg(head, kind, hasNextOrgLine);

    if (!org && di > 1 && !isBullet(b[1])) {
      org = b[1];
      used.add(1);
    } else if (!org && di === 1 && rest) {
      org = rest;
    } else if (!org && b[1] && !isBullet(b[1]) && !/^(?:Focus-Modules|Thesis)\s*:/i.test(b[1])) {
      org = b[1];
      used.add(1);
    }

    const detail = joinDetails(b.filter((_, i) => !used.has(i)));
    return {
      kind,
      period: { en: p, de: p.replace("NOW", "HEUTE") },
      role: L(bullet(role).replace(/[,–—-]+$/, "").trim()),
      org: L(org.replace(/[,–—-]+$/, "").trim()),
      detail: L(detail),
    };
  });
}

function splitChunkIntoProjects(lines: string[]) {
  const cleanLines = lines
    .map((l) => l.trim())
    .filter((l) => l && !PAGE_MARKER.test(l) && !(CONTACT_LINE.test(l) && l.includes("|")));
  const blocks: string[][] = [];
  let cur: string[] = [];

  for (const line of cleanLines) {
    const plain = bullet(line);
    const hasInlineHeader =
      !isBullet(line) &&
      /^[^:|\n]{3,85}(?::\s+\S|\s+[|–—]\s+\S)/.test(plain) &&
      !/^(?:tech|tools|stack|technologies|focus-modules|note|result|outcome)\s*:/i.test(plain);

    if (cur.length && hasInlineHeader) {
      const prevLine = cur[cur.length - 1];
      const prevUnfinished = /[,;]$|\b(?:and|or|with|using|via|for|in|to|of|the|a|an)$/i.test(prevLine);
      if (!prevUnfinished) {
        blocks.push(cur);
        cur = [line];
        continue;
      }
    }
    cur.push(line);
  }
  if (cur.length) blocks.push(cur);
  return blocks;
}

function parseProjectBlocks(lines: string[] = []) {
  const rawChunks = lines.join("\n").split(/\n\s*\n/).map((c) => c.trim()).filter(Boolean);
  return rawChunks.flatMap((chunk) => splitChunkIntoProjects(chunk.split("\n")));
}

function inferVisual(text: string) {
  const t = text.toLowerCase();
  if (/\b(?:manipulator|arm|ur10|ur20|st[aä]ubli|val3|kinematics|multi-axis|dosing)\b/.test(t)) return "manipulator";
  if (/\b(?:mobile robot|slam|navigation|path planning|obstacle|autonomous)\b/.test(t)) return "mobile-robot";
  if (/\b(?:vision|camera|opencv|open3d|realsense|cubeeye|sensopart|point cloud|qr)\b/.test(t)) return "vision";
  if (/\b(?:ai|llm|chatbot|voice|whisper|xtts|hugging face|neural|machine learning|deep learning|nlp)\b/.test(t)) return "ai";
  if (/\b(?:truck|vehicle|car|driving|automotive|load|overloading)\b/.test(t)) return "vehicle";
  if (/\b(?:lab|pharmaceutical|cleaning validation|chemical|medical|biotech)\b/.test(t)) return "lab";
  if (/\b(?:arduino|servo|sensor|embedded|pcb|mechatronics|hardware|plc|fpga)\b/.test(t)) return "circuit";
  return "code";
}

function inferProjectType(text: string, tags: string[]) {
  const t = text.toLowerCase();
  if (/\b(?:mobile manipulator|cleaning validation|pharmaceutical)\b/.test(t)) return "Mobile Manipulation · Automation";
  if (/\b(?:manipulator|multi-axis|kinematics)\b/.test(t)) return "Multi-axis Motion · Simulation";
  if (/\b(?:slam|mobile robot|path planning|obstacle)\b/.test(t)) return "Navigation · Planning · SLAM";
  if (/\b(?:chatbot|voice|whisper|xtts|speech|llm)\b/.test(t)) return "Conversational AI · Speech";
  if (/\b(?:arduino|truck|load-sensor|embedded|mechatronics|servo)\b/.test(t)) return "Embedded Mechatronics · Hardware";
  if (/\b(?:vision|opencv|camera|detection)\b/.test(t)) return "Computer Vision · Perception";
  if (tags.length >= 2) return tags.slice(0, 2).join(" · ");
  return "Engineering Project";
}

function mineTechTags(text: string, vocab: string[]) {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const term of vocab) {
    if (term.length < 2) continue;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?:^|[^a-zA-Z0-9+])${escaped}(?=$|[^a-zA-Z0-9+])`, "i");
    if (re.test(text)) {
      const key = term.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        found.push(term);
      }
    }
    if (found.length >= 5) break;
  }
  return found;
}

function parseSkills(skillLines: string[] = []) {
  const joined: string[] = [];
  for (const raw of skillLines) {
    const line = bullet(raw.trim());
    if (!line || PAGE_MARKER.test(line)) continue;
    if (line.includes(":") || !joined.length || !joined[joined.length - 1].includes(":")) {
      joined.push(line);
    } else {
      joined[joined.length - 1] = `${joined[joined.length - 1]}, ${line}`;
    }
  }

  const categorized = joined
    .filter((l) => l.includes(":"))
    .map((l, i, arr) => {
      const [label, items] = l.split(/:(.*)/s);
      return {
        label: L(label.trim()),
        score: Math.round((0.95 - (i / Math.max(arr.length, 1)) * 0.15) * 100) / 100,
        items: items.split(/[,·|;]/).map((x) => x.trim()).filter(Boolean),
      };
    })
    .filter((s) => s.label.en && s.items.length);

  if (categorized.length >= 3) return categorized;

  const flat = joined.filter((l) => !l.includes(":")).flatMap((l) => l.split(/[,·|;]/)).map((x) => x.trim()).filter(Boolean);
  if (flat.length >= 6 && categorized.length === 0) {
    const chunkSize = Math.ceil(flat.length / 3);
    return [
      { label: L("Core Skills"), score: 0.92, items: flat.slice(0, chunkSize) },
      { label: L("Tools & Systems"), score: 0.86, items: flat.slice(chunkSize, chunkSize * 2) },
      { label: L("Additional"), score: 0.8, items: flat.slice(chunkSize * 2) },
    ].filter((s) => s.items.length);
  }
  return categorized;
}

function parseLanguages(langLines: string[] = []) {
  const rawItems = langLines
    .map((l) => l.trim())
    .filter((l) => l && !PAGE_MARKER.test(l))
    .join("\n")
    .split(/[,;\n|•\uf000-\uf0ff]+/)
    .map((x) => bullet(x).trim())
    .filter(Boolean);

  const levelPct: Record<string, number> = {
    a1: 15, a2: 30, b1: 48, b2: 70, c1: 88, c2: 95,
    native: 100, muttersprache: 100, fluent: 90, fließend: 90,
    verhandlungssicher: 90, proficient: 85, intermediate: 60, basic: 25, grundkenntnisse: 25,
  };

  return rawItems
    .map((x) => {
      const m = x.match(/\b(A1|A2|B1|B2|C1|C2|native|muttersprache|fluent|fließend|verhandlungssicher|proficient|intermediate|basic|grundkenntnisse)\b/i);
      const level = m ? m[1] : "";
      const pct = levelPct[level.toLowerCase()] || 50;
      const nm = x.replace(/\(.*\)|[-–—:].*$/g, "").trim();
      if (!nm) return null;
      return { name: L(nm), code: nm.slice(0, 2).toUpperCase(), level: level.toUpperCase(), pct };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));
}

function computeStats(projects: any[], timeline: any[], skills: any[]) {
  const work = timeline.filter((t) => t.kind === "work");
  const totalSkillItems = skills.reduce((n, s) => n + s.items.length, 0);
  let minYear = Infinity;
  let maxYear = 0;
  for (const w of work) {
    const matches = [...(w.period?.en || "").matchAll(/(\d{2})\.(\d{2})|(\d{4})|NOW/g)];
    for (const m of matches) {
      if (m[0] === "NOW") {
        maxYear = Math.max(maxYear, new Date().getFullYear() + (new Date().getMonth() + 1) / 12);
      } else if (m[1] && m[2]) {
        const y = 2000 + Number(m[2]) + Number(m[1]) / 12;
        minYear = Math.min(minYear, y);
        maxYear = Math.max(maxYear, y);
      } else if (m[3]) {
        const y = Number(m[3]);
        minYear = Math.min(minYear, y);
        maxYear = Math.max(maxYear, y);
      }
    }
  }
  const years = Number.isFinite(minYear) && maxYear > minYear ? Math.max(1, Math.round(maxYear - minYear)) : work.length;
  return [
    { value: projects.length, suffix: { en: "+", de: "+" }, label: { en: "Key Projects", de: "Projekte" } },
    { value: work.length || timeline.length, suffix: { en: "", de: "" }, label: { en: work.length ? "Industry Roles" : "Milestones", de: work.length ? "Industriestationen" : "Stationen" } },
    { value: totalSkillItems || skills.length, suffix: { en: "+", de: "+" }, label: { en: "Core Technologies", de: "Technologien" } },
    { value: years, suffix: { en: " yrs", de: " J." }, label: { en: "Experience", de: "Erfahrung" } },
  ];
}

const YEAR_LABELS: Record<string, { en: string; de: string }> = {
  ONGOING: { en: "ONGOING", de: "LAUFEND" },
  ACADEMIC: { en: "ACADEMIC", de: "STUDIUM" },
  PROTOTYPE: { en: "PROTOTYPE", de: "PROTOTYP" },
  PROJECT: { en: "PROJECT", de: "PROJEKT" },
};
const locYear = (y: string) => YEAR_LABELS[y] || L(y);

function buildStatement(headline: string, skills: any[], prev?: Portfolio | null, samePerson = false) {
  if (samePerson && prev?.about?.statement?.length === 3) return prev.about.statement;
  const ctx = `${headline} ${skills.map((s) => s.label.en).join(" ")}`.toLowerCase();
  if (/\b(?:robot|automation|mechatron|vision|embedded|control)\b/.test(ctx)) {
    return [
      { en: "Engineering systems", de: "Systeme entwickeln," },
      { en: "that perceive, plan,", de: "die wahrnehmen, planen" },
      { en: "and act reliably.", de: "und zuverlässig handeln." },
    ];
  }
  if (/\b(?:ai|ml|machine learning|data|nlp|deep learning)\b/.test(ctx)) {
    return [
      { en: "Building intelligent", de: "Intelligente Modelle" },
      { en: "models and pipelines", de: "und Pipelines bauen," },
      { en: "that ship reliably.", de: "die zuverlässig laufen." },
    ];
  }
  return [
    { en: "Designing and", de: "Software entwerfen" },
    { en: "shipping systems", de: "und Systeme liefern," },
    { en: "built to last.", de: "die Bestand haben." },
  ];
}

function buildPhases(headline: string, skills: any[], prev?: Portfolio | null, samePerson = false) {
  if (samePerson && prev?.phases?.length === 3) return prev.phases;
  const [s0, s1, s2] = skills;
  const metaOf = (sk: any, fallback: string) => (sk?.items?.length ? sk.items.slice(0, 3).join(" · ").toUpperCase() : fallback);
  const toolsOf = (sk: any) => (sk?.items?.length ? sk.items.slice(0, 4).join(", ") : headline || "modern engineering tools");
  const isRobotics = /\b(?:robot|automation|vision|mechatron)\b/i.test(`${headline} ${skills.map((s) => s.label.en).join(" ")}`);
  if (isRobotics) {
    return [
      {
        title: { en: "Perceive", de: "Wahrnehmen" },
        meta: L(metaOf(s1 || s0, "SENSORS · VISION · DATA")),
        body: {
          en: `Raw sensor and camera inputs become calibrated, testable perception workflows using ${toolsOf(s1 || s0)}.`,
          de: `Rohdaten aus Sensorik und Kameras werden mit ${toolsOf(s1 || s0)} zu kalibrierten, testbaren Wahrnehmungs-Pipelines.`,
        },
      },
      {
        title: { en: "Plan & Simulate", de: "Planen & Simulieren" },
        meta: L(metaOf(s2 || s0, "SIMULATION · KINEMATICS · LOGIC")),
        body: {
          en: `System behavior is modelled and verified before deployment with ${toolsOf(s2 || s0)}.`,
          de: `Systemverhalten wird vor dem Einsatz mit ${toolsOf(s2 || s0)} modelliert und verifiziert.`,
        },
      },
      {
        title: { en: "Deploy & Validate", de: "Inbetriebnehmen & Validieren" },
        meta: L(metaOf(s0, "TESTING · COMMISSIONING · HANDOVER")),
        body: {
          en: `Workflows move from prototype to repeatable operation through testing, troubleshooting, and ${toolsOf(s0)}.`,
          de: `Abläufe gehen durch Tests, Fehlersuche und ${toolsOf(s0)} vom Prototyp in den zuverlässigen Betrieb über.`,
        },
      },
    ];
  }
  return [
    {
      title: { en: "Architect", de: "Entwerfen" },
      meta: L(metaOf(s0, "DESIGN · SYSTEMS · DATA")),
      body: {
        en: `Requirements are translated into clean, maintainable system architecture using ${toolsOf(s0)}.`,
        de: `Anforderungen werden mit ${toolsOf(s0)} in eine saubere, wartbare Systemarchitektur überführt.`,
      },
    },
    {
      title: { en: "Build & Test", de: "Entwickeln & Testen" },
      meta: L(metaOf(s1, "IMPLEMENTATION · AUTOMATION · QA")),
      body: {
        en: `Core features and integrations are engineered and verified with ${toolsOf(s1)}.`,
        de: `Kernfunktionen und Integrationen werden mit ${toolsOf(s1)} entwickelt und verifiziert.`,
      },
    },
    {
      title: { en: "Ship & Operate", de: "Ausliefern & Betreiben" },
      meta: L(metaOf(s2, "DEPLOYMENT · MONITORING · DOCS")),
      body: {
        en: `Solutions move reliably into production with ${toolsOf(s2)} and clear technical documentation.`,
        de: `Lösungen gehen mit ${toolsOf(s2)} und klarer Dokumentation zuverlässig in den Produktivbetrieb.`,
      },
    },
  ];
}

function buildLocation(detectedCity: string, timeline: any[], prev?: Portfolio | null, samePerson = false) {
  if (!detectedCity) return samePerson ? prev?.profile?.location : L("");
  if (samePerson && prev?.profile?.location?.en?.toLowerCase().includes(detectedCity.toLowerCase())) {
    return prev.profile.location;
  }
  const hasGermany = timeline.some((t) => /\bgermany|deutschland|münchen|dortmund|berlin|leverkusen\b/i.test(t.org?.en || ""));
  return hasGermany ? { en: `${detectedCity}, DE`, de: detectedCity } : L(detectedCity);
}

export function extractFromText(text: string, prev?: Portfolio | null, hints: { authorHint?: string; titleHint?: string } = {}) {
  const s = sections(text);
  const all = cleanInput(text);

  const email = all.match(/[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i)?.[0] || "";
  const phone = all.match(/\+?\d[\d\s/().-]{7,}\d/)?.[0] || "";
  const linkedin = all.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w-]+/i)?.[0] || "";
  const github = all.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[\w-]+/i)?.[0] || "";
  const website = all.match(/https?:\/\/(?!(?:www\.)?(?:linkedin|github)\.com)[^\s<>()]+/gi)?.find((u) => !u.includes("@")) || "";

  const datelineMatch = all.match(/^([A-ZÄÖÜ][a-zäöüß-]+),\s*\d{1,2}\s+[A-Z][a-z]+\s+\d{4}/m);
  const detectedLocation = datelineMatch?.[1] || "";

  const headLines = (s.head || [])
    .map((l) => l.trim())
    .filter((l) => l && !PAGE_MARKER.test(l) && !DATELINE.test(l) && !CONTACT_LINE.test(l));

  const rawName = headLines.find((l) => !/^\+?\d[\d\s/().-]{6,}$/.test(l)) || hints.authorHint || prev?.profile?.name || "";
  const name = smartNameCase(rawName.replace(/^#+\s*/, "").trim());
  const title = headLines.find((l) => l !== rawName && !/^\+?\d[\d\s/().-]{6,}$/.test(l) && l.length < 90) || "";

  const skills = parseSkills(s.skills);
  const skillVocab = [...new Set([...skills.flatMap((sk) => sk.items), ...KNOWN_TECH])];

  const projects = parseProjectBlocks(s.projects).map((b) => {
    const joined = b.map((l) => bullet(l)).join(" ").replace(/\s+/g, " ").trim();
    const first = bullet(b[0]);
    const splitMatch = first.match(/^([^:|–—]{3,85}?)(?:\s*:\s*|\s+[|–—]\s+)(.*)$/);
    let titlePart = splitMatch ? splitMatch[1].trim() : first;
    const inlineDesc = splitMatch ? splitMatch[2].trim() : "";

    let year = period(first).period || "";
    let thesisNote = "";
    const paren = titlePart.match(/\(([^)]+)\)\s*$/);
    if (paren) {
      const inner = paren[1].trim();
      if (/ongoing|present|current|laufend/i.test(inner)) year = "ONGOING";
      if (/thesis|master|bachelor|academic/i.test(inner)) {
        thesisNote = inner.replace(/^(?:ongoing|current)\s+/i, "").trim();
        if (!year) year = "ACADEMIC";
      } else if (/^\d{4}$/.test(inner)) {
        year = inner;
      }
      titlePart = titlePart.replace(/\s*\([^)]+\)\s*$/, "").trim();
    }

    const rest = b.slice(1);
    const techLine = rest.find((l) => /^(?:tech|tools|stack|technologies)\s*:/i.test(l));
    const explicitTech = techLine ? techLine.split(":")[1] : splitMatch && /\s+\|\s+/.test(first) ? inlineDesc : "";
    const bodyLines = rest.filter((l) => l !== techLine).map(bullet);
    const desc = [splitMatch && !/\s+\|\s+/.test(first) ? inlineDesc : "", ...bodyLines].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();

    let tags = explicitTech ? explicitTech.split(/[,·|/]/).map((x) => x.trim()).filter(Boolean).slice(0, 5) : [];
    if (!tags.length) tags = mineTechTags(`${titlePart} ${desc}`, skillVocab);

    if (!year) {
      if (/\b(?:prototype|arduino|chatbot)\b/i.test(`${titlePart} ${desc}`)) year = "PROTOTYPE";
      else if (/\b(?:matlab|ros|gazebo|university|academic|course|thesis)\b/i.test(`${titlePart} ${desc}`)) year = "ACADEMIC";
      else year = "PROJECT";
    }

    const spec = (thesisNote || tags.slice(0, 3).join(" · ") || "Engineering").slice(0, 60);
    const type = inferProjectType(`${titlePart} ${desc}`, tags);
    const visual = inferVisual(`${titlePart} ${desc}`);
    const crispTitle = titlePart.length > 56 ? titlePart.split(/\s+[–-]\s+/)[0].trim().slice(0, 56) : titlePart;

    return {
      title: L(crispTitle),
      short: L(crispTitle.split(/\s+/).slice(0, 3).join(" ")),
      type: L(type),
      year: locYear(year),
      spec: L(spec),
      desc: L(desc || joined),
      tags: tags.map(L),
      visual,
    };
  });

  const languages = parseLanguages(s.languages);
  const summary = (s.summary || [])
    .map((l) => l.trim())
    .filter((l) => l && !PAGE_MARKER.test(l) && !(CONTACT_LINE.test(l) && l.includes("|")))
    .map(bullet)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  const summarySentences = summary ? summary.split(/(?<=[.!?])\s+/).filter(Boolean) : [];
  const lede = summarySentences[0] || "";
  const paragraphs = summarySentences.length > 1 ? [summarySentences.slice(1).join(" ")] : summary ? [summary] : [];
  const timeline = [...entries(s.experience || [], "work"), ...entries(s.education || [], "education")];

  const derivedRoles: { en: string; de: string }[] = [];
  if (title) derivedRoles.push(L(title));
  for (const t of timeline) {
    if (t.kind === "work" && t.role.en && !derivedRoles.some((r) => r.en.toLowerCase() === t.role.en.toLowerCase())) {
      derivedRoles.push(t.role);
    }
    if (derivedRoles.length >= 4) break;
  }

  const stats = computeStats(projects, timeline, skills);
  const samePerson = Boolean(prev?.profile?.name && name && prev.profile.name.toLowerCase() === name.toLowerCase());
  const location = buildLocation(detectedLocation, timeline, prev, samePerson);
  const cityOnly = (location?.en || "").split(",")[0].trim();
  const status = samePerson && prev?.profile?.status?.en
    ? prev.profile.status
    : {
        en: cityOnly ? `Open to roles · ${location?.en}` : "Open to new roles",
        de: cityOnly ? `Offen für neue Rollen · ${location?.de}` : "Offen für neue Rollen",
      };
  const gradMatch = timeline.find((t) => t.kind === "education")?.period?.en.match(/(\d{2})\.(\d{2})$/);
  const gradYear = gradMatch ? `20${gradMatch[2]}` : "";
  const availability = samePerson && prev?.profile?.availability?.en
    ? prev.profile.availability
    : {
        en: gradYear ? `Available for full-time roles · ${gradYear}` : "Open to new opportunities",
        de: gradYear ? `Verfügbar für Festanstellung · ${gradYear}` : "Offen für neue Aufgaben",
      };

  return {
    profile: {
      ...(prev?.profile || {}),
      name,
      headline: title ? L(title) : prev?.profile?.headline,
      location,
      status,
      availability,
      email,
      phone: phone.trim(),
      linkedin,
      github,
      website,
    },
    roles: derivedRoles.length ? derivedRoles : prev?.roles,
    about: {
      ...(prev?.about || {}),
      statement: buildStatement(title, skills, prev, samePerson),
      lede: lede ? L(lede) : prev?.about?.lede,
      paragraphs: paragraphs.length ? paragraphs.map(L) : prev?.about?.paragraphs,
      stats: projects.length && timeline.length ? stats : prev?.about?.stats,
      languages: languages.length ? languages : prev?.about?.languages,
    },
    projects: projects.length ? projects : prev?.projects,
    timeline: timeline.length ? timeline : prev?.timeline,
    skills: skills.length >= 3 ? skills : prev?.skills,
    phases: buildPhases(title, skills, prev, samePerson),
    sections: mergeExtraSections(s, prev),
    pages: prev?.pages,
    layout: prev?.layout,
  };
}

/* ─── extra sections (certifications, awards, publications…) ───────── */
const EXTRA_STYLE: [RegExp, "cards" | "list" | "timeline", string, string][] = [
  [/certif|certificate|licen|zertifi/i, "cards", "Credentials", "Nachweise"],
  [/award|honou?r|achievement|auszeichnung/i, "cards", "Recognition", "Anerkennung"],
  [/publication|patent|veröffentlich|talk|conference/i, "list", "Published work", "Veröffentlicht"],
  [/volunteer|ehrenamt|leadership|activit|extracurricular/i, "timeline", "Beyond work", "Über die Arbeit hinaus"],
  [/course|training|weiterbildung/i, "list", "Learning", "Weiterbildung"],
  [/interest|hobb|interessen/i, "list", "Off the clock", "Privat"],
];
const titleCase = (s: string) => s.replace(/\b([a-zäöü])/g, (c) => c.toUpperCase());

/* one item per bullet, or per paragraph; "Title — Issuer (2023)" style lines are split into parts */
function parseExtraItems(lines: string[], interests: boolean, citations: boolean) {
  const clean = lines.map((l) => l.trim()).filter((l) => l && !PAGE_MARKER.test(l));
  if (interests) {
    return clean.flatMap((l) => bullet(l).split(/\s*[,;·|]\s*/)).filter((x) => x.length > 1 && x.length < 80).slice(0, 20)
      .map((x) => ({ title: L(x[0].toUpperCase() + x.slice(1)), subtitle: L(""), date: L(""), desc: L(""), url: "", tags: [] }));
  }
  const groups: string[][] = [];
  let prevBlank = true;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || PAGE_MARKER.test(line)) { prevBlank = true; continue; }
    // a bullet under a plain heading line describes that entry; in a bullet list, each bullet is its own entry
    const cur = groups[groups.length - 1];
    if (prevBlank || !cur || (isBullet(line) && isBullet(cur[0]))) groups.push([line]);
    else cur.push(line);
    prevBlank = false;
  }
  return groups.slice(0, 30).map((g) => {
    let head = bullet(g[0]);
    const link = g.join(" ").match(/https?:\/\/[^\s<>()]+/)?.[0] || "";
    head = head.replace(link, "").trim();
    const p = period(head);
    let date = p.period;
    if (date) head = p.rest;
    else {
      const yr = head.match(/[(,|·–—-]?\s*\(?((?:19|20)\d{2})\)?\s*$/);
      if (yr) { date = yr[1]; head = head.slice(0, yr.index).trim(); }
    }
    head = head.replace(/[|,·:–—-]+$/, "").trim();
    // citations ("Doe, J. 'Title', Venue") stay whole; elsewhere "Title — Issuer" or "Title, Issuer" split
    const parts = head.split(citations ? /\s+[—|]\s+/ : /\s+[—|–]\s+|\s+-\s+|,\s+(?=[A-ZÄÖÜ])|:\s+/);
    let title = parts[0].trim();
    let subtitle = parts.slice(1).join(" · ").trim();
    const paren = !subtitle && !citations && title.match(/^(.{3,}?)\s*\(([^)]{2,60})\)$/);
    if (paren) { title = paren[1]; subtitle = paren[2]; }
    const desc = g.slice(1).map(bullet).join(" ").replace(link, "").replace(/\s+/g, " ").trim();
    return { title: L(title), subtitle: L(subtitle), date: L(date), desc: L(desc), url: link, tags: [] };
  }).filter((x) => x.title.en.length > 1);
}

/* resume sections are rebuilt from this upload but keep the style and title the admin gave them;
   sections made in the Studio are left untouched */
function mergeExtraSections(s: Record<string, string[]>, prev?: Portfolio | null) {
  const before = prev?.sections || [];
  const fromResume = Object.entries(s).filter(([k, v]) => k.startsWith("extra:") && v.some((l) => l.trim())).map(([k, lines]) => {
    const heading = titleCase(k.slice(6).toLowerCase());
    const id = heading.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const [, style, kEn, kDe] = EXTRA_STYLE.find(([re]) => re.test(heading)) || [null, "cards", "More", "Mehr"];
    const old = before.find((x) => x.id === id && x.source === "resume");
    return { id, source: "resume" as const, title: old?.title || L(heading), kicker: old?.kicker || { en: kEn, de: kDe }, style: old?.style || style, items: parseExtraItems(lines, /interest|hobb/i.test(heading), /publication|patent|veröffentlich/i.test(heading)) };
  }).filter((x) => x.items.length);
  return [...before.filter((x) => x.source !== "resume"), ...fromResume];
}

function stripRepeatingHeadersFooters(pageTexts: string[]) {
  if (pageTexts.length < 2) return pageTexts.join("\n\n");
  const splitLines = pageTexts.map((t) =>
    t.split("\n").map((l) => l.trim()).filter((l) => l && !PAGE_MARKER.test(l))
  );
  const edgeFreq = new Map<string, number>();
  for (const lines of splitLines) {
    const edges = new Set([...lines.slice(0, 2), ...lines.slice(-2)]);
    for (const line of edges) {
      if (line.length >= 6 && line.length <= 140) edgeFreq.set(line, (edgeFreq.get(line) || 0) + 1);
    }
  }
  const repeated = new Set([...edgeFreq.entries()].filter(([, n]) => n >= 2).map(([l]) => l));
  const seenRepeated = new Set<string>();
  return splitLines
    .map((lines, pageIdx) =>
      lines
        .filter((line, idx) => {
          const isEdge = idx < 2 || idx >= lines.length - 2;
          if (!isEdge || !repeated.has(line)) return true;
          if (/@|linkedin\.com|github\.com|\+?\d{6,}/i.test(line) && !seenRepeated.has(line) && pageIdx === 0) {
            seenRepeated.add(line);
            return true;
          }
          seenRepeated.add(line);
          return false;
        })
        .join("\n")
    )
    .join("\n\n");
}

function itemsToLines(items: any[]) {
  const rows: { y: number; cells: { x: number; str: string }[] }[] = [];
  for (const it of items) {
    if (!("str" in it) || !it.str) continue;
    const x = it.transform?.[4] ?? 0;
    const y = it.transform?.[5] ?? 0;
    let row = rows.find((r) => Math.abs(r.y - y) < 3);
    if (!row) {
      row = { y, cells: [] };
      rows.push(row);
    }
    row.cells.push({ x, str: it.str });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows
    .map((r) =>
      r.cells
        .sort((a, b) => a.x - b.x)
        .map((c) => c.str)
        .join(" ")
        .replace(/[ \t]{2,}/g, " ")
        .trim()
    )
    .filter(Boolean)
    .join("\n");
}

async function ocrPdfPages(pdf: any, pageNumbers: number[], totalPages: number, log?: (line: string) => void) {
  log?.(`no selectable text on ${pageNumbers.length}/${totalPages} page(s): running browser OCR…`);
  const worker = await createWorker("eng");
  const out = new Map<number, string>();
  try {
    for (const pageNum of pageNumbers) {
      log?.(`OCR scanning page ${pageNum}/${totalPages}…`);
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 2.2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      await page.render({ canvasContext: ctx, viewport }).promise;
      const { data } = await worker.recognize(canvas);
      if (data?.text) out.set(pageNum, cleanInput(data.text));
    }
  } finally {
    await worker.terminate().catch(() => {});
  }
  return out;
}

export async function extractFromPdfBuffer(buf: ArrayBuffer, prev?: Portfolio | null, log?: (line: string) => void) {
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
  const totalPages = pdf.numPages;
  const pageTexts: { num: number; text: string }[] = [];
  const links: string[] = [];
  let authorHint = "";
  let titleHint = "";

  try {
    const meta = await pdf.getMetadata().catch(() => null);
    const info = (meta?.info || {}) as Record<string, any>;
    authorHint = String(info.Author || "").trim();
    titleHint = String(info.Title || "").trim();
  } catch { /* metadata optional */ }

  for (let p = 1; p <= totalPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const raw = itemsToLines(tc.items || []);
    pageTexts.push({ num: p, text: cleanInput(raw) });
    try {
      const ann = await page.getAnnotations();
      for (const a of ann) {
        if (a?.url) links.push(a.url);
      }
    } catch { /* links optional */ }
  }

  const blankPages = pageTexts.filter((p) => p.text.replace(/\s+/g, "").length < 40).map((p) => p.num);
  if (blankPages.length > 0) {
    const ocrMap = await ocrPdfPages(pdf, blankPages, totalPages, log);
    for (const p of pageTexts) {
      if (ocrMap.has(p.num)) p.text = ocrMap.get(p.num)!;
    }
  }

  let text = stripRepeatingHeadersFooters(pageTexts.map((p) => p.text).filter((t) => t.trim()));
  if (!text.trim()) throw new Error("could not extract any text from this PDF, even after OCR");

  const missingLinks = [...new Set(links)].filter((u) => !text.includes(u));
  if (missingLinks.length) text = `${text}\n\n${missingLinks.join("\n")}`;

  return extractFromText(text, prev, { authorHint, titleHint });
}
