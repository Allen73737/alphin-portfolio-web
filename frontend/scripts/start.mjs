// `pnpm start` for the frontend: the Vite dev server, also accepting the
// familiar `-p 3000` / `--port 3000` / `--port=3000` (Vite itself rejects `-p`).
// The port is handed over as PORT, which vite.figma.config.ts reads.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const args = process.argv.slice(2);
const rest = [];
let port = process.env.PORT;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "-p" || a === "--port") port = args[++i];
  else if (a.startsWith("--port=")) port = a.slice("--port=".length);
  else if (/^-p\d+$/.test(a)) port = a.slice(2);
  else rest.push(a);
}
if (port !== undefined && !/^\d{1,5}$/.test(String(port))) {
  console.error(`invalid port "${port}": use a number, e.g. pnpm start -p 3000`);
  process.exit(1);
}

// vite's "exports" map hides bin/, so find it next to its package.json
const vitePkg = createRequire(import.meta.url).resolve("vite/package.json");
const vite = path.join(path.dirname(vitePkg), "bin", "vite.js");
const child = spawn(process.execPath, [vite, "--host", "0.0.0.0", "--config", "vite.figma.config.ts", ...rest], {
  stdio: "inherit",
  env: port ? { ...process.env, PORT: String(port) } : process.env,
});
child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
