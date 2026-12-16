/* ─── VISITOR CHAT ────────────────────────────────────────────────────
   Floating button and panel: send a request, wait for it to be accepted,
   then chat live. Loaded only when the backend is reachable.            */
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { MessageSquare, X } from "lucide-react";
import { t, useLang } from "../i18n";
import { PROFILE } from "../lib";
import { track } from "../services";
import { connectVisitor, deleteChat, forget, markVisitorRead, sendVisitor, setChatOpen, startChat, useVisitorChat, visitorTyping, MAX_TEXT } from "../portfolio/chat";
import { Thread, Composer } from "./chat-thread";

const BG = "'Bricolage Grotesque', sans-serif", MN = "'DM Mono', monospace", BODY = "'Inter', system-ui, sans-serif";
const small: React.CSSProperties = { fontFamily: MN, fontSize: "12px", letterSpacing: "0.08em" };

function RequestForm({ first }: { first: string }) {
  const [form, setForm] = useState({ name: "", email: "", type: "", message: "", website: "" });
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
      <label className="block" style={label}>{t("What is it about?", "Worum geht es?")}<textarea required rows={4} maxLength={MAX_TEXT} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className={`${field} resize-none`} style={{ ...text, lineHeight: 1.6 }} /></label>
      {/* honeypot: hidden from people and screen readers, filled in by bots */}
      <input tabIndex={-1} aria-hidden="true" autoComplete="off" name="website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0" />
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
    pending: t(`Request sent. ${first} has to accept it before you can chat. You can close this page: the conversation stays saved in this browser.`, `Anfrage gesendet. ${first} muss sie annehmen, bevor Sie chatten können. Sie können die Seite schließen: Die Unterhaltung bleibt in diesem Browser gespeichert.`),
    accepted: "",
    declined: t(`${first} can't take this request right now. You are welcome to write an email instead.`, `${first} kann diese Anfrage derzeit nicht annehmen. Schreiben Sie gern eine E-Mail.`),
    closed: t("This conversation has ended.", "Diese Unterhaltung ist beendet."),
  }[chat.status];
  const status = !session ? t("Live chat", "Live-Chat") : !connected ? t("Connecting…", "Verbinde …") : chat?.adminOnline ? t("Online now", "Jetzt online") : t("Offline · replies appear here", "Offline · Antworten erscheinen hier");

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
            <button onClick={() => setChatOpen(false)} aria-label={t("Close chat", "Chat schließen")} className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/20 hover:bg-white hover:text-black"><X size={18} /></button>
          </div>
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
              {chat.status === "accepted" && <Composer onSend={sendVisitor} onTyping={visitorTyping} placeholder={t("Write a message", "Nachricht schreiben")} />}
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
