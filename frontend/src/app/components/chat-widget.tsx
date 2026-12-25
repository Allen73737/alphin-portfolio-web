/* ─── VISITOR CHAT ────────────────────────────────────────────────────
   Floating button and panel: send a request, wait for it to be accepted,
   then chat live. Loaded only when the backend is reachable.            */
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Bell, BellOff, MessageSquare, X } from "lucide-react";
import { t, useLang } from "../i18n";
import { PROFILE } from "../lib";
import { track } from "../services";
import { canVisitorWrite, connectVisitor, deleteChat, forget, loadChatSettings, markVisitorRead, resumeFailed, sendVisitor, sendVisitorFile, setChatOpen, startChat, useVisitorChat, visitorTyping, MAX_TEXT } from "../portfolio/chat";
import { Thread, Composer } from "./chat-thread";

const BG = "'Bricolage Grotesque', sans-serif", MN = "'DM Mono', monospace", BODY = "'Inter', system-ui, sans-serif";
const small: React.CSSProperties = { fontFamily: MN, fontSize: "12px", letterSpacing: "0.08em" };

const TYPES = [["Internship", "Praktikum"], ["Job", "Job"], ["Project", "Projekt"], ["Just saying hi", "Einfach Hallo"]] as const;

/* a soft two-note chime made in the browser (no sound file to load) */
let audio: AudioContext | null = null;
function chime() {
  try {
    audio ||= new AudioContext();
    audio.resume().catch(() => {});
    const now = audio.currentTime;
    [660, 880].forEach((f, i) => {
      const o = audio!.createOscillator(), g = audio!.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, now + i * 0.12);
      g.gain.linearRampToValueAtTime(0.07, now + i * 0.12 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.35);
      o.connect(g).connect(audio!.destination);
      o.start(now + i * 0.12);
      o.stop(now + i * 0.12 + 0.4);
    });
  } catch { /* audio unavailable */ }
}
const MUTE_KEY = "portfolio-chat-muted";
const TITLE_BADGE = /^\(\d+\) /;

function useReplyTime() {
  const [replyTime, setReplyTime] = useState("");
  useEffect(() => { let live = true; loadChatSettings().then((s) => live && setReplyTime(s.replyTime)); return () => { live = false; }; }, []);
  return replyTime ? t(`Usually replies ${replyTime}`, `Antwortet meist: ${replyTime}`) : t("Usually replies within a few hours", "Antwortet meist innerhalb weniger Stunden");
}

function RequestForm({ first }: { first: string }) {
  const [form, setForm] = useState({ name: "", email: "", type: "", message: "", website: "", emailReplies: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await startChat(form); // on success this form is replaced by the conversation
      track("Contact Submit", { type: "chat" });
    } catch (err) {
      const known = (err as { answered?: boolean }).answered;
      setError(known ? (err as Error).message : t("Could not reach the server. Please try again or use email.", "Server nicht erreichbar. Bitte erneut versuchen oder per E-Mail schreiben."));
      setBusy(false);
    }
  };
  const field = "mt-1.5 block w-full border border-white/20 bg-black px-3.5 py-3 text-white outline-none focus:border-white/60";
  const text: React.CSSProperties = { fontFamily: BODY, fontSize: "16px" };
  const label: React.CSSProperties = { fontFamily: BODY, fontSize: "14px", color: "rgba(255,255,255,0.75)" };
  return (
    <form onSubmit={submit} data-lenis-prevent="" className="relative min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain p-5">
      <p style={{ fontFamily: BODY, fontSize: "16px", lineHeight: 1.6, color: "rgba(255,255,255,0.8)" }}>{t(`Send ${first} a request. Once it is accepted, you can chat right here.`, `Senden Sie ${first} eine Anfrage. Sobald sie angenommen ist, können Sie hier direkt chatten.`)}</p>
      <label className="block" style={label}>{t("Name", "Name")}<input required maxLength={80} autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} style={text} /></label>
      <label className="block" style={label}>{t("Email", "E-Mail")}<input required type="email" maxLength={120} autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={field} style={text} /></label>
      <fieldset>
        <legend style={label}>{t("Topic (optional)", "Thema (optional)")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {TYPES.map(([en, de]) => {
            const on = form.type === en;
            return (
              <button key={en} type="button" aria-pressed={on} onClick={() => setForm({ ...form, type: on ? "" : en })}
                className={`px-3.5 py-2 transition-[background-color,color,border-color,transform] duration-200 active:scale-95 ${on ? "border border-white bg-white text-black" : "border border-white/25 text-white hover:border-white/60"}`}
                style={{ fontFamily: BODY, fontSize: "14px" }}>{t(en, de)}</button>
            );
          })}
        </div>
      </fieldset>
      <label className="block" style={label}>{t("What is it about?", "Worum geht es?")}<textarea required rows={4} maxLength={MAX_TEXT} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className={`${field} resize-none`} style={{ ...text, lineHeight: 1.6 }} /></label>
      {/* honeypot: hidden from people and screen readers, filled in by bots */}
      <input tabIndex={-1} aria-hidden="true" autoComplete="off" name="website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0" />
      <label className="flex cursor-pointer items-start gap-3" style={{ ...label, lineHeight: 1.5 }}>
        <input type="checkbox" checked={form.emailReplies} onChange={(e) => setForm({ ...form, emailReplies: e.target.checked })} className="mt-1 h-4 w-4 shrink-0 accent-white" />
        {t(`Email me when ${first} replies and I'm not on the site`, `Mir eine E-Mail senden, wenn ${first} antwortet und ich nicht auf der Seite bin`)}
      </label>
      {error && <div role="alert" style={{ fontFamily: BODY, fontSize: "15px", color: "#ffb4b4" }}>{error}</div>}
      <button disabled={busy} className="w-full bg-white py-3.5 text-black disabled:opacity-50" style={{ ...small, fontSize: "13px" }}>{busy ? t("SENDING…", "SENDE …") : t("SEND REQUEST", "ANFRAGE SENDEN")}</button>
      <p style={{ fontFamily: BODY, fontSize: "13px", lineHeight: 1.55, color: "rgba(255,255,255,0.6)" }}>{t("Your name, email and messages are stored on this site's server so we can talk. You can delete the conversation at any time.", "Name, E-Mail und Nachrichten werden für das Gespräch auf dem Server dieser Website gespeichert. Sie können die Unterhaltung jederzeit löschen.")}</p>
    </form>
  );
}

export default function ChatWidget() {
  useLang();
  const { session, chat, open, connected, typing } = useVisitorChat();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const first = PROFILE.name.split(/\s+/)[0];
  const unread = chat?.unread ?? 0;
  const replyTime = useReplyTime();
  const [muted, setMuted] = useState(() => { try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; } });
  const heard = useRef<number | null>(null);

  // new reply: soft chime (unless muted) when the chat is closed or the tab is in the background;
  // replies that were already waiting when the page loaded stay silent
  useEffect(() => {
    if (!chat) { heard.current = null; return; }
    if (heard.current !== null && unread > heard.current && (!open || document.hidden) && !muted) chime();
    heard.current = unread;
  }, [chat, unread, open, muted]);
  // "(2) Title" in the browser tab while replies are unread
  useEffect(() => {
    const apply = () => {
      const base = document.title.replace(TITLE_BADGE, "");
      const next = unread > 0 && (!open || document.hidden) ? `(${unread}) ${base}` : base;
      if (document.title !== next) document.title = next;
    };
    apply();
    const titleEl = document.querySelector("title");
    const watch = titleEl ? new MutationObserver(apply) : null; // pages rename the tab: keep the badge
    if (titleEl) watch!.observe(titleEl, { childList: true });
    document.addEventListener("visibilitychange", apply);
    return () => { watch?.disconnect(); document.removeEventListener("visibilitychange", apply); document.title = document.title.replace(TITLE_BADGE, ""); };
  }, [unread, open]);
  const toggleMute = () => setMuted((m) => { try { localStorage.setItem(MUTE_KEY, m ? "0" : "1"); } catch { /* storage blocked */ } return !m; });

  useEffect(() => { connectVisitor(); }, [session]);
  // messages count as read only while the panel is open in a visible tab
  useEffect(() => {
    if (!open || !unread) return;
    const read = () => { if (!document.hidden) markVisitorRead(); };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [open, unread]);
  useEffect(() => {
    if (!open) return setConfirm(false);
    panel.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setChatOpen(false); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);

  const note = chat && {
    pending: canVisitorWrite(chat)
      ? t(`Request sent. ${replyTime}. You can add details or a file below while you wait, and close this page: the conversation stays saved.`, `Anfrage gesendet. ${replyTime}. Sie können unten Details oder eine Datei ergänzen und die Seite schließen: Die Unterhaltung bleibt gespeichert.`)
      : t(`Request sent. ${replyTime}. You can send more once ${first} answers.`, `Anfrage gesendet. ${replyTime}. Sie können mehr senden, sobald ${first} antwortet.`),
    accepted: "",
    declined: t(`${first} can't take this request right now. You are welcome to write an email instead.`, `${first} kann diese Anfrage derzeit nicht annehmen. Schreiben Sie gern eine E-Mail.`),
    closed: t("This conversation has ended.", "Diese Unterhaltung ist beendet."),
  }[chat.status];
  const status = !session ? t("Live chat", "Live-Chat") : !connected ? t("Connecting…", "Verbinde …") : chat?.adminOnline ? t("Online now", "Jetzt online") : `${t("Offline", "Offline")} · ${replyTime.replace(/^Usually replies /, "").replace(/^Antwortet meist:? /, "")}`;

  return (
    <AnimatePresence>
      {!open && (
        <motion.button key="launch" initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }} transition={{ type: "spring", stiffness: 300, damping: 24 }}
          onClick={() => setChatOpen(true)} data-cur="CHAT" aria-label={unread ? t(`Open chat, ${unread} new messages`, `Chat öffnen, ${unread} neue Nachrichten`) : t("Open chat", "Chat öffnen")}
          className="fixed bottom-[calc(8.75rem+env(safe-area-inset-bottom))] right-4 z-[62] flex h-13 w-13 items-center justify-center rounded-full border border-black/20 bg-white text-black shadow-[0_6px_24px_rgba(0,0,0,0.4)] md:bottom-[9.5rem] md:right-7 md:h-14 md:w-14">
          <MessageSquare size={22} />
          {unread > 0 && <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-emerald-300 px-1.5" style={{ fontFamily: MN, fontSize: "12px" }}>{unread}</span>}
        </motion.button>
      )}
      {open && (
        <motion.div key="panel" ref={panel} tabIndex={-1} role="dialog" aria-label={t(`Chat with ${first}`, `Chat mit ${first}`)}
          initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-x-0 bottom-0 z-[9985] flex h-[100dvh] flex-col overflow-hidden bg-[#0c0c0c] pb-[env(safe-area-inset-bottom)] text-white sm:inset-x-auto sm:bottom-7 sm:right-7 sm:h-[min(640px,calc(100dvh-56px))] sm:w-[400px] sm:border sm:border-white/20 sm:pb-0 sm:shadow-[0_24px_80px_rgba(0,0,0,0.6)]" style={{ outline: "none" }}>
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/12 px-5 py-4">
            <div className="min-w-0">
              <div className="truncate" style={{ fontFamily: BG, fontWeight: 800, fontSize: "1.25rem", letterSpacing: "-0.02em" }}>{first}</div>
              <div className="flex items-center gap-2" style={{ ...small, color: "rgba(255,255,255,0.7)" }}><span className={`h-2 w-2 shrink-0 rounded-full ${chat?.adminOnline && connected ? "bg-emerald-300" : "bg-white/35"}`} />{status}</div>
            </div>
            <div className="flex shrink-0 gap-2">
            <button onClick={toggleMute} aria-pressed={muted} aria-label={muted ? t("Turn sound on", "Ton einschalten") : t("Mute sound", "Ton ausschalten")} title={muted ? t("Sound off", "Ton aus") : t("Sound on", "Ton an")} className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/20 transition-colors hover:bg-white hover:text-black">{muted ? <BellOff size={17} /> : <Bell size={17} />}</button>
            <button onClick={() => setChatOpen(false)} aria-label={t("Close chat", "Chat schließen")} className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/20 hover:bg-white hover:text-black"><X size={18} /></button>
            </div>
          </div>
          {resumeFailed && !session && <div className="border-b border-white/12 px-5 py-3" style={{ fontFamily: BODY, fontSize: "14px", color: "#ffe39e" }}>{t("That conversation link no longer works. It may have been deleted. You can send a new request below.", "Dieser Link funktioniert nicht mehr. Die Unterhaltung wurde eventuell gelöscht. Sie können unten eine neue Anfrage senden.")}</div>}
          {!session ? <RequestForm first={first} /> : !chat ? (
            <div className="flex flex-1 items-center justify-center" style={{ ...small, color: "rgba(255,255,255,0.65)" }}>{t("Connecting…", "Verbinde …")}</div>
          ) : (
            <>
              <Thread messages={chat.messages} me="visitor" readUpTo={chat.readByAdmin} typing={typing}>
                {note && (
                  <div className="border border-white/15 p-4" style={{ fontFamily: BODY, fontSize: "15px", lineHeight: 1.6, color: "rgba(255,255,255,0.8)" }}>
                    {note}
                    {(chat.status === "declined" || chat.status === "closed") && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button onClick={forget} className="bg-white px-4 py-2.5 text-black" style={small}>{t("NEW REQUEST", "NEUE ANFRAGE")}</button>
                        <a href={`mailto:${PROFILE.email}`} className="border border-white/25 px-4 py-2.5" style={small}>{t("EMAIL", "E-MAIL")}</a>
                      </div>
                    )}
                  </div>
                )}
              </Thread>
              {canVisitorWrite(chat) && <Composer onSend={sendVisitor} onTyping={visitorTyping} onAttach={sendVisitorFile} placeholder={chat.status === "pending" ? t("Add details while you wait", "Details ergänzen") : t("Write a message", "Nachricht schreiben")} />}
              <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-2 pt-1" style={{ fontFamily: BODY, fontSize: "13px", color: "rgba(255,255,255,0.65)" }}>
                {error ? <span role="alert" style={{ color: "#ffb4b4" }}>{error}</span> : <span>{confirm && t("Delete for both sides?", "Für beide Seiten löschen?")}</span>}
                {confirm ? (
                  <span className="flex gap-4">
                    <button className="py-2 underline" onClick={() => deleteChat().then(() => setConfirm(false), (e) => setError((e as Error).message))}>{t("Delete", "Löschen")}</button>
                    <button className="py-2" onClick={() => setConfirm(false)}>{t("Keep", "Behalten")}</button>
                  </span>
                ) : <button className="py-2 underline" onClick={() => { setError(""); setConfirm(true); }}>{t("Delete conversation", "Unterhaltung löschen")}</button>}
              </div>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
