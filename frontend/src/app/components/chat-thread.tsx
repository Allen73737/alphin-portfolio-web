/* Message list and composer, used on both sides of the chat. */
import { useEffect, useRef, useState } from "react";
import { MAX_TEXT, type Message } from "../portfolio/chat";
import { t, getLang } from "../i18n";

const MN = "'DM Mono', monospace", BODY = "'Inter', system-ui, sans-serif";
const time = (iso: string) => new Date(iso).toLocaleTimeString(getLang(), { hour: "2-digit", minute: "2-digit" });
const day = (iso: string) => new Date(iso).toLocaleDateString(getLang(), { day: "numeric", month: "short", year: "numeric" });
const meta: React.CSSProperties = { fontFamily: MN, fontSize: "11.5px", color: "rgba(255,255,255,0.6)" };

export function Thread({ messages, me, readUpTo, typing, children }: { messages: Message[]; me: Message["from"]; readUpTo: number; typing: boolean; children?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = ref.current; if (el) el.scrollTop = el.scrollHeight; }, [messages.length, typing]);
  const own = messages.filter((m) => m.from === me);
  const lastOwn = own[own.length - 1]?.seq;
  return (
    <div ref={ref} data-lenis-prevent="" role="log" aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-5 md:px-5">
      {messages.map((m, i) => {
        const mine = m.from === me;
        return (
          <div key={m.seq}>
            {(i === 0 || day(messages[i - 1].at) !== day(m.at)) && <div className="py-2 text-center" style={meta}>{day(m.at)}</div>}
            <div className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
              <div className="max-w-[85%] whitespace-pre-wrap px-4 py-2.5 [overflow-wrap:anywhere]"
                style={{ fontFamily: BODY, fontSize: "16px", lineHeight: 1.55, background: mine ? "#f2f0ea" : "#1d1d1d", color: mine ? "#0a0a0a" : "#fff", borderRadius: mine ? "14px 14px 3px 14px" : "14px 14px 14px 3px" }}>{m.text}</div>
              <span className="mt-1" style={meta}>{time(m.at)}{m.seq === lastOwn ? ` · ${m.seq <= readUpTo ? t("read", "gelesen") : t("sent", "gesendet")}` : ""}</span>
            </div>
          </div>
        );
      })}
      {typing && (
        <div aria-label={t("typing", "schreibt")} className="inline-flex gap-1.5 px-4 py-3.5" style={{ background: "#1d1d1d", borderRadius: "14px 14px 14px 3px" }}>
          {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-pulse rounded-full bg-white/80" style={{ animationDelay: `${i * 0.18}s` }} />)}
        </div>
      )}
      {children}
    </div>
  );
}

export function Composer({ onSend, onTyping, placeholder }: { onSend: (text: string) => Promise<unknown>; onTyping: () => void; placeholder: string }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pinged = useRef(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const submit = async () => {
    if (!text.trim() || busy) return;
    const sending = text;
    setBusy(true);
    setError("");
    try {
      await onSend(sending);
      setText((now) => (now === sending ? "" : now)); // keep anything typed meanwhile
    } catch (e) {
      setError((e as Error).message); // the text stays in the box, so nothing is lost
    }
    setBusy(false);
    field.current?.focus();
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="shrink-0 border-t border-white/12 p-3">
      {error && <div role="alert" className="px-1 pb-2" style={{ fontFamily: BODY, fontSize: "14px", color: "#ffb4b4" }}>{error}</div>}
      <div className="flex items-end gap-2">
        <textarea ref={field} value={text} rows={Math.min(5, text.split("\n").length)} maxLength={MAX_TEXT} placeholder={placeholder} aria-label={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            if (Date.now() - pinged.current > 2000) { pinged.current = Date.now(); onTyping(); }
          }}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
          className="min-h-[46px] min-w-0 flex-1 resize-none border border-white/20 bg-black px-3.5 py-2.5 text-white outline-none focus:border-white/60" style={{ fontFamily: BODY, fontSize: "16px", lineHeight: 1.5 }} />
        <button type="submit" disabled={!text.trim() || busy} className="h-[46px] shrink-0 bg-white px-5 text-black transition-opacity disabled:opacity-35" style={{ fontFamily: MN, fontSize: "12.5px", letterSpacing: "0.1em" }}>{t("SEND", "SENDEN")}</button>
      </div>
    </form>
  );
}
