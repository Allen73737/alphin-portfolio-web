/* Real-time visitor & admin chat powered by Back4App (Parse Server).
   Visitors sign in anonymously and attach strict Parse ACLs so each
   visitor can only access their own conversation, while Admin role
   users can view and reply to all conversations. */
import { useSyncExternalStore } from "react";
import { Parse, parseReady, subscribeParseQuery, visitorAndAdminAcl } from "./parseClient";
import { t } from "../i18n";

export type ChatStatus = "pending" | "accepted" | "declined" | "closed";
export type Message = { id?: string; seq: number; from: "visitor" | "admin"; text: string; at: string };
export type VisitorMeta = { id: string; visitorId: string; name: string; status: ChatStatus; adminOnline: boolean; readByAdmin: number; readByVisitor: number; unread: number; lastSeq: number };
export type VisitorChat = VisitorMeta & { messages: Message[] };
export type InboxItem = { id: string; visitorId: string; name: string; email: string; type: string; status: ChatStatus; createdAt: string; updatedAt: string; online: boolean; preview: string; unread: number; readByVisitor: number; readByAdmin: number; lastSeq: number; visitorTypingAt: number };
export type ChatRequest = { name: string; email: string; type: string; message: string; website?: string };
export const MAX_TEXT = 2000;

export const addMessage = (list: Message[], m?: Message) =>
  !m || list.some((x) => x.seq === m.seq) ? list : [...list, m].sort((a, b) => a.seq - b.seq);

type Session = { id: string; visitorId: string };
type State = { session: Session | null; chat: VisitorChat | null; open: boolean; connected: boolean; typing: boolean };
const KEY = "portfolio-chat";

function stored(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    return s?.id && s?.visitorId ? s : null;
  } catch {
    return null;
  }
}

let state: State = { session: stored(), chat: null, open: false, connected: false, typing: false };
const subs = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => { subs.delete(f); };
};
export const useVisitorChat = () => useSyncExternalStore(subscribe, () => state, () => state);
export const setChatOpen = (open: boolean) => set({ open });

let stopConv: (() => void) | null = null;
let stopMsgs: (() => void) | null = null;
let typingTimer = 0;
let latestConv: Parse.Object | null = null;
let latestMsgs: Message[] = [];

function syncVisitorSnapshot() {
  if (!latestConv) return;
  const now = Date.now();
  const adminOnline = now - Number(latestConv.get("adminOnlineAt") || 0) < 45_000;
  const isTyping = now - Number(latestConv.get("adminTypingAt") || 0) < 4_000;
  if (isTyping) {
    clearTimeout(typingTimer);
    typingTimer = window.setTimeout(() => set({ typing: false }), 4000);
  }
  const readByVisitor = Number(latestConv.get("readByVisitor") || 0);
  const unread = latestMsgs.filter((m) => m.from === "admin" && m.seq > readByVisitor).length;
  set({
    connected: true,
    typing: isTyping,
    chat: {
      id: latestConv.id!,
      visitorId: String(latestConv.get("visitorId") || ""),
      name: String(latestConv.get("name") || ""),
      status: (latestConv.get("status") || "pending") as ChatStatus,
      adminOnline,
      readByAdmin: Number(latestConv.get("readByAdmin") || 0),
      readByVisitor,
      unread,
      lastSeq: Number(latestConv.get("lastSeq") || latestMsgs.length),
      messages: latestMsgs,
    },
  });
}

export function connectVisitor() {
  const s = state.session;
  if (!parseReady || !s || stopConv) return;

  stopConv = subscribeParseQuery(
    () => new Parse.Query("Conversation").equalTo("objectId", s.id),
    {
      pollMs: 4000,
      onStatus: (connected) => set({ connected }),
      onData: (rows) => {
        if (!rows.length) {
          forget();
          return;
        }
        latestConv = rows[0];
        syncVisitorSnapshot();
      },
    },
  );

  stopMsgs = subscribeParseQuery(
    () => new Parse.Query("Message").equalTo("conversationId", s.id).ascending("seq").limit(500),
    {
      pollMs: 4000,
      onData: (rows) => {
        latestMsgs = rows.map((m) => ({
          id: m.id,
          seq: Number(m.get("seq") || 0),
          from: m.get("from") as "visitor" | "admin",
          text: String(m.get("text") || ""),
          at: String(m.get("at") || m.createdAt?.toISOString() || ""),
        }));
        syncVisitorSnapshot();
      },
    },
  );
}

export function forget() {
  stopConv?.();
  stopMsgs?.();
  stopConv = null;
  stopMsgs = null;
  latestConv = null;
  latestMsgs = [];
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
  set({ session: null, chat: null, connected: false, typing: false });
}

export async function startChat(input: ChatRequest) {
  if (!parseReady) throw new Error("unavailable");
  if (input.website) throw Object.assign(new Error("request refused"), { answered: true });
  if (state.chat?.status === "accepted") return sendVisitor(input.message || input.type || "👋");
  if (state.chat?.status === "pending") {
    throw Object.assign(
      new Error(t("Your earlier request is still waiting for an answer. You can see it in the chat.", "Ihre frühere Anfrage wartet noch auf Antwort. Sie finden sie im Chat.")),
      { answered: true },
    );
  }

  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 80);
  const email = input.email.replace(/\s+/g, " ").trim().slice(0, 120);
  const text = input.message.replace(/\r\n/g, "\n").trim().slice(0, MAX_TEXT);
  if (!name) throw Object.assign(new Error("please enter your name"), { answered: true });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Object.assign(new Error("please enter a valid email address"), { answered: true });

  let user = Parse.User.current();
  if (!user) {
    user = await Parse.AnonymousUtils.logIn();
  }
  if (!user?.id) throw new Error("unavailable");

  const acl = visitorAndAdminAcl(user);
  const now = new Date().toISOString();
  const firstText = text || "(no message)";

  const conv = new Parse.Object("Conversation");
  conv.setACL(acl);
  conv.set({
    visitorId: user.id,
    name,
    email,
    type: input.type.replace(/\s+/g, " ").trim().slice(0, 60),
    status: "pending",
    createdAtIso: now,
    updatedAtIso: now,
    readByAdmin: 0,
    readByVisitor: 1,
    visitorTypingAt: 0,
    adminTypingAt: 0,
    adminOnlineAt: 0,
    preview: firstText.slice(0, 120),
    lastSeq: 1,
  });
  await conv.save();

  const msg = new Parse.Object("Message");
  msg.setACL(acl);
  msg.set({
    conversationId: conv.id!,
    visitorId: user.id,
    seq: 1,
    from: "visitor",
    text: firstText,
    at: now,
  });
  await msg.save();

  forget();
  const session = { id: conv.id!, visitorId: user.id };
  try { localStorage.setItem(KEY, JSON.stringify(session)); } catch { /* storage blocked */ }
  latestConv = conv;
  latestMsgs = [{ id: msg.id, seq: 1, from: "visitor", text: firstText, at: now }];
  set({
    session,
    chat: {
      id: conv.id!,
      visitorId: user.id,
      name,
      status: "pending",
      adminOnline: false,
      readByAdmin: 0,
      readByVisitor: 1,
      unread: 0,
      lastSeq: 1,
      messages: latestMsgs,
    },
  });
  connectVisitor();
}

export async function sendVisitor(rawText: string) {
  if (!parseReady || !state.session || !state.chat) throw new Error("no conversation");
  const text = rawText.replace(/\r\n/g, "\n").trim();
  if (!text || text.length > MAX_TEXT) throw new Error("invalid message");
  if (state.chat.status !== "accepted") throw new Error("conversation not accepted");

  const user = Parse.User.current();
  if (!user) throw new Error("session expired");

  const seq = (state.chat.lastSeq || state.chat.messages.length) + 1;
  const now = new Date().toISOString();

  const msg = new Parse.Object("Message");
  msg.setACL(visitorAndAdminAcl(user));
  msg.set({
    conversationId: state.session.id,
    visitorId: state.session.visitorId,
    seq,
    from: "visitor",
    text,
    at: now,
  });
  await msg.save();

  const conv = latestConv || Parse.Object.extend("Conversation").createWithoutData(state.session.id);
  conv.set({
    lastSeq: seq,
    readByVisitor: seq,
    preview: text.slice(0, 120),
    updatedAtIso: now,
    visitorTypingAt: 0,
  });
  await conv.save();
}

export async function markVisitorRead() {
  if (!parseReady || !state.session || !state.chat) return;
  const last = state.chat.messages.at(-1)?.seq || 0;
  if (state.chat.readByVisitor >= last) return;
  const conv = latestConv || Parse.Object.extend("Conversation").createWithoutData(state.session.id);
  conv.set("readByVisitor", last);
  await conv.save().catch(() => {});
}

let lastTypingSent = 0;
export function visitorTyping() {
  if (!parseReady || !state.session || state.chat?.status !== "accepted") return;
  const now = Date.now();
  if (now - lastTypingSent < 2000) return;
  lastTypingSent = now;
  const conv = latestConv || Parse.Object.extend("Conversation").createWithoutData(state.session.id);
  conv.set("visitorTypingAt", now);
  conv.save().catch(() => {});
}

export async function deleteChat() {
  const s = state.session;
  forget();
  if (!parseReady || !s) return;
  try {
    const msgs = await new Parse.Query("Message").equalTo("conversationId", s.id).find();
    if (msgs.length) await Parse.Object.destroyAll(msgs);
    const conv = await new Parse.Query("Conversation").equalTo("objectId", s.id).first();
    if (conv) await conv.destroy();
  } catch { /* ignore */ }
}
