/* Server-sent events: every open page gets build progress in real time. */

const clients = new Set();
/* events of the build in progress, replayed to pages that connect mid-build */
let running = [];

const MAX_CLIENTS = 200;

export function attach(req, res, hello) {
  if (clients.size >= MAX_CLIENTS) {
    res.writeHead(503, { "Content-Type": "application/json; charset=utf-8" });
    return res.end('{"error":"too many live listeners"}');
  }
  req.setTimeout?.(0);
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 3000\n\n");
  clients.add(res);
  send(res, { ...hello, clients: clients.size });
  for (const ev of running) send(res, ev);
  const beat = setInterval(() => res.write(": beat\n\n"), 20000);
  res.on("close", () => {
    clearInterval(beat);
    clients.delete(res);
  });
}

function send(res, ev) {
  res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`);
}

export function emit(ev) {
  if (ev.type === "build:start") running = [];
  running.push(ev);
  if (ev.type === "build:done" || ev.type === "build:error" || ev.type === "build:skip") running = [];
  for (const res of clients) send(res, ev);
}

export const clientCount = () => clients.size;
