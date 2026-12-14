/* Client for contact requests and live chat, shared by the visitor's chat
   panel and the Studio inbox. Live updates use a fetch stream instead of
   EventSource so the access key goes in a header, never in the URL.       */
import { useSyncExternalStore } from "react";
import { api, apiBase } from "./store";
import { t } from "../i18n";

export type ChatStatus = "pending" | "accepted" | "declined" | "closed";
export type Message = { seq: number; from: "visitor" | "admin"; text: string; at: string };
export type VisitorMeta = { id: string; name: string; status: ChatStatus; adminOnline: boolean; readByAdmin: number; unread: number };
export type VisitorChat = VisitorMeta & { messages: Message[] };
export type InboxItem = { id: string; name: string; email: string; type: string; status: ChatStatus; createdAt: string; updatedAt: string; online: boolean; preview: string; unread: number; readByVisitor: number };
export type ChatRequest = { name: string; email: string; type: string; message: string; website?: string };
export const MAX_TEXT = 2000;

export const jsonBody = (body: unknown) => ({ body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
export const addMessage = (list: Message[], m?: Message) => (!m || list.some((x) => x.seq === m.seq) ? list : [...list, m].sort((a, b) => a.seq - b.seq));

/* live stream with automatic reconnect; `gone` fires on 401/404, where retrying is pointless */
export function openStream(path: string, key: string, on: { event: (ev: any) => void; status?: (up: boolean) => void; gone?: () => void }) {
  const ctl = new AbortController();
  (async () => {
    let wait = 1000;
    while (!ctl.signal.aborted) {
      try {
        const res = await fetch(`${apiBase}/api${path}`, { signal: ctl.signal, headers: key ? { Authorization: `Bearer ${key}` } : {} });
        if (res.status === 401 || res.status === 404) return on.gone?.();
        if (!res.ok || !res.body) throw new Error("unavailable");
        on.status?.(true);
        wait = 1000;
        const reader = res.body.getReader(), dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          for (let i; (i = buf.indexOf("\n\n")) >= 0; buf = buf.slice(i + 2)) if (buf.startsWith("data: ")) on.event(JSON.parse(buf.slice(6, i)));
        }
      } catch {
        /* dropped: reconnect below */
      }
      if (ctl.signal.aborted) return;
      on.status?.(false);
      await new Promise((r) => setTimeout(r, wait));
      wait = Math.min(wait * 2, 15000);
    }
  })();
  return () => ctl.abort();
}

/* ─── the visitor's one conversation, kept in this browser ─────────── */
type Session = { id: string; key: string };
type State = { session: Session | null; chat: VisitorChat | null; open: boolean; connected: boolean; typing: boolean };
const KEY = "portfolio-chat";
function stored(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    return s?.id && s?.key ? s : null;
  } catch {
    return null;
  }
}
let state: State = { session: stored(), chat: null, open: false, connected: false, typing: false };
const subs = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useVisitorChat = () => useSyncExternalStore(subscribe, () => state, () => state);
export const setChatOpen = (open: boolean) => set({ open });

let stop: (() => void) | null = null;
let typingTimer = 0;
export function connectVisitor() {
  const s = state.session;
  if (!s || stop) return;
  stop = openStream(`/chat/${s.id}/stream`, s.key, {
    status: (connected) => set({ connected }),
    gone: forget,
    event: (ev) => {
      if (ev.type === "full") return set({ chat: ev.conversation });
      if (ev.type === "removed") return forget();
      const chat = state.chat;
      if (!chat) return;
      if (ev.type === "presence") set({ chat: { ...chat, adminOnline: ev.online } });
      if (ev.type === "update") set({ chat: { ...chat, ...ev.conversation, messages: addMessage(chat.messages, ev.message) }, ...(ev.message?.from === "admin" ? { typing: false } : {}) });
      if (ev.type === "typing") {
        set({ typing: true });
        clearTimeout(typingTimer);
        typingTimer = window.setTimeout(() => set({ typing: false }), 3500);
      }
    },
  });
}
/* forget the conversation in this browser (it was deleted, or a new one starts) */
export function forget() {
  stop?.();
  stop = null;
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
  set({ session: null, chat: null, connected: false, typing: false });
}
export async function startChat(input: ChatRequest) {
  // one conversation per browser: never replace one that is still going
  if (state.chat?.status === "accepted") return sendVisitor(input.message || input.type || "👋");
  if (state.chat?.status === "pending") throw Object.assign(new Error(t("Your earlier request is still waiting for an answer. You can see it in the chat.", "Ihre frühere Anfrage wartet noch auf Antwort. Sie finden sie im Chat.")), { answered: true });
  const res = await api<{ key: string; conversation: VisitorChat } | null>("/contact", { method: "POST", ...jsonBody(input) });
  if (!res?.key || !res.conversation?.id) throw new Error("unavailable"); // a static host answering with a page
  forget();
  const session = { id: res.conversation.id, key: res.key };
  try { localStorage.setItem(KEY, JSON.stringify(session)); } catch { /* storage blocked: lasts until the tab closes */ }
  set({ session, chat: res.conversation });
  connectVisitor();
}
function mine<T>(what: string, body?: unknown): Promise<T> {
  const s = state.session;
  if (!s) return Promise.reject(new Error("no conversation"));
  return api<T>(`/chat/${s.id}${what}`, { method: "POST", token: s.key, ...(body ? jsonBody(body) : {}) });
}
export async function sendVisitor(text: string) {
  const m = await mine<Message>("/messages", { text });
  if (state.chat) set({ chat: { ...state.chat, messages: addMessage(state.chat.messages, m) } });
}
export const markVisitorRead = () => { mine("/read").catch(() => {}); };
export const visitorTyping = () => { mine("/typing").catch(() => {}); };
export async function deleteChat() {
  const s = state.session;
  if (s) await api(`/chat/${s.id}`, { method: "DELETE", token: s.key });
  forget();
}
