/* Resume → portfolio JSON with Claude. Reads PDFs natively, writes the
   site copy in English and German, and keeps the wording of anything the
   resume did not change so rebuilds only touch what actually moved.    */
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { CONFIG } from "../config.mjs";
import { RESUME_SCHEMA, VISUALS } from "../schema.mjs";

const SYSTEM = `You turn a person's resume into the content of their personal portfolio website.
The site is a dark, robotic, premium engineering portfolio, available in English and German.

Return JSON matching the schema. Rules:
- Use only facts stated in the resume. Never invent employers, dates, numbers, tools, degrees or links. Leave a string empty when the resume does not give it.
- Every text field has "en" and "de". Write natural, idiomatic German, not word-for-word translation. Keep product and tool names as they are.
- Voice: confident, concrete, engineering-first; short sentences; no buzzwords, no first-person "I" except in about.statement and about.lede.
- profile.headline: the person's main professional title. profile.status: a short line such as "Open to roles · City, Country"; profile.availability: availability as stated in the resume, else a neutral line like "Open to new opportunities".
- roles: 3 to 5 rotating hero titles that the resume supports, most important first.
- about.statement: exactly 3 fragments that read as one bold sentence about what the person builds, e.g. "I build robots that" / "see, decide," / "and act — reliably.".
- about.lede: one sentence summary. about.paragraphs: 2 short paragraphs on strengths and scope.
- about.stats: exactly 4 counts you can derive from the resume (platforms, roles, years, systems...). value is a whole number, suffix like "+" or " yrs" (German " J.").
- about.languages: spoken languages with CEFR level when given; pct is a bar length 5-100 matching the level (C2≈95, C1≈88, B2≈70, B1≈48, A2≈30, native=100).
- projects: 3 to 8. Use the resume's projects and theses; if there are fewer than 3, use the most substantial pieces of work from the experience section. title ≤ 6 words, short ≤ 3 words, type = "Domain · Context", year = a year or ONGOING / ACADEMIC / PROTOTYPE (German LAUFEND / STUDIUM / PROTOTYP), spec = main tools joined with " · ", desc = 1-2 sentences, tags = 3-5 tools or topics. visual is the image theme closest to the project: ${VISUALS.join(", ")}.
- timeline: every job and degree, newest first. period as "MM.YY—MM.YY", with "NOW" / "HEUTE" for ongoing. detail = 1-3 sentences of concrete work and results.
- skills: 4 to 6 domains, 4-6 items each, ordered by strength. score 0.6-0.98 reflects relative depth shown in the resume.
- phases: exactly 3 steps describing how this person works (e.g. perceive / plan & simulate / deploy & validate), grounded in their tools. meta is UPPERCASE keywords joined with " · ".
- If a previous version of the site content is given, keep the exact wording, order and translations of every item whose facts did not change, so only real changes show up as updates.`;

/* credentials come from ANTHROPIC_API_KEY or an `ant auth login` profile,
   which the SDK finds on its own; CLAUDE_DISABLED=1 forces the text parser */
export const claudeEnabled = () => process.env.CLAUDE_DISABLED !== "1";
/* best guess without calling the API: a key in the environment or a saved sign-in */
export const claudeCredentials = () =>
  Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE) ||
  [path.join(os.homedir(), ".config", "anthropic"), path.join(process.env.APPDATA || os.homedir(), "Anthropic")].some((d) => existsSync(path.join(d, "credentials")));
export class CredentialsError extends Error {}

/* strip ids and build metadata so Claude sees only content */
function previousContent(prev) {
  if (!prev) return null;
  const strip = (list) => list.map(({ id, ...rest }) => rest);
  return { profile: prev.profile, roles: prev.roles, about: prev.about, projects: strip(prev.projects), timeline: strip(prev.timeline), skills: strip(prev.skills), phases: strip(prev.phases) };
}

/* file: {buf, mime, name}; log(line) reports progress */
export async function extractWithClaude(file, prev, log) {
  let client;
  try {
    client = new Anthropic();
  } catch (error) {
    throw new CredentialsError(`no Claude credentials (${error.message})`);
  }
  const content = [];
  if (file.mime === "application/pdf") {
    content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: file.buf.toString("base64") }, title: file.name });
  } else {
    content.push({ type: "text", text: `<resume filename="${file.name}">\n${file.buf.toString("utf8")}\n</resume>` });
  }
  const before = previousContent(prev);
  if (before) content.push({ type: "text", text: `<previous_site_content>\n${JSON.stringify(before)}\n</previous_site_content>` });
  content.push({ type: "text", text: "Build the portfolio content from this resume." });

  log(`model ${CONFIG.model} · reading ${file.mime === "application/pdf" ? "PDF" : "text"} (${(file.buf.length / 1024).toFixed(0)} KB)`);

  const stream = client.beta.messages.stream({
    model: CONFIG.model,
    max_tokens: 32000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema: RESUME_SCHEMA } },
    system: SYSTEM,
    messages: [{ role: "user", content }],
  });

  // narrate items as they appear in the streamed JSON
  let text = "";
  const seen = new Set();
  const spot = [
    [/"timeline":\[/g, () => "assembling timeline"],
    [/"projects":\[/g, () => "assembling projects"],
    [/"skills":\[/g, () => "calibrating skill matrix"],
    [/"title":\{"en":"([^"]{2,90})"/g, (m) => `  project · ${m[1]}`],
    [/"role":\{"en":"([^"]{2,90})"/g, (m) => `  entry · ${m[1]}`],
    [/"label":\{"en":"([^"]{2,40})","de":"[^"]*"\},"score"/g, (m) => `  skill domain · ${m[1]}`],
  ];
  stream.on("text", (delta) => {
    text += delta;
    for (const [re, fmt] of spot) {
      for (const m of text.matchAll(re)) {
        const key = `${re.source}@${m.index}`;
        if (seen.has(key)) continue;
        seen.add(key);
        log(fmt(m));
      }
    }
  });

  let msg;
  try {
    msg = await stream.finalMessage();
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) throw new CredentialsError("Claude rejected the credentials: check ANTHROPIC_API_KEY or run `ant auth login`");
    if (error instanceof Anthropic.RateLimitError) throw new Error("Claude rate limit reached: try again in a minute");
    if (error instanceof Anthropic.BadRequestError) throw new Error(`Claude could not read this file: ${error.message}`);
    if (error instanceof Anthropic.APIError) throw new Error(`Claude API error ${error.status}: ${error.message}`);
    throw error;
  }

  if (msg.stop_reason === "refusal") throw new Error("Claude declined to process this document");
  if (msg.stop_reason === "max_tokens") throw new Error("the resume produced more content than fits in one build: shorten it and retry");
  const out = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  log(`received ${(out.length / 1024).toFixed(1)} KB · ${msg.usage.input_tokens} in / ${msg.usage.output_tokens} out tokens · served by ${msg.model}`);
  try {
    return JSON.parse(out);
  } catch {
    throw new Error("Claude returned incomplete JSON");
  }
}
