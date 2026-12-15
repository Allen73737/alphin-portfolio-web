/* Contact requests and live chat.
   A visitor sends a request; it stays "pending" until the admin accepts it,
   then both sides can write. Each conversation is one JSON file in
   data/chats/. The visitor proves ownership with a random key that only
   their browser holds; the server stores just its hash.                  */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { dbEnabled, initDb, query } from "./db.mjs";

export class ChatError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const LIMITS = { name: 80, email: 120, type: 60, text: 2000, messages: 500, pending: 200 };
const NEXT = { accept: ["pending", "declined", "closed"], decline: ["pending"], close: ["accepted"] };
const STATUS = { accept: "accepted", decline: "declined", close: "closed" };

const hash = (s) => crypto.createHash("sha256").update(s).digest("hex");
const line = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
function body(v) {
  const text = typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "";
  if (text.length > LIMITS.text) throw new ChatError(400, `message too long (max ${LIMITS.text} characters)`);
  return text;
}

export function createChat(dir) {
  const chats = new Map();
  const writes = new Map(); // per conversation, so saves never overlap
  const admins = new Set();
  const visitors = new Map(); // id -> Set of streams

  const file = (id) => path.join(dir, `${id}.json`);

  async function init() {
    if (dbEnabled()) {
      await initDb();
      const res = await query("SELECT data FROM chat_conversations");
      for (const row of res.rows) {
        if (row.data?.id) chats.set(row.data.id, row.data);
      }
      return;
    }
    await fs.mkdir(dir, { recursive: true });
    for (const name of await fs.readdir(dir)) {
      if (!/^[a-f0-9]{16}\.json$/.test(name)) continue;
      try {
        const c = JSON.parse(await fs.readFile(path.join(dir, name), "utf8"));
        chats.set(c.id, c);
      } catch (error) {
        console.error(`chat: skipped unreadable ${name}: ${error.message}`);
      }
    }
  }

  function save(c) {
    const job = (writes.get(c.id) || Promise.resolve()).catch(() => {}).then(async () => {
      if (!chats.has(c.id)) return; // deleted meanwhile
      if (dbEnabled()) {
        await query(
          "INSERT INTO chat_conversations (id, data, updated_at) VALUES ($1, $2::jsonb, NOW()) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()",
          [c.id, JSON.stringify(c)],
        );
        return;
      }
      const tmp = `${file(c.id)}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(c, null, 2));
      await fs.rename(tmp, file(c.id));
    });
    writes.set(c.id, job);
    return job;
  }

  /* ─── views: the key hash never leaves the server ─────────────── */
  const online = (id) => Boolean(visitors.get(id)?.size);
  function summary(c) {
    const last = c.messages.at(-1);
    return {
      id: c.id, name: c.name, email: c.email, type: c.type, status: c.status,
      createdAt: c.createdAt, updatedAt: c.updatedAt, online: online(c.id),
      preview: last ? last.text.slice(0, 120) : "",
      unread: c.messages.filter((m) => m.from === "visitor" && m.seq > c.readByAdmin).length,
      readByVisitor: c.readByVisitor,
    };
  }
  const adminView = (c) => ({ ...summary(c), messages: c.messages });
  const visitorMeta = (c) => ({
    id: c.id, name: c.name, status: c.status, adminOnline: admins.size > 0, readByAdmin: c.readByAdmin,
    unread: c.messages.filter((m) => m.from === "admin" && m.seq > c.readByVisitor).length,
  });
  const visitorView = (c) => ({ ...visitorMeta(c), messages: c.messages });

  /* ─── live streams ────────────────────────────────────────────── */
  const send = (res, ev) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
  const toAdmins = (ev) => admins.forEach((r) => send(r, ev));
  const toVisitor = (id, ev) => visitors.get(id)?.forEach((r) => send(r, ev));

  function changed(c, message) {
    toAdmins({ type: "update", conversation: summary(c), message });
    toVisitor(c.id, { type: "update", conversation: visitorMeta(c), message });
  }
  function open(res, first, onClose) {
    res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    send(res, first);
    const beat = setInterval(() => res.write(": beat\n\n"), 20000);
    res.on("close", () => {
      clearInterval(beat);
      onClose();
    });
  }
  function presence() {
    for (const id of visitors.keys()) toVisitor(id, { type: "presence", online: admins.size > 0 });
  }
  function streamAdmin(res) {
    admins.add(res);
    open(res, { type: "list", conversations: list() }, () => {
      admins.delete(res);
      if (!admins.size) presence();
    });
    if (admins.size === 1) presence();
  }
  function streamVisitor(c, res) {
    if (!visitors.has(c.id)) visitors.set(c.id, new Set());
    const set = visitors.get(c.id);
    if (set.size >= 5) throw new ChatError(429, "this chat is open in too many tabs");
    set.add(res);
    open(res, { type: "full", conversation: visitorView(c) }, () => {
      set.delete(res);
      if (!set.size) visitors.delete(c.id);
      if (chats.has(c.id)) toAdmins({ type: "update", conversation: summary(c) });
    });
    toAdmins({ type: "update", conversation: summary(c) });
  }

  /* ─── actions ─────────────────────────────────────────────────── */
  function list() {
    return [...chats.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(summary);
  }
  function find(id) {
    const c = chats.get(id);
    if (!c) throw new ChatError(404, "conversation not found");
    return c;
  }
  /* same answer for a wrong id and a wrong key, so ids can't be probed */
  function authVisitor(id, key) {
    const c = chats.get(id);
    const given = Buffer.from(hash(String(key || "")));
    if (!c || !crypto.timingSafeEqual(given, Buffer.from(c.keyHash))) throw new ChatError(404, "conversation not found");
    return c;
  }
  function append(c, from, text) {
    const message = { seq: (c.messages.at(-1)?.seq || 0) + 1, from, text, at: new Date().toISOString() };
    c.messages.push(message);
    c.updatedAt = message.at;
    if (from === "admin") c.readByAdmin = message.seq;
    if (from === "visitor") c.readByVisitor = message.seq;
    return message;
  }

  async function request(input) {
    const name = line(input?.name, LIMITS.name), email = line(input?.email, LIMITS.email), text = body(input?.message);
    if (!name) throw new ChatError(400, "please enter your name");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ChatError(400, "please enter a valid email address");
    if ([...chats.values()].filter((c) => c.status === "pending").length >= LIMITS.pending) throw new ChatError(503, "the inbox is full right now: please use email instead");
    const key = crypto.randomBytes(32).toString("base64url");
    const now = new Date().toISOString();
    const c = { id: crypto.randomBytes(8).toString("hex"), keyHash: hash(key), name, email, type: line(input?.type, LIMITS.type), status: "pending", createdAt: now, updatedAt: now, readByAdmin: 0, readByVisitor: 0, messages: [] };
    const message = append(c, "visitor", text || "(no message)");
    chats.set(c.id, c);
    await save(c);
    toAdmins({ type: "update", conversation: summary(c), message });
    return { key, conversation: visitorView(c) };
  }

  async function act(id, action) {
    const c = find(id);
    if (!NEXT[action]) throw new ChatError(404, "unknown action");
    if (!NEXT[action].includes(c.status)) throw new ChatError(409, `this conversation is already ${c.status}`);
    c.status = STATUS[action];
    c.updatedAt = new Date().toISOString();
    await save(c);
    changed(c);
    return adminView(c);
  }

  async function say(c, from, input) {
    const text = body(input?.text);
    if (!text) throw new ChatError(400, "empty message");
    if (c.status !== "accepted") throw new ChatError(409, c.status === "pending" ? "the request has not been accepted yet" : `this conversation is ${c.status}`);
    if (c.messages.length >= LIMITS.messages) throw new ChatError(409, "this conversation is full: please continue by email");
    const message = append(c, from, text);
    await save(c);
    changed(c, message);
    return message;
  }

  async function read(c, side) {
    const last = c.messages.at(-1)?.seq || 0;
    const field = side === "admin" ? "readByAdmin" : "readByVisitor";
    if (c[field] >= last) return;
    c[field] = last;
    await save(c);
    changed(c);
  }

  function typing(c, from) {
    if (c.status !== "accepted") return;
    if (from === "admin") toVisitor(c.id, { type: "typing" });
    else toAdmins({ type: "typing", id: c.id });
  }

  async function remove(c) {
    chats.delete(c.id);
    await (writes.get(c.id) || Promise.resolve()).catch(() => {});
    writes.delete(c.id);
    if (dbEnabled()) await query("DELETE FROM chat_conversations WHERE id = $1", [c.id]);
    else await fs.rm(file(c.id), { force: true });
    toAdmins({ type: "removed", id: c.id });
    toVisitor(c.id, { type: "removed" });
  }

  return { init, request, list, find, adminView, visitorView, authVisitor, act, say, read, typing, remove, streamAdmin, streamVisitor };
}
