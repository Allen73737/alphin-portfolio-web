/* Back4App Cloud Code (paste into Back4App Dashboard -> Cloud Code -> main.js).
   Enforces Admin-role-only writes on portfolio data, isolates visitor chat,
   limits spam, stores chat files, and sends alerts:
   - Telegram to the admin on new requests and messages (while the Studio isn't open)
   - email to the visitor on replies while they are away (with a link back to the chat)

   Settings (Back4App -> App Settings -> Server Settings -> Environment Variables,
   or as master-key-only parameters in Parse Config):
     TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID       admin alerts (optional)
     BREVO_API_KEY or RESEND_API_KEY, MAIL_FROM visitor reply emails (optional)
     SITE_URL (default https://alphinfrancis.netlify.app), OWNER_NAME (default Alphin) */

const crypto = require("crypto");

async function isAdminUser(user) {
  if (!user) return false;
  const q = new Parse.Query(Parse.Role);
  q.equalTo("name", "Admin");
  q.equalTo("users", user);
  const role = await q.first({ useMasterKey: true });
  return Boolean(role);
}

Parse.Cloud.beforeSave("PortfolioState", async (req) => {
  if (req.master) return;
  if (!(await isAdminUser(req.user))) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Admin role required");
  }
});

Parse.Cloud.beforeDelete("PortfolioState", async (req) => {
  if (req.master) return;
  if (!(await isAdminUser(req.user))) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Admin role required");
  }
});

Parse.Cloud.beforeSave("PortfolioVersion", async (req) => {
  if (req.master) return;
  if (!(await isAdminUser(req.user))) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Admin role required");
  }
});

Parse.Cloud.beforeDelete("PortfolioVersion", async (req) => {
  if (req.master) return;
  if (!(await isAdminUser(req.user))) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Admin role required");
  }
});

/* ─── settings, alerts and email ─────────────────────────────────── */

let configCache = { at: 0, cfg: null };
async function setting(key, fallback = "") {
  if (process.env[key]) return String(process.env[key]);
  if (Date.now() - configCache.at > 60_000) {
    try { configCache = { at: Date.now(), cfg: await Parse.Config.get({ useMasterKey: true }) }; } catch { configCache = { at: Date.now(), cfg: null }; }
  }
  const v = configCache.cfg && configCache.cfg.get(key);
  return v ? String(v) : fallback;
}
const siteUrl = async () => (await setting("SITE_URL", "https://alphinfrancis.netlify.app")).replace(/\/+$/, "");
const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clip = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

async function telegram(html, button) {
  const token = await setting("TELEGRAM_BOT_TOKEN"), chat = await setting("TELEGRAM_CHAT_ID");
  if (!token || !chat) return;
  try {
    await Parse.Cloud.httpRequest({
      method: "POST",
      url: `https://api.telegram.org/bot${token}/sendMessage`,
      headers: { "Content-Type": "application/json" },
      body: { chat_id: chat, text: html, parse_mode: "HTML", disable_web_page_preview: true, ...(button ? { reply_markup: { inline_keyboard: [[button]] } } : {}) },
    });
  } catch (e) {
    console.error("telegram alert failed", e && (e.text || e.message));
  }
}

async function sendEmail(to, subject, text, html) {
  const from = await setting("MAIL_FROM"), owner = await setting("OWNER_NAME", "Alphin");
  if (!from) return false;
  const brevo = await setting("BREVO_API_KEY"), resend = await setting("RESEND_API_KEY");
  try {
    if (brevo) {
      await Parse.Cloud.httpRequest({
        method: "POST", url: "https://api.brevo.com/v3/smtp/email",
        headers: { "Content-Type": "application/json", "api-key": brevo },
        body: { sender: { email: from, name: owner }, to: [{ email: to }], subject, textContent: text, htmlContent: html },
      });
    } else if (resend) {
      await Parse.Cloud.httpRequest({
        method: "POST", url: "https://api.resend.com/emails",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${resend}` },
        body: { from: `${owner} <${from}>`, to: [to], subject, text, html },
      });
    } else return false;
    return true;
  } catch (e) {
    console.error("email failed", e && (e.text || e.message));
    return false;
  }
}

const AWAY_MS = 60_000, ONLINE_MS = 45_000;

/* email the visitor once per absence: only if they asked for it, are not on the site,
   and have not been emailed since they were last seen */
async function emailVisitor(conv, kind, text) {
  if (!conv.get("emailReplies")) return;
  const seen = Number(conv.get("visitorSeenAt") || 0);
  if (Date.now() - seen < AWAY_MS || Number(conv.get("emailedAt") || 0) > seen) return;
  const owner = await setting("OWNER_NAME", "Alphin");
  const key = String(conv.get("resumeKey") || "");
  const link = `${await siteUrl()}/${key ? `#chat=${conv.id}.${key}` : ""}`;
  const name = String(conv.get("name") || "").split(/\s+/)[0];
  const subject = kind === "reply" ? `${owner} replied to your message` : kind === "accepted" ? `${owner} accepted your chat request` : `Update on your request to ${owner}`;
  const body = kind === "reply" ? clip(text, 600) : kind === "accepted" ? `${owner} accepted your request. You can chat now.` : `${owner} can't take your request right now. You are welcome to reply by email instead.`;
  const plain = `Hi ${name},\n\n${body}\n\nOpen the conversation: ${link}\n\nYou get this email because you asked to be told about replies. Delete the conversation in the chat to stop them.`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#111;max-width:560px">
<p>Hi ${esc(name)},</p>
<p style="white-space:pre-wrap;border-left:3px solid #111;padding-left:14px">${esc(body)}</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;text-decoration:none">Open the conversation</a></p>
<p style="font-size:13px;color:#666">You get this email because you asked to be told about replies. Delete the conversation in the chat to stop them.</p></div>`;
  if (await sendEmail(String(conv.get("email") || ""), subject, plain, html)) {
    conv.set("emailedAt", Date.now());
    await conv.save(null, { useMasterKey: true });
  }
}

const ipHash = (req) => crypto.createHash("sha256").update(`chat:${req.ip || ""}`).digest("hex").slice(0, 20);
const ago = (ms) => new Date(Date.now() - ms);
const LIMITS = { requestsPerHour: 3, messagesPerMinute: 12, pendingMessages: 5, filesPerHour: 10 };

/* ─── chat rules ─────────────────────────────────────────────────── */

const VISITOR_LOCKED = ["visitorId", "email", "name", "status", "ipHash", "emailedAt", "resumeKey", "readByAdmin", "adminOnlineAt", "adminTypingAt"];

Parse.Cloud.beforeSave("Conversation", async (req) => {
  if (req.master) return;
  if (!req.user) throw new Parse.Error(Parse.Error.INVALID_SESSION_TOKEN, "Authentication required");
  if (await isAdminUser(req.user)) return;

  const obj = req.object;
  if (obj.isNew()) {
    const email = String(obj.get("email") || "").trim();
    const name = String(obj.get("name") || "").trim();
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Parse.Error(Parse.Error.VALIDATION_ERROR, "Valid name and email are required");
    }
    const hash = ipHash(req);
    const recent = await new Parse.Query("Conversation").equalTo("ipHash", hash).greaterThan("createdAt", ago(3600_000)).count({ useMasterKey: true });
    if (recent >= LIMITS.requestsPerHour) {
      throw new Parse.Error(Parse.Error.VALIDATION_ERROR, "Too many requests from this network. Please try again later or send an email.");
    }
    obj.set("ipHash", hash);
    obj.set("visitorId", req.user.id);
    obj.set("status", "pending");
    obj.set("readByAdmin", 0);
    obj.set("adminOnlineAt", 0);
    obj.set("adminTypingAt", 0);
    obj.set("emailedAt", 0);
    obj.set("emailReplies", obj.get("emailReplies") === true);
  } else {
    const orig = req.original;
    if (!orig || orig.get("visitorId") !== req.user.id) {
      throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Not your conversation");
    }
    if (obj.get("status") !== orig.get("status")) {
      throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Only admin can change status");
    }
    for (const k of VISITOR_LOCKED) if (obj.dirty(k)) obj.set(k, orig.get(k));
  }
});

Parse.Cloud.beforeSave("Message", async (req) => {
  if (req.master) return;
  if (!req.user) throw new Parse.Error(Parse.Error.INVALID_SESSION_TOKEN, "Authentication required");
  if (await isAdminUser(req.user)) return;

  const obj = req.object;
  if (!obj.isNew()) throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Messages cannot be edited");
  if (obj.get("fileUrl")) throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Send files with the attach button");

  const text = String(obj.get("text") || "").trim();
  if (!text || text.length > 2000) {
    throw new Parse.Error(Parse.Error.VALIDATION_ERROR, "Invalid message length");
  }
  if (obj.get("from") !== "visitor" || obj.get("visitorId") !== req.user.id) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Invalid sender");
  }

  const convId = obj.get("conversationId");
  const conv = await new Parse.Query("Conversation").get(convId, { useMasterKey: true });
  if (!conv || conv.get("visitorId") !== req.user.id) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Conversation not found");
  }
  await checkVisitorMayPost(conv, req.user.id, Number(obj.get("seq") || 0));
});

async function checkVisitorMayPost(conv, userId, seq) {
  const status = conv.get("status");
  if (status === "pending" && seq !== 1) {
    const sent = await new Parse.Query("Message").equalTo("conversationId", conv.id).equalTo("from", "visitor").count({ useMasterKey: true });
    if (sent >= 1 + LIMITS.pendingMessages) {
      throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Please wait for an answer before sending more.");
    }
  } else if (status !== "accepted" && !(status === "pending" && seq === 1)) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Conversation is not active");
  }
  const lastMinute = await new Parse.Query("Message").equalTo("visitorId", userId).equalTo("from", "visitor").greaterThan("createdAt", ago(60_000)).count({ useMasterKey: true });
  if (lastMinute >= LIMITS.messagesPerMinute) {
    throw new Parse.Error(Parse.Error.VALIDATION_ERROR, "You are sending messages very fast. Please wait a moment.");
  }
}

/* alerts: new requests always reach Telegram; later messages only while the admin isn't in the Studio */
Parse.Cloud.afterSave("Message", async (req) => {
  if (req.original) return;
  const m = req.object;
  let conv;
  try { conv = await new Parse.Query("Conversation").get(m.get("conversationId"), { useMasterKey: true }); } catch { return; }
  const text = m.get("fileUrl") ? `📎 ${m.get("fileName") || "file"}${m.get("text") ? ` · ${m.get("text")}` : ""}` : String(m.get("text") || "");
  if (m.get("from") === "visitor") {
    const inbox = { text: "Open inbox", url: `${await siteUrl()}/studio` };
    if (Number(m.get("seq")) === 1) {
      const type = conv.get("type") ? ` · ${esc(conv.get("type"))}` : "";
      await telegram(`🔔 <b>New chat request</b>${type}\n<b>${esc(conv.get("name"))}</b> (${esc(conv.get("email"))})\n\n${esc(clip(text, 800))}`, inbox);
    } else if (Date.now() - Number(conv.get("adminOnlineAt") || 0) > ONLINE_MS) {
      await telegram(`💬 <b>${esc(conv.get("name"))}</b>: ${esc(clip(text, 800))}`, inbox);
    }
  } else if (m.get("from") === "admin") {
    await emailVisitor(conv, "reply", text);
  }
});

Parse.Cloud.afterSave("Conversation", async (req) => {
  const before = req.original, conv = req.object;
  if (!before || before.get("status") === conv.get("status")) return;
  const status = conv.get("status");
  if (status === "accepted" && before.get("status") === "pending") await emailVisitor(conv, "accepted");
  if (status === "declined") await emailVisitor(conv, "declined");
});

/* ─── chat files: uploaded with the master key after checking the sender ─── */

const FILE_TYPES = {
  "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
  "text/plain": "txt", "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};
const MAX_FILE_BYTES = 5 * 1024 * 1024;

Parse.Cloud.define("chatFile", async (req) => {
  const user = req.user;
  if (!user) throw new Parse.Error(Parse.Error.INVALID_SESSION_TOKEN, "Authentication required");
  const { conversationId, name, type, base64 } = req.params || {};
  const ext = FILE_TYPES[type];
  if (!ext) throw new Parse.Error(Parse.Error.VALIDATION_ERROR, "Send a PDF, image, Word or text file");
  const size = Buffer.byteLength(String(base64 || ""), "base64");
  if (!size || size > MAX_FILE_BYTES) throw new Parse.Error(Parse.Error.VALIDATION_ERROR, "Files can be up to 5 MB");

  const conv = await new Parse.Query("Conversation").get(String(conversationId), { useMasterKey: true });
  const admin = await isAdminUser(user);
  if (!admin) {
    if (conv.get("visitorId") !== user.id) throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Not your conversation");
    await checkVisitorMayPost(conv, user.id, 0);
    const lastHour = await new Parse.Query("Message").equalTo("visitorId", user.id).exists("fileUrl").greaterThan("createdAt", ago(3600_000)).count({ useMasterKey: true });
    if (lastHour >= LIMITS.filesPerHour) throw new Parse.Error(Parse.Error.VALIDATION_ERROR, "Too many files. Please try again later.");
  } else if (!["pending", "accepted"].includes(conv.get("status"))) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Conversation is not active");
  }

  const fileName = clip(String(name || "file").replace(/[^\w.\- ()]+/g, "_").trim() || "file", 80);
  const file = new Parse.File(`chat.${ext}`, { base64: String(base64) }, type);
  await file.save({ useMasterKey: true });

  const seq = Number(conv.get("lastSeq") || 0) + 1;
  const at = new Date().toISOString();
  const from = admin ? "admin" : "visitor";
  const msg = new Parse.Object("Message");
  msg.setACL(conv.getACL());
  msg.set({ conversationId: conv.id, visitorId: conv.get("visitorId"), seq, from, text: "", at, fileUrl: file.url(), fileName, fileSize: size, fileType: type });
  await msg.save(null, { useMasterKey: true });
  conv.set({ lastSeq: seq, preview: `📎 ${fileName}`, updatedAtIso: at, [admin ? "readByAdmin" : "readByVisitor"]: seq, ...(admin ? { adminOnlineAt: Date.now() } : { visitorSeenAt: Date.now() }) });
  await conv.save(null, { useMasterKey: true });
  return { seq, url: file.url() };
});

/* ─── chat settings (reply time, quick replies): public read, admin write ─── */

Parse.Cloud.beforeSave("ChatSettings", async (req) => {
  if (req.master) return;
  if (!(await isAdminUser(req.user))) throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Admin role required");
  const o = req.object;
  o.set("replyTime", clip(String(o.get("replyTime") || "").trim(), 80));
  o.set("quickReplies", (Array.isArray(o.get("quickReplies")) ? o.get("quickReplies") : []).map((q) => clip(String(q).trim(), 300)).filter(Boolean).slice(0, 12));
});

Parse.Cloud.beforeDelete("ChatSettings", async (req) => {
  if (req.master) return;
  if (!(await isAdminUser(req.user))) throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Admin role required");
});
