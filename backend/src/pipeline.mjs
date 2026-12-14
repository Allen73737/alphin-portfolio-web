/* The build pipeline: resume in, new live portfolio version out.
   Jobs run one at a time; every stage is broadcast so open pages can
   animate the site rebuilding itself.                               */
import crypto from "node:crypto";
import path from "node:path";
import * as bus from "./bus.mjs";
import * as store from "./store.mjs";
import { normalize, ValidationError } from "./schema.mjs";
import { diff, isEmpty } from "./diff.mjs";
import { extractWithClaude, claudeEnabled, CredentialsError } from "./extract/claude.mjs";
import { extractFromText } from "./extract/text.mjs";
import { extractFromPdf } from "./extract/pdf.mjs";

const MIME = { ".pdf": "application/pdf", ".txt": "text/plain", ".md": "text/markdown", ".markdown": "text/markdown", ".json": "application/json" };
export const ACCEPTED = Object.keys(MIME);
export const mimeFor = (name) => MIME[path.extname(name).toLowerCase()] || null;

const jobs = [];
let queue = Promise.resolve();

export const recentJobs = () => jobs.slice(-20).reverse().map(({ log, ...j }) => ({ ...j, log: log.slice(-200) }));

/* input: {buf, name} for a resume file, or {portfolio, name} for hand-edited JSON */
export function enqueue(input, { force = false, origin = "upload" } = {}) {
  const job = { id: crypto.randomBytes(5).toString("hex"), name: input.name, origin, status: "queued", queuedAt: new Date().toISOString(), log: [] };
  jobs.push(job);
  if (jobs.length > 50) jobs.shift();
  queue = queue.then(() => run(job, input, force)).catch(() => {});
  return job;
}

async function run(job, input, force) {
  const t0 = Date.now();
  const stage = (stage, label, progress) => {
    job.stage = stage;
    bus.emit({ type: "build:stage", jobId: job.id, stage, label, progress });
  };
  const log = (line) => {
    job.log.push(line);
    bus.emit({ type: "build:log", jobId: job.id, line });
  };
  job.status = "running";
  bus.emit({ type: "build:start", jobId: job.id, source: input.name });

  try {
    const prev = await store.get();
    let raw, engine, hash;

    if (input.portfolio) {
      stage("ingest", "Reading portfolio JSON", 0.1);
      raw = input.portfolio;
      engine = "manual";
    } else {
      const mime = mimeFor(input.name);
      if (!mime) throw new ValidationError(`unsupported file type: use ${ACCEPTED.join(", ")}`);
      hash = crypto.createHash("sha256").update(input.buf).digest("hex").slice(0, 16);
      stage("ingest", "Scanning resume", 0.08);
      log(`${input.name} · ${(input.buf.length / 1024).toFixed(1)} KB · sha ${hash}`);
      if (!force && prev?.meta?.hash === hash) {
        log("resume unchanged since the live version: nothing to rebuild");
        job.status = "skipped";
        bus.emit({ type: "build:skip", jobId: job.id, reason: "resume unchanged" });
        return;
      }
      await store.saveResume(input.buf, { hash, ext: path.extname(input.name).toLowerCase(), name: input.name, mime });

      if (mime === "application/json") {
        raw = JSON.parse(input.buf.toString("utf8"));
        engine = "manual";
      } else {
        stage("extract", "Extracting experience, projects & skills", 0.2);
        const file = { buf: input.buf, mime, name: input.name };
        if (claudeEnabled()) {
          try {
            raw = await extractWithClaude(file, prev, log);
            engine = "claude";
          } catch (error) {
            const noCreds = error instanceof CredentialsError || /api key|auth|credential/i.test(String(error?.message));
            if (!noCreds) throw error;
            log(`Claude unavailable (${error.message}): falling back to the built-in offline parser`);
          }
        }
        if (!raw) {
          if (mime === "application/pdf") {
            raw = await extractFromPdf(input.buf, prev, log);
            engine = "pdf-ocr-parser";
            log("parsed with the offline PDF + OCR parser · German copy mirrors English");
          } else {
            raw = extractFromText(input.buf.toString("utf8"), prev);
            engine = "text-parser";
            log("parsed with the offline text parser · German copy mirrors English");
          }
        }
      }
    }

    stage("validate", "Validating structure", 0.72);
    const next = normalize(raw, prev);
    log(`${next.projects.length} projects · ${next.timeline.length} timeline entries · ${next.skills.length} skill domains · ${next.roles.length} roles`);

    stage("diff", "Comparing with the live site", 0.84);
    const d = diff(prev, next);
    for (const line of d.summary) log(line);
    if (isEmpty(d) && !force) {
      log("content identical to the live version: no new version published");
      job.status = "skipped";
      bus.emit({ type: "build:skip", jobId: job.id, reason: "no content changes" });
      return;
    }

    stage("publish", "Publishing new version", 0.94);
    const doc = await store.save(next, { source: input.name, engine, diff: d, hash });
    log(`version ${doc.meta.version} is live · built in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    job.status = "done";
    job.version = doc.meta.version;
    bus.emit({ type: "build:done", jobId: job.id, version: doc.meta.version, diff: d });
  } catch (error) {
    job.status = "failed";
    job.error = error instanceof SyntaxError ? `invalid JSON: ${error.message}` : error.message;
    log(`✕ ${job.error}`);
    bus.emit({ type: "build:error", jobId: job.id, error: job.error });
  }
}

/* rebuild from the stored resume, e.g. after changing the model or prompt */
export async function rebuild() {
  const r = await store.readResume();
  if (!r) throw new Error("no resume uploaded yet");
  return enqueue({ buf: r.buf, name: r.name }, { force: true, origin: "rebuild" });
}
