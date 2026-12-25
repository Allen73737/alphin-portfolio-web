/* Real-time visitor & admin chat powered by Back4App (Parse Server).
   Visitors sign in anonymously and attach strict Parse ACLs so each
   visitor can only access their own conversation, while Admin role
   users can view and reply to all conversations. */
import { useSyncExternalStore } from "react";
import { adminPublicReadAcl, Parse, parseReady, subscribeParseQuery, visitorAndAdminAcl } from "./parseClient";
import { shrinkImage } from "./image";
import { t } from "../i18n";

export type ChatStatus = "pending" | "accepted" | "declined" | "closed";
export type ChatFile = { url: string; name: string; size: number; type: string };
export type Message = { id?: string; seq: number; from: "visitor" | "admin"; text: string; at: string; file?: ChatFile };
export type VisitorMeta = { id: string; visitorId: string; name: string; status: ChatStatus; adminOnline: boolean; readByAdmin: number; readByVisitor: number; unread: number; lastSeq: number };
export type VisitorChat = VisitorMeta & { messages: Message[] };
export type InboxItem = { id: string; visitorId: string; name: string; email: string; type: string; status: ChatStatus; createdAt: string; updatedAt: string; online: boolean; emailReplies: boolean; preview: string; unread: number; readByVisitor: number; readByAdmin: number; lastSeq: number; visitorTypingAt: number };
export type ChatRequest = { name: string; email: string; type: string; message: string; emailReplies?: boolean; website?: string };
export const MAX_TEXT = 2000;
/* matches the cloud code: a visitor can add this many messages while the request waits */
export const PENDING_EXTRA = 5;

export function toMessage(m: Parse.Object): Message {
  const url = String(m.get("fileUrl") || "");
  return {
    id: m.id,
    seq: Number(m.get("seq") || 0),
    from: m.get("from") as "visitor" | "admin",
    text: String(m.get("text") || ""),
    at: String(m.get("at") || m.createdAt?.toISOString() || ""),
    ...(/^https?:\/\//.test(url) ? { file: { url, name: String(m.get("fileName") || "file"), size: Number(m.get("fileSize") || 0), type: String(m.get("fileType") || "") } } : {}),
  };
}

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

/* presence: the visitor counts as on the site while a tab of it is visible (used for
   the admin's "online" dot and to skip reply emails while they are here) */
let beat = 0;
const heartbeat = () => {
  if (document.hidden || !state.session) return;
  const conv = latestConv || Parse.Object.extend("Conversation").createWithoutData(state.session.id);
  conv.set("visitorSeenAt", Date.now());
  conv.save().catch(() => {});
};
function startBeat() {
  if (beat) return;
  heartbeat();
  beat = window.setInterval(heartbeat, 20_000);
  document.addEventListener("visibilitychange", heartbeat);
}
function stopBeat() {
  clearInterval(beat);
  beat = 0;
  document.removeEventListener("visibilitychange", heartbeat);
}

export function connectVisitor() {
  const s = state.session;
  if (!parseReady || !s || stopConv) return;
  startBeat();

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
        latestMsgs = rows.map(toMessage);
        syncVisitorSnapshot();
      },
    },
  );
}

export function forget() {
  stopBeat();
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
    emailReplies: input.emailReplies === true, // only the chat form asks; other contact forms never email
    visitorSeenAt: Date.now(),
    // the anonymous sign-in id: the reply email's link uses it to reopen this chat on any device
    resumeKey: String(user.get("authData")?.anonymous?.id || ""),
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
  if (!canVisitorWrite()) throw new Error(t("Please wait for an answer before sending more.", "Bitte warten Sie auf eine Antwort, bevor Sie mehr senden."));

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
  if (!parseReady || !state.session || !canVisitorWrite()) return;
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

/* accepted chats are open; a waiting request takes a few more messages (details, links, a file) */
export function canVisitorWrite(chat = state.chat) {
  if (!chat) return false;
  if (chat.status === "accepted") return true;
  return chat.status === "pending" && chat.messages.filter((m) => m.from === "visitor").length < 1 + PENDING_EXTRA;
}

/* ─── reopening a chat from the reply email's link (#chat=<id>.<key>) ─── */
const RESUME = /^#chat=([A-Za-z0-9]+)\.([A-Za-z0-9-]{8,})$/;
export let resumeFailed = false;
async function resumeFromLink() {
  const m = location.hash.match(RESUME);
  if (!m || !parseReady) return;
  history.replaceState(history.state, "", location.pathname + location.search); // keep the key out of the address bar
  try {
    const cur = Parse.User.current();
    if (cur && !Parse.AnonymousUtils.isLinked(cur)) return; // a signed-in admin: don't switch accounts
    if (!cur || cur.get("authData")?.anonymous?.id !== m[2]) {
      if (cur) await Parse.User.logOut().catch(() => {});
      await Parse.User.logInWith("anonymous", { authData: { id: m[2] } });
    }
    const user = Parse.User.current();
    const conv = await new Parse.Query("Conversation").get(m[1]);
    if (!user?.id || conv.get("visitorId") !== user.id) throw new Error("not this visitor");
    forget();
    const session = { id: conv.id!, visitorId: user.id };
    try { localStorage.setItem(KEY, JSON.stringify(session)); } catch { /* storage blocked */ }
    set({ session, open: true });
    connectVisitor();
  } catch {
    resumeFailed = true;
    set({ open: true });
  }
}
if (typeof window !== "undefined") resumeFromLink();

/* ─── files ─── */
const FILE_EXT: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  txt: "text/plain", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
export const FILE_ACCEPT = Object.keys(FILE_EXT).map((e) => `.${e}`).join(",");
export const MAX_FILE_MB = 5;

const toBase64 = (blob: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1] || "");
  r.onerror = () => rej(new Error("could not read the file"));
  r.readAsDataURL(blob);
});

/* sent through the "chatFile" cloud function, which checks the sender and stores the file */
export async function uploadChatFile(conversationId: string, file: File) {
  if (!parseReady) throw new Error("unavailable");
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  let type = Object.values(FILE_EXT).includes(file.type) ? file.type : FILE_EXT[ext];
  if (!type) throw new Error(t("Send a PDF, image, Word or text file.", "Senden Sie eine PDF-, Bild-, Word- oder Textdatei."));
  let blob: Blob = file, name = file.name;
  if (type.startsWith("image/") && type !== "image/gif" && file.size <= 15 * 1024 * 1024) {
    blob = await shrinkImage(file).catch(() => file);
    if (blob.type && blob.type !== type) { type = blob.type; name = name.replace(/\.[^.]+$/, "") + (type === "image/webp" ? ".webp" : ".jpg"); }
  }
  if (blob.size > MAX_FILE_MB * 1024 * 1024) throw new Error(t(`Files can be up to ${MAX_FILE_MB} MB.`, `Dateien dürfen bis zu ${MAX_FILE_MB} MB groß sein.`));
  try {
    return await Parse.Cloud.run("chatFile", { conversationId, name, type, base64: await toBase64(blob) });
  } catch (e) {
    const msg = (e as Error).message || "";
    throw new Error(/invalid function/i.test(msg) ? t("File sharing isn't switched on yet.", "Dateiversand ist noch nicht eingerichtet.") : msg);
  }
}

export async function sendVisitorFile(file: File) {
  if (!state.session || !canVisitorWrite()) throw new Error(t("Please wait for an answer before sending more.", "Bitte warten Sie auf eine Antwort, bevor Sie mehr senden."));
  await uploadChatFile(state.session.id, file);
}

/* ─── chat settings: usual reply time and the admin's quick replies ─── */
export type ChatSettings = { replyTime: string; quickReplies: string[] };
export const DEFAULT_QUICK = ["Thanks for reaching out! How can I help?", "Could you share a few more details?", "When would be a good time for a call?"];
let settings: Promise<ChatSettings> | null = null;
export function loadChatSettings(fresh = false): Promise<ChatSettings> {
  if (!parseReady) return Promise.resolve({ replyTime: "", quickReplies: DEFAULT_QUICK });
  if (!settings || fresh) {
    settings = new Parse.Query("ChatSettings").first().then(
      (o) => ({
        replyTime: String(o?.get("replyTime") || ""),
        quickReplies: Array.isArray(o?.get("quickReplies")) ? (o!.get("quickReplies") as unknown[]).map(String).filter(Boolean) : DEFAULT_QUICK,
      }),
      () => ({ replyTime: "", quickReplies: DEFAULT_QUICK }),
    );
  }
  return settings;
}
export async function saveChatSettings(next: ChatSettings) {
  const clean = { replyTime: next.replyTime.trim().slice(0, 80), quickReplies: next.quickReplies.map((q) => q.trim().slice(0, 300)).filter(Boolean).slice(0, 12) };
  const row = (await new Parse.Query("ChatSettings").first()) || new Parse.Object("ChatSettings");
  if (!row.id) row.setACL(adminPublicReadAcl());
  row.set(clean);
  await row.save();
  settings = Promise.resolve(clean);
  return clean;
}
