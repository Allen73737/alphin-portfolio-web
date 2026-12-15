/* Contact requests and chat, against the real server over HTTP. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "portfolio-chat-"));
const PORT = 18787;
let server;

fs.mkdirSync(path.join(dir, "empty-dist"));
function start(extraEnv = {}) {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, [path.join(here, "../src/index.mjs")], {
      env: { ...process.env, API_PORT: PORT, API_HOST: "127.0.0.1", DATABASE_URL: "", ADMIN_USER: "admin", ADMIN_PASS: "", ADMIN_TOKEN: "", CLAUDE_DISABLED: "1", DATA_DIR: path.join(dir, "data"), RESUME_DIR: path.join(dir, "resume"), SNAPSHOT_FILE: "off", STATIC_DIR: path.join(dir, "empty-dist"), ...extraEnv },
    });
    server.stdout.on("data", (d) => String(d).includes("portfolio backend") && resolve());
    server.stderr.on("data", (d) => console.error(String(d)));
    server.on("exit", (code) => reject(new Error(`server exited (${code})`)));
  });
}
const stop = () => new Promise((r) => { server.removeAllListeners("exit"); server.on("exit", r); server.kill(); });
before(start);
after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });

function call(method, url, { body, key, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: PORT, method, path: url, headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...headers } }, (res) => {
      let data = "";
      res.setEncoding("utf8").on("data", (c) => (data += c)).on("end", () => resolve({ status: res.statusCode, headers: res.headers, data: data && JSON.parse(data) }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
function stream(url, key) {
  const events = [];
  const req = http.get({ host: "127.0.0.1", port: PORT, path: url, headers: key ? { Authorization: `Bearer ${key}` } : {} }, (res) => {
    let buf = "";
    res.setEncoding("utf8").on("data", (c) => {
      buf += c;
      for (let i; (i = buf.indexOf("\n\n")) >= 0; buf = buf.slice(i + 2)) if (buf.startsWith("data: ")) events.push(JSON.parse(buf.slice(6, i)));
    }).on("error", () => {});
  });
  req.on("error", () => {});
  const until = async (fn) => {
    for (let i = 0; i < 200; i++) {
      const hit = events.find(fn);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`event not seen; got ${JSON.stringify(events.map((e) => e.type))}`);
  };
  return { events, until, close: () => req.destroy() };
}
const ask = (over = {}) => call("POST", "/api/contact", { body: { name: "Ada", email: "ada@example.com", type: "CONSULTING", message: "Hello!", ...over } });

test("request, accept, live chat both ways, receipts, close, restart, delete", async () => {
  const admin = stream("/api/inbox/stream");
  await admin.until((e) => e.type === "list");
  const { status, data } = await ask();
  assert.equal(status, 201);
  const { key, conversation: { id } } = data;
  assert.ok(!JSON.stringify(data).includes("keyHash"));
  const seen = await admin.until((e) => e.type === "update" && e.conversation.id === id && e.message);
  assert.equal(seen.conversation.unread, 1);
  assert.equal(seen.message.text, "Hello!");

  assert.equal((await call("POST", `/api/chat/${id}/messages`, { key, body: { text: "too early" } })).status, 409);
  const visitor = stream(`/api/chat/${id}/stream`, key);
  assert.equal((await visitor.until((e) => e.type === "full")).conversation.adminOnline, true);

  assert.equal((await call("POST", `/api/inbox/${id}/accept`)).status, 200);
  await visitor.until((e) => e.type === "update" && e.conversation.status === "accepted");
  assert.equal((await call("POST", `/api/inbox/${id}/accept`)).status, 409);

  await call("POST", `/api/inbox/${id}/messages`, { body: { text: "Hi Ada" } });
  assert.equal((await visitor.until((e) => e.message?.text === "Hi Ada")).message.from, "admin");
  await call("POST", `/api/chat/${id}/typing`, { key });
  await admin.until((e) => e.type === "typing" && e.id === id);
  await call("POST", `/api/chat/${id}/messages`, { key, body: { text: "Grüße <b>x</b>" } });
  assert.equal((await admin.until((e) => e.message?.text === "Grüße <b>x</b>")).conversation.unread, 1);
  await call("POST", `/api/inbox/${id}/read`);
  await visitor.until((e) => e.type === "update" && e.conversation.readByAdmin === 3);
  admin.close();
  await visitor.until((e) => e.type === "presence" && e.online === false);

  assert.equal((await call("POST", `/api/inbox/${id}/close`)).status, 200);
  assert.equal((await call("POST", `/api/chat/${id}/messages`, { key, body: { text: "late" } })).status, 409);
  visitor.close();

  await stop();
  await start();
  const kept = await call("GET", `/api/inbox/${id}`);
  assert.equal(kept.data.messages.length, 3);
  assert.equal(kept.data.status, "closed");

  assert.equal((await call("DELETE", `/api/chat/${id}`, { key })).status, 200);
  assert.equal((await call("GET", `/api/inbox/${id}`)).status, 404);
  assert.equal(fs.readdirSync(path.join(dir, "data", "chats")).length, 0);
});

test("a half-finished build answers 503 and keeps the server alive", async () => {
  assert.equal((await call("GET", "/")).status, 503);
  assert.equal((await call("GET", "/api/health")).status, 200);
});

test("a visitor can only reach their own conversation", async () => {
  const a = (await ask()).data, b = (await ask({ name: "Bob" })).data;
  for (const key of [undefined, "wrong", b.key]) {
    assert.equal((await call("GET", `/api/chat/${a.conversation.id}/stream`, { key })).status, 404);
    assert.equal((await call("DELETE", `/api/chat/${a.conversation.id}`, { key })).status, 404);
  }
});

test("the inbox is closed to other machines, faked addresses, foreign hosts and other sites", async () => {
  const { data } = await ask();
  const one = `/api/inbox/${data.conversation.id}`;
  assert.equal((await call("GET", one, { headers: { "X-Forwarded-For": "192.168.0.50" } })).status, 401);
  assert.equal((await call("GET", one, { headers: { "X-Forwarded-For": "127.0.0.1, 192.168.0.50" } })).status, 401, "client-supplied prefix must not count");
  assert.equal((await call("GET", one, { headers: { Host: "evil.example" } })).status, 401);
  assert.equal((await call("POST", `${one}/accept`, { headers: { Origin: "https://evil.example" } })).status, 403);
  assert.equal((await call("POST", `${one}/accept`, { headers: { Origin: "null" } })).status, 403);
  assert.equal((await call("POST", `${one}/accept`, { headers: { Origin: `http://127.0.0.1:${PORT}` } })).status, 200);
});

test("bad input, bots and floods are refused", async () => {
  assert.equal((await ask({ email: "nope" })).status, 400);
  assert.equal((await ask({ name: " " })).status, 400);
  assert.equal((await ask({ website: "spam" })).status, 400);
  assert.equal((await ask({ message: "x".repeat(2001) })).status, 400);
  assert.equal((await call("POST", "/api/contact", { body: null })).status, 400);
  let last;
  for (let i = 0; i < 9; i++) last = await ask();
  assert.equal(last.status, 429);
});

test("admin login protects resume uploads, versions, and inbox even on localhost", async () => {
  await stop();
  await start({ ADMIN_USER: "admin", ADMIN_PASS: "secret-pass-123" });

  const authBefore = await call("GET", "/api/auth");
  assert.equal(authBefore.data.admin, false);
  assert.equal(authBefore.data.loginRequired, true);
  assert.equal((await call("GET", "/api/versions")).status, 401);
  assert.equal((await call("POST", "/api/resume", { body: {} })).status, 401);
  assert.equal((await call("GET", "/api/inbox/stream")).status, 401);

  assert.equal((await call("POST", "/api/login", { body: { username: "admin", password: "wrong" } })).status, 401);
  const ok = await call("POST", "/api/login", { body: { username: "admin", password: "secret-pass-123" } });
  assert.equal(ok.status, 200);
  assert.ok(ok.data.token);

  const authAfter = await call("GET", "/api/auth", { key: ok.data.token });
  assert.equal(authAfter.data.admin, true);
  assert.equal(authAfter.headers["x-frame-options"], "DENY");
  assert.equal(authAfter.headers["x-content-type-options"], "nosniff");
  assert.equal(authAfter.headers["x-robots-tag"], "noindex, nofollow");
  assert.equal((await call("GET", "/api/versions", { key: ok.data.token })).status, 200);

  // Server-side logout revokes the token immediately
  assert.equal((await call("POST", "/api/logout", { key: ok.data.token })).status, 200);
  assert.equal((await call("GET", "/api/versions", { key: ok.data.token })).status, 401);
});
