/* ─── STUDIO INBOX ────────────────────────────────────────────────────
   Contact requests from the site: accept or decline them, then chat live. */
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../portfolio/store";
import { addMessage, jsonBody, openStream, type ChatStatus, type InboxItem, type Message } from "../portfolio/chat";
import { Thread, Composer } from "../components/chat-thread";

const BG = "'Bricolage Grotesque', sans-serif", MN = "'DM Mono', monospace";
const btn = "border border-white/25 px-4 py-2.5 transition-colors hover:bg-white hover:text-black disabled:opacity-40";
const mono: React.CSSProperties = { fontFamily: MN, fontSize: "12px", letterSpacing: "0.08em" };
const TONE: Record<ChatStatus, string> = { pending: "#ffe39e", accepted: "#9effc4", declined: "#ff9e9e", closed: "rgba(255,255,255,0.65)" };
const LABEL: Record<ChatStatus, string> = { pending: "New request", accepted: "Active", declined: "Declined", closed: "Ended" };
const QUICK = ["Thanks for reaching out! How can I help?", "Could you share a few more details?", "When would be a good time for a call?"];
const isOpen = (c: InboxItem) => c.status === "pending" || c.status === "accepted";
const canNotify = typeof window !== "undefined" && "Notification" in window;

/* live conversation list; lives in the Studio so it keeps counting while another tab is shown */
export function useInbox(token: string, enabled: boolean) {
  const [items, setItems] = useState<InboxItem[]>([]);
  const [connected, setConnected] = useState(false);
  const [typing, setTyping] = useState("");
  const listeners = useRef(new Set<(ev: any) => void>());
  useEffect(() => {
    if (!enabled) return;
    let timer = 0;
    const stop = openStream("/inbox/stream", token, {
      status: setConnected,
      gone: () => setConnected(false),
      event: (ev) => {
        if (ev.type === "list") setItems(ev.conversations);
        if (ev.type === "removed") setItems((l) => l.filter((c) => c.id !== ev.id));
        if (ev.type === "update") {
          const next = ev.conversation as InboxItem;
          setItems((l) => [next, ...l.filter((c) => c.id !== next.id)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
          if (ev.message?.from === "visitor") {
            setTyping("");
            // only the name: message text shouldn't show on a shared or locked screen
            if (document.hidden && canNotify && Notification.permission === "granted") new Notification(next.status === "pending" ? "New contact request" : "New message", { body: next.name, tag: next.id });
          }
        }
        if (ev.type === "typing") {
          setTyping(ev.id);
          clearTimeout(timer);
          timer = window.setTimeout(() => setTyping(""), 3500);
        }
        listeners.current.forEach((f) => f(ev));
      },
    });
    return () => { clearTimeout(timer); stop(); setConnected(false); };
  }, [token, enabled]);
  const listen = useCallback((f: (ev: any) => void) => { listeners.current.add(f); return () => { listeners.current.delete(f); }; }, []);
  return { items, connected, typing, listen, attention: items.filter((c) => c.unread > 0).length };
}

export function Inbox({ inbox, token, onError }: { inbox: ReturnType<typeof useInbox>; token: string; onError: (text: string) => void }) {
  const { items, connected, typing, listen } = inbox;
  const [sel, setSel] = useState("");
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [past, setPast] = useState(false);
  const [perm, setPerm] = useState<string>(canNotify ? Notification.permission : "denied");
  const item = items.find((c) => c.id === sel);
  const fail = useRef(onError);
  fail.current = onError;

  // load the thread when a conversation is opened, and again after a reconnect
  useEffect(() => {
    setMessages(null);
    setConfirm(false);
    if (!sel || !connected) return;
    let alive = true;
    const off = listen((ev) => { if (ev.type === "update" && ev.conversation.id === sel && ev.message) setMessages((l) => addMessage(l ?? [], ev.message)); });
    api<{ messages: Message[] }>(`/inbox/${sel}`, { token })
      .then((c) => { if (alive) setMessages((l) => c.messages.reduce<Message[]>(addMessage, l ?? [])); })
      .catch((e) => fail.current((e as Error).message));
    return () => { alive = false; off(); };
  }, [sel, connected, token, listen]);

  const unread = item?.unread ?? 0, loaded = !!messages;
  useEffect(() => {
    if (!sel || !unread || !loaded) return;
    const read = () => { if (!document.hidden) api(`/inbox/${sel}/read`, { method: "POST", token }).catch(() => {}); };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [sel, unread, loaded, token]);

  const act = async (action: "accept" | "decline" | "close") => {
    setBusy(true);
    try { await api(`/inbox/${sel}/${action}`, { method: "POST", token }); setPast(action !== "accept"); } catch (e) { onError((e as Error).message); }
    setBusy(false);
  };
  const send = async (text: string) => {
    const m = await api<Message>(`/inbox/${sel}/messages`, { method: "POST", token, ...jsonBody({ text }) });
    setMessages((l) => addMessage(l ?? [], m));
  };
  const remove = async () => {
    try { await api(`/inbox/${sel}`, { method: "DELETE", token }); setSel(""); } catch (e) { onError((e as Error).message); }
  };

  const shown = items.filter((c) => isOpen(c) !== past);
  return (
    <div className="mt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {[false, true].map((p) => (
            <button key={String(p)} onClick={() => { setPast(p); setSel(""); }} aria-pressed={past === p} className={`px-4 py-2.5 ${past === p ? "bg-white text-black" : "border border-white/25"}`} style={mono}>
              {p ? "PAST" : "OPEN"} {items.filter((c) => isOpen(c) !== p).length}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4" style={mono}>
          <span className="flex items-center gap-2" style={{ color: "rgba(255,255,255,0.7)" }}><span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-300" : "bg-white/35"}`} />{connected ? "Visitors see you online" : "Connecting…"}</span>
          {perm === "default" && <button className={btn} onClick={() => Notification.requestPermission().then(setPerm)}>TURN ON ALERTS</button>}
        </div>
      </div>
      <div className="grid h-[min(680px,calc(100dvh-120px))] min-h-[420px] grid-rows-[minmax(0,1fr)] border border-white/15 md:grid-cols-[300px_minmax(0,1fr)]">
        <div className={`min-h-0 overflow-y-auto border-white/15 md:border-r ${item ? "hidden md:block" : ""}`}>
          {!shown.length && <p className="p-6" style={{ fontSize: "16px", lineHeight: 1.6, color: "rgba(255,255,255,0.7)" }}>{past ? "Declined and ended conversations appear here." : "No open requests. New ones appear here the moment a visitor sends them."}</p>}
          {shown.map((c) => (
            <button key={c.id} onClick={() => setSel(c.id)} className={`block w-full border-b border-white/10 p-4 text-left transition-colors ${sel === c.id ? "bg-white/[0.09]" : "hover:bg-white/[0.04]"}`}>
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate" style={{ fontFamily: BG, fontWeight: 700, fontSize: "1.1rem" }}>{c.name}</span>
                {c.unread > 0 && <span className="rounded-full bg-emerald-300 px-2 py-0.5 text-black" style={{ fontFamily: MN, fontSize: "12px" }}>{c.unread}</span>}
              </span>
              <span className="mt-1 block truncate" style={{ fontSize: "14.5px", color: "rgba(255,255,255,0.72)" }}>{typing === c.id ? "typing…" : c.preview}</span>
              <span className="mt-2 flex justify-between gap-2" style={{ fontFamily: MN, fontSize: "11.5px", color: "rgba(255,255,255,0.6)" }}><span style={{ color: TONE[c.status] }}>{LABEL[c.status]}</span>{new Date(c.updatedAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</span>
            </button>
          ))}
        </div>
        <div className={`min-h-0 min-w-0 flex-col ${item ? "flex" : "hidden md:flex"}`}>
          {!item ? <div className="flex flex-1 items-center justify-center p-8 text-center" style={{ fontSize: "16px", color: "rgba(255,255,255,0.6)" }}>Choose a conversation.</div> : (
            <>
              <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-white/12 p-4">
                <button onClick={() => setSel("")} aria-label="Back to the list" className={`${btn} md:hidden`} style={mono}>←</button>
                <div className="min-w-0 flex-1">
                  <div className="truncate" style={{ fontFamily: BG, fontWeight: 800, fontSize: "1.3rem" }}>{item.name} <span style={{ fontFamily: MN, fontWeight: 400, fontSize: "12px", color: item.online ? "#9effc4" : "rgba(255,255,255,0.6)" }}>{item.online ? "online" : "offline"}</span></div>
                  <div className="truncate" style={{ fontSize: "14.5px", color: "rgba(255,255,255,0.72)" }}><a className="underline" href={`mailto:${item.email}`}>{item.email}</a>{item.type && ` · ${item.type}`}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {item.status === "accepted" && <button className={btn} disabled={busy} onClick={() => act("close")} style={mono}>END CHAT</button>}
                  {!isOpen(item) && <button className={btn} disabled={busy} onClick={() => act("accept")} style={mono}>REOPEN</button>}
                  {confirm ? (
                    <>
                      <button onClick={remove} className="bg-[#ff9e9e] px-4 py-2.5 text-black" style={mono}>DELETE FOR GOOD</button>
                      <button className={btn} onClick={() => setConfirm(false)} style={mono}>KEEP</button>
                    </>
                  ) : <button className={btn} onClick={() => setConfirm(true)} style={mono}>DELETE</button>}
                </div>
              </div>
              {messages ? <Thread messages={messages} me="admin" readUpTo={item.readByVisitor} typing={typing === item.id} /> : <div className="flex-1 p-6" style={{ ...mono, color: "rgba(255,255,255,0.6)" }}>Loading…</div>}
              {item.status === "pending" && (
                <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-white/12 p-4">
                  <span className="min-w-[180px] flex-1" style={{ fontSize: "15px", color: "rgba(255,255,255,0.78)" }}>Accept to start chatting. The visitor sees your decision either way.</span>
                  <button disabled={busy} onClick={() => act("decline")} className={btn} style={mono}>DECLINE</button>
                  <button disabled={busy} onClick={() => act("accept")} className="bg-emerald-300 px-6 py-2.5 text-black disabled:opacity-40" style={mono}>ACCEPT</button>
                </div>
              )}
              {item.status === "accepted" && (
                <>
                  {messages && !messages.some((m) => m.from === "admin") && (
                    <div className="flex shrink-0 flex-wrap gap-2 px-4 pb-3">
                      {QUICK.map((q) => <button key={q} onClick={() => send(q).catch((e) => onError((e as Error).message))} className="border border-white/20 px-3 py-2 text-left hover:border-white/60" style={{ fontSize: "14px" }}>{q}</button>)}
                    </div>
                  )}
                  <Composer key={item.id} onSend={send} onTyping={() => { api(`/inbox/${item.id}/typing`, { method: "POST", token }).catch(() => {}); }} placeholder={`Message ${item.name}`} />
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
