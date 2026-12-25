/* ─── STUDIO INBOX ────────────────────────────────────────────────────
   Admin inbox powered by Back4App (Parse Server): accept/decline contact
   requests and chat live with visitors in real time.                    */
import { useEffect, useMemo, useRef, useState } from "react";
import { Parse, parseReady, subscribeParseQuery } from "../portfolio/parseClient";
import { loadChatSettings, saveChatSettings, toMessage, uploadChatFile, DEFAULT_QUICK, type ChatSettings, type ChatStatus, type InboxItem, type Message } from "../portfolio/chat";
import { Thread, Composer } from "../components/chat-thread";

const BG = "'Bricolage Grotesque', sans-serif", MN = "'DM Mono', monospace";
const btn = "border border-white/25 px-4 py-2.5 transition-colors hover:bg-white hover:text-black disabled:opacity-40";
const mono: React.CSSProperties = { fontFamily: MN, fontSize: "12px", letterSpacing: "0.08em" };
const TONE: Record<ChatStatus, string> = { pending: "#ffe39e", accepted: "#9effc4", declined: "#ff9e9e", closed: "rgba(255,255,255,0.65)" };
const LABEL: Record<ChatStatus, string> = { pending: "New request", accepted: "Active", declined: "Declined", closed: "Ended" };
const isOpen = (c: InboxItem) => c.status === "pending" || c.status === "accepted";
const canNotify = typeof window !== "undefined" && "Notification" in window;

export function useInbox(enabled: boolean) {
  const [convs, setConvs] = useState<Parse.Object[]>([]);
  const [msgs, setMsgs] = useState<Parse.Object[]>([]);
  const [connected, setConnected] = useState(false);
  const prevUnreadRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!parseReady || !enabled) {
      setConvs([]);
      setMsgs([]);
      setConnected(false);
      return;
    }

    const stopConvs = subscribeParseQuery(
      () => new Parse.Query("Conversation").descending("updatedAt").limit(200),
      { pollMs: 5000, onStatus: setConnected, onData: setConvs },
    );
    const stopMsgs = subscribeParseQuery(
      () => new Parse.Query("Message").ascending("seq").limit(1000),
      { pollMs: 5000, onData: setMsgs },
    );

    return () => {
      stopConvs();
      stopMsgs();
    };
  }, [enabled]);

  const byConv = useMemo(() => {
    const grouped: Record<string, Message[]> = {};
    for (const m of msgs) {
      const cid = String(m.get("conversationId") || "");
      (grouped[cid] ||= []).push(toMessage(m));
    }
    for (const list of Object.values(grouped)) list.sort((a, b) => a.seq - b.seq);
    return grouped;
  }, [msgs]);

  const items = useMemo<InboxItem[]>(() => {
    return convs
      .map((c) => {
        const cid = c.id!;
        const list = byConv[cid] || [];
        const readByAdmin = Number(c.get("readByAdmin") || 0);
        const unread = list.filter((m) => m.from === "visitor" && m.seq > readByAdmin).length;
        if (unread > (prevUnreadRef.current[cid] || 0) && document.hidden && canNotify && Notification.permission === "granted") {
          new Notification(c.get("status") === "pending" ? "New contact request" : "New message", { body: String(c.get("name") || ""), tag: cid });
        }
        prevUnreadRef.current[cid] = unread;
        return {
          id: cid,
          visitorId: String(c.get("visitorId") || ""),
          name: String(c.get("name") || ""),
          email: String(c.get("email") || ""),
          type: String(c.get("type") || ""),
          status: (c.get("status") || "pending") as ChatStatus,
          createdAt: String(c.get("createdAtIso") || c.createdAt?.toISOString() || ""),
          updatedAt: String(c.get("updatedAtIso") || c.updatedAt?.toISOString() || ""),
          online: Date.now() - Math.max(Number(c.get("visitorSeenAt") || 0), Number(c.get("visitorTypingAt") || 0)) < 45_000,
          emailReplies: c.get("emailReplies") === true,
          preview: String(c.get("preview") || list.at(-1)?.text?.slice(0, 120) || ""),
          unread,
          readByVisitor: Number(c.get("readByVisitor") || 0),
          readByAdmin,
          lastSeq: Number(c.get("lastSeq") || list.length),
          visitorTypingAt: Number(c.get("visitorTypingAt") || 0),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [convs, byConv]);

  // Broadcast admin presence to open conversations every 20s
  useEffect(() => {
    if (!parseReady || !enabled) return;
    const ping = () => {
      if (document.hidden) return; // "online" means looking at the Studio, so phone alerts still arrive when it's in the background
      const openRows = convs.filter((c) => {
        const s = c.get("status");
        return s === "pending" || s === "accepted";
      });
      if (!openRows.length) return;
      const now = Date.now();
      for (const row of openRows) row.set("adminOnlineAt", now);
      Parse.Object.saveAll(openRows).catch(() => {});
    };
    ping();
    const timer = window.setInterval(ping, 20_000);
    document.addEventListener("visibilitychange", ping);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", ping); };
  }, [enabled, convs.length]);

  return { items, convs, byConv, connected, attention: items.filter((c) => c.unread > 0).length };
}

export function Inbox({ inbox, onError }: { inbox: ReturnType<typeof useInbox>; onError: (text: string) => void }) {
  const { items, convs, byConv, connected } = inbox;
  const [sel, setSel] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [past, setPast] = useState(false);
  const [perm, setPerm] = useState<string>(canNotify ? Notification.permission : "denied");
  const [nowTick, setNowTick] = useState(Date.now());
  const [settings, setSettings] = useState<ChatSettings>({ replyTime: "", quickReplies: DEFAULT_QUICK });
  const [editing, setEditing] = useState(false);
  useEffect(() => { loadChatSettings(true).then(setSettings); }, []);
  const item = items.find((c) => c.id === sel);
  const convObj = convs.find((c) => c.id === sel);
  const messages = useMemo(() => (sel ? byConv[sel] || [] : []), [byConv, sel]);
  const fail = useRef(onError);
  fail.current = onError;

  useEffect(() => {
    const t = window.setInterval(() => setNowTick(Date.now()), 2000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => { setConfirm(false); }, [sel]);

  const unread = item?.unread ?? 0;
  useEffect(() => {
    if (!sel || !unread || !convObj) return;
    const last = messages.at(-1)?.seq || item?.lastSeq || 0;
    const read = () => {
      if (!document.hidden) {
        convObj.set("readByAdmin", last);
        convObj.save().catch(() => {});
      }
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [sel, unread, convObj, item, messages]);

  const act = async (action: "accept" | "decline" | "close") => {
    if (!convObj) return;
    setBusy(true);
    const statusMap = { accept: "accepted", decline: "declined", close: "closed" } as const;
    try {
      convObj.set({
        status: statusMap[action],
        updatedAtIso: new Date().toISOString(),
        adminOnlineAt: Date.now(),
      });
      await convObj.save();
      setPast(action !== "accept");
    } catch (e) {
      fail.current((e as Error).message);
    }
    setBusy(false);
  };

  const send = async (rawText: string) => {
    if (!item || !convObj) throw new Error("not connected");
    const text = rawText.replace(/\r\n/g, "\n").trim();
    if (!text) return;
    const seq = Math.max(item.lastSeq || 0, messages.at(-1)?.seq || 0) + 1;
    const now = new Date().toISOString();

    const msg = new Parse.Object("Message");
    const acl = convObj.getACL();
    if (acl) msg.setACL(acl);
    msg.set({
      conversationId: item.id,
      visitorId: item.visitorId,
      seq,
      from: "admin",
      text,
      at: now,
    });
    await msg.save();

    convObj.set({
      lastSeq: seq,
      readByAdmin: seq,
      preview: text.slice(0, 120),
      updatedAtIso: now,
      adminTypingAt: 0,
      adminOnlineAt: Date.now(),
    });
    await convObj.save();
  };

  const sendTyping = () => {
    if (!convObj || item?.status !== "accepted") return;
    convObj.set("adminTypingAt", Date.now());
    convObj.save().catch(() => {});
  };

  const remove = async () => {
    if (!convObj) return;
    try {
      const mObjs = await new Parse.Query("Message").equalTo("conversationId", convObj.id!).find();
      if (mObjs.length) await Parse.Object.destroyAll(mObjs);
      await convObj.destroy();
      setSel("");
    } catch (e) {
      fail.current((e as Error).message);
    }
  };

  const shown = items.filter((c) => isOpen(c) !== past);
  const isVisitorTyping = (c: InboxItem) => nowTick - (c.visitorTypingAt || 0) < 4000;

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
          <button className={btn} aria-expanded={editing} onClick={() => setEditing((e) => !e)}>{editing ? "CLOSE SETTINGS" : "CHAT SETTINGS"}</button>
          {perm === "default" && <button className={btn} onClick={() => Notification.requestPermission().then(setPerm)}>TURN ON ALERTS</button>}
        </div>
      </div>
      {editing && <SettingsPanel value={settings} onSaved={(s) => { setSettings(s); setEditing(false); }} onError={(e) => fail.current(e)} />}
      <div className="grid h-[min(680px,calc(100dvh-120px))] min-h-[420px] grid-rows-[minmax(0,1fr)] border border-white/15 md:grid-cols-[300px_minmax(0,1fr)]">
        <div className={`min-h-0 overflow-y-auto border-white/15 md:border-r ${item ? "hidden md:block" : ""}`}>
          {!shown.length && <p className="p-6" style={{ fontSize: "16px", lineHeight: 1.6, color: "rgba(255,255,255,0.7)" }}>{past ? "Declined and ended conversations appear here." : "No open requests. New ones appear here the moment a visitor sends them."}</p>}
          {shown.map((c) => (
            <button key={c.id} onClick={() => setSel(c.id)} className={`block w-full border-b border-white/10 p-4 text-left transition-colors ${sel === c.id ? "bg-white/[0.09]" : "hover:bg-white/[0.04]"}`}>
              <span className="flex items-center gap-2">
                <span className={`h-2 w-2 shrink-0 rounded-full ${c.online ? "bg-emerald-300" : "bg-white/20"}`} title={c.online ? "On the site now" : "Away"} />
                <span className="min-w-0 flex-1 truncate" style={{ fontFamily: BG, fontWeight: 700, fontSize: "1.1rem" }}>{c.name}</span>
                {c.unread > 0 && <span className="rounded-full bg-emerald-300 px-2 py-0.5 text-black" style={{ fontFamily: MN, fontSize: "12px" }}>{c.unread}</span>}
              </span>
              <span className="mt-1 block truncate" style={{ fontSize: "14.5px", color: "rgba(255,255,255,0.72)" }}>{isVisitorTyping(c) ? "typing…" : c.preview}</span>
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
                  <div className="truncate" style={{ fontFamily: BG, fontWeight: 800, fontSize: "1.3rem" }}>{item.name}</div>
                  <div className="truncate" style={{ fontSize: "14.5px", color: "rgba(255,255,255,0.72)" }}><a className="underline" href={`mailto:${item.email}`}>{item.email}</a>{item.type && ` · ${item.type}`}</div>
                  <div className="mt-0.5" style={{ fontFamily: MN, fontSize: "11.5px", color: "rgba(255,255,255,0.6)" }}>{item.online ? <span style={{ color: "#9effc4" }}>ON THE SITE NOW</span> : "AWAY"}{item.emailReplies ? " · EMAIL ALERTS ON" : " · NO EMAIL ALERTS"}</div>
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
              <Thread messages={messages} me="admin" readUpTo={item.readByVisitor} typing={isVisitorTyping(item)} />
              {item.status === "pending" && (
                <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-white/12 p-4">
                  <span className="min-w-[180px] flex-1" style={{ fontSize: "15px", color: "rgba(255,255,255,0.78)" }}>Accept to start chatting. The visitor sees your decision either way.</span>
                  <button disabled={busy} onClick={() => act("decline")} className={btn} style={mono}>DECLINE</button>
                  <button disabled={busy} onClick={() => act("accept")} className="bg-emerald-300 px-6 py-2.5 text-black disabled:opacity-40" style={mono}>ACCEPT</button>
                </div>
              )}
              {item.status === "accepted" && (
                <>
                  {messages.length > 0 && !messages.some((m) => m.from === "admin") && (
                    <div className="flex shrink-0 flex-wrap gap-2 px-4 pb-3">
                      {settings.quickReplies.map((q) => <button key={q} onClick={() => send(q).catch((e) => fail.current((e as Error).message))} className="border border-white/20 px-3 py-2 text-left hover:border-white/60" style={{ fontSize: "14px" }}>{q}</button>)}
                    </div>
                  )}
                  <Composer key={item.id} onSend={send} onTyping={sendTyping} onAttach={(f) => uploadChatFile(item.id, f)} placeholder={`Message ${item.name}`} />
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* usual reply time (shown to visitors) and the quick replies offered above the composer */
function SettingsPanel({ value, onSaved, onError }: { value: ChatSettings; onSaved: (s: ChatSettings) => void; onError: (text: string) => void }) {
  const [replyTime, setReplyTime] = useState(value.replyTime);
  const [quick, setQuick] = useState(value.quickReplies.join("\n"));
  const [busy, setBusy] = useState(false);
  const field = "mt-1.5 block w-full border border-white/20 bg-black px-3.5 py-2.5 text-white outline-none focus:border-white/60";
  const save = async () => {
    setBusy(true);
    try { onSaved(await saveChatSettings({ replyTime, quickReplies: quick.split("\n") })); } catch (e) { onError((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="mb-4 grid gap-4 border border-white/15 p-4 md:grid-cols-2 md:p-5">
      <label className="block" style={{ fontSize: "15px", color: "rgba(255,255,255,0.8)" }}>
        Usual reply time <span style={{ color: "rgba(255,255,255,0.55)" }}>· visitors see "Usually replies …"</span>
        <input value={replyTime} maxLength={80} placeholder="within a few hours" onChange={(e) => setReplyTime(e.target.value)} className={field} style={{ fontSize: "16px" }} />
      </label>
      <label className="block" style={{ fontSize: "15px", color: "rgba(255,255,255,0.8)" }}>
        Quick replies <span style={{ color: "rgba(255,255,255,0.55)" }}>· one per line, shown before your first reply</span>
        <textarea value={quick} rows={4} onChange={(e) => setQuick(e.target.value)} className={`${field} resize-y`} style={{ fontSize: "15px", lineHeight: 1.5 }} />
      </label>
      <div className="flex gap-2 md:col-span-2">
        <button disabled={busy} onClick={save} className="bg-white px-5 py-2.5 text-black disabled:opacity-40" style={mono}>{busy ? "SAVING…" : "SAVE"}</button>
        <button disabled={busy} onClick={() => { setReplyTime(value.replyTime); setQuick(value.quickReplies.join("\n")); }} className={btn} style={mono}>RESET</button>
      </div>
    </div>
  );
}
