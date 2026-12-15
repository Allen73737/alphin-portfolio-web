/* Back4App Cloud Code (paste into Back4App Dashboard -> Cloud Code -> main.js).
   Enforces Admin-role-only writes on portfolio data and isolates visitor chat. */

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
    obj.set("visitorId", req.user.id);
    obj.set("status", "pending");
    obj.set("readByAdmin", 0);
    obj.set("adminOnlineAt", 0);
    obj.set("adminTypingAt", 0);
  } else {
    if (obj.get("visitorId") !== req.user.id) {
      throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Not your conversation");
    }
    const orig = req.original;
    if (orig && obj.get("status") !== orig.get("status")) {
      throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Only admin can change status");
    }
  }
});

Parse.Cloud.beforeSave("Message", async (req) => {
  if (req.master) return;
  if (!req.user) throw new Parse.Error(Parse.Error.INVALID_SESSION_TOKEN, "Authentication required");
  if (await isAdminUser(req.user)) return;

  const obj = req.object;
  if (!obj.isNew()) throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Messages cannot be edited");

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
  const status = conv.get("status");
  const seq = Number(obj.get("seq") || 0);
  if (status !== "accepted" && !(status === "pending" && seq === 1)) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, "Conversation is not active");
  }
});
