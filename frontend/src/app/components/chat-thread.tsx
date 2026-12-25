/* Message list and composer, used on both sides of the chat. */
import { useEffect, useRef, useState } from "react";
import { Paperclip, FileText } from "lucide-react";
import { FILE_ACCEPT, MAX_TEXT, type ChatFile, type Message } from "../portfolio/chat";
import { t, getLang } from "../i18n";

const MN = "'DM Mono', monospace", BODY = "'Inter', system-ui, sans-serif";
const time = (iso: string) => new Date(iso).toLocaleTimeString(getLang(), { hour: "2-digit", minute: "2-digit" });
const dayKey = (iso: string) => new Date(iso).toDateString();
function day(iso: string) {
  const d = new Date(iso), today = new Date();
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return t("Today", "Heute");
  if (d.toDateString() === yesterday.toDateString()) return t("Yesterday", "Gestern");
  return d.toLocaleDateString(getLang(), { day: "numeric", month: "short", ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) });
}
const size = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/* web links and email addresses become links; everything else stays plain text */
const LINK = /(https?:\/\/[^\s<>"]+[^\s<>".,:;!?)\]'])|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;
function Linked({ text }: { text: string }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    const href = m[1] ? m[1] : `mailto:${m[2]}`;
    out.push(<a key={m.index} href={href} target={m[1] ? "_blank" : undefined} rel="noopener noreferrer nofollow" className="underline underline-offset-2 hover:opacity-70">{m[0]}</a>);
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

function FileCard({ file, mine }: { file: ChatFile; mine: boolean }) {
  if (file.type.startsWith("image/")) {
    return (
      <a href={file.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden" style={{ borderRadius: 10 }} aria-label={`${t("Open image", "Bild öffnen")} ${file.name}`}>
        <img src={file.url} alt={file.name} loading="lazy" className="block max-h-[240px] w-auto max-w-full object-cover transition-transform duration-300 hover:scale-[1.02]" />
      </a>
    );
  }
  return (
    <a href={file.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 transition-opacity hover:opacity-75">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center ${mine ? "bg-black/10" : "bg-white/10"}`} style={{ borderRadius: 8 }}><FileText size={18} /></span>
      <span className="min-w-0">
        <span className="block truncate" style={{ fontWeight: 600 }}>{file.name}</span>
        <span className="block" style={{ fontFamily: MN, fontSize: "11.5px", opacity: 0.7 }}>{size(file.size)} · {t("open", "öffnen")}</span>
      </span>
    </a>
  );
}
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
            {(i === 0 || dayKey(messages[i - 1].at) !== dayKey(m.at)) && <div className="py-2 text-center" style={meta}>{day(m.at)}</div>}
            <div className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
              <div className="max-w-[85%] whitespace-pre-wrap px-4 py-2.5 [overflow-wrap:anywhere]"
                style={{ fontFamily: BODY, fontSize: "16px", lineHeight: 1.55, background: mine ? "#f2f0ea" : "#1d1d1d", color: mine ? "#0a0a0a" : "#fff", borderRadius: mine ? "14px 14px 3px 14px" : "14px 14px 14px 3px" }}>
                {m.file && <div className={m.text ? "mb-2" : ""}><FileCard file={m.file} mine={mine} /></div>}
                {m.text && <Linked text={m.text} />}
              </div>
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

export function Composer({ onSend, onTyping, onAttach, placeholder }: { onSend: (text: string) => Promise<unknown>; onTyping: () => void; onAttach?: (file: File) => Promise<unknown>; placeholder: string }) {
  const [uploading, setUploading] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const attach = async (file?: File) => {
    if (!file || !onAttach) return;
    setUploading(true);
    setError("");
    try { await onAttach(file); } catch (e) { setError((e as Error).message); }
    setUploading(false);
    if (picker.current) picker.current.value = "";
  };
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
      {uploading && <div aria-live="polite" className="flex items-center gap-2 px-1 pb-2" style={{ fontFamily: MN, fontSize: "12px", color: "rgba(255,255,255,0.7)" }}><span className="h-3 w-3 animate-spin rounded-full border border-white/30 border-t-white" />{t("UPLOADING…", "LADE HOCH …")}</div>}
      <div className="flex items-end gap-2">
        {onAttach && (
          <>
            <input ref={picker} type="file" accept={FILE_ACCEPT} className="hidden" onChange={(e) => attach(e.target.files?.[0])} />
            <button type="button" disabled={uploading} onClick={() => picker.current?.click()} aria-label={t("Attach a file", "Datei anhängen")} title={t("Attach a PDF, image or document (max 5 MB)", "PDF, Bild oder Dokument anhängen (max. 5 MB)")}
              className="flex h-[46px] w-[46px] shrink-0 items-center justify-center border border-white/20 text-white transition-colors hover:border-white/60 active:scale-95 disabled:opacity-40"><Paperclip size={18} /></button>
          </>
        )}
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
