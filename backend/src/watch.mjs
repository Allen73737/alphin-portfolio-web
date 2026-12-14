/* Watches the resume folder: save a new resume there and the site rebuilds.
   Editors write files in several steps, so changes settle for a moment
   before a build starts; unchanged content is skipped by hash.          */
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { enqueue, mimeFor } from "./pipeline.mjs";

export function watchResumes(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const timers = new Map();
  const consider = (name) => {
    if (!name || name.startsWith(".") || name.startsWith("~$") || !mimeFor(name) || /readme/i.test(name)) return;
    clearTimeout(timers.get(name));
    timers.set(name, setTimeout(async () => {
      timers.delete(name);
      try {
        const buf = await fsp.readFile(path.join(dir, name));
        if (buf.length) enqueue({ buf, name }, { origin: "watch" });
      } catch {
        /* deleted or still locked */
      }
    }, 900));
  };
  fs.watch(dir, (_event, name) => consider(name?.toString()));
  return {
    /* build the newest resume in the folder once at startup */
    async initial() {
      const files = (await fsp.readdir(dir)).filter((n) => mimeFor(n) && !/readme/i.test(n) && !n.startsWith("."));
      if (!files.length) return;
      const stats = await Promise.all(files.map(async (n) => ({ n, t: (await fsp.stat(path.join(dir, n))).mtimeMs })));
      consider(stats.sort((a, b) => b.t - a.t)[0].n);
    },
  };
}
