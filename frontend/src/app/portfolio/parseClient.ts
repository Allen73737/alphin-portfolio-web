/* Back4App / Parse Server client initialization, role verification,
   and LiveQuery + smart visibility-aware polling fallback. */
import Parse from "parse";

export const PARSE_APP_ID = (import.meta.env.VITE_PARSE_APP_ID || "").trim();
export const PARSE_JS_KEY = (import.meta.env.VITE_PARSE_JS_KEY || "").trim();
export const PARSE_SERVER_URL = (import.meta.env.VITE_PARSE_SERVER_URL || "https://parseapi.back4app.com").trim();
export const PARSE_LIVE_QUERY_URL = (import.meta.env.VITE_PARSE_LIVE_QUERY_URL || "").trim();

export const parseReady = Boolean(PARSE_APP_ID && PARSE_JS_KEY);

if (parseReady) {
  Parse.initialize(PARSE_APP_ID, PARSE_JS_KEY);
  Parse.serverURL = PARSE_SERVER_URL;
  if (PARSE_LIVE_QUERY_URL) {
    Parse.liveQueryServerURL = PARSE_LIVE_QUERY_URL;
  }
}

export { Parse };

export async function isUserInAdminRole(user: Parse.User | null): Promise<boolean> {
  if (!parseReady || !user) return false;
  try {
    const role = await new Parse.Query(Parse.Role)
      .equalTo("name", "Admin")
      .equalTo("users", user)
      .first();
    return Boolean(role);
  } catch {
    return false;
  }
}

export function adminPublicReadAcl(): Parse.ACL {
  const acl = new Parse.ACL();
  acl.setPublicReadAccess(true);
  acl.setPublicWriteAccess(false);
  acl.setRoleWriteAccess("Admin", true);
  return acl;
}

export function visitorAndAdminAcl(visitor: Parse.User): Parse.ACL {
  const acl = new Parse.ACL(visitor);
  acl.setPublicReadAccess(false);
  acl.setPublicWriteAccess(false);
  acl.setRoleReadAccess("Admin", true);
  acl.setRoleWriteAccess("Admin", true);
  return acl;
}

/* Subscribe to a Parse.Query using LiveQuery WebSockets when configured,
   with automatic visibility-aware polling fallback when LiveQuery is off. */
export function subscribeParseQuery<T extends Parse.Object>(
  buildQuery: () => Parse.Query<T>,
  opts: {
    onData: (results: T[]) => void;
    onStatus?: (connected: boolean) => void;
    pollMs?: number;
  },
) {
  if (!parseReady) return () => {};
  let alive = true;
  let sub: any = null;
  let timer = 0;

  const fetchOnce = async () => {
    if (!alive) return;
    try {
      const results = await buildQuery().find();
      if (!alive) return;
      opts.onStatus?.(true);
      opts.onData(results);
    } catch {
      if (alive) opts.onStatus?.(false);
    }
  };

  fetchOnce();

  if (PARSE_LIVE_QUERY_URL) {
    try {
      buildQuery()
        .subscribe()
        .then((s: any) => {
          if (!alive) return s?.unsubscribe?.();
          sub = s;
          s.on("open", () => opts.onStatus?.(true));
          s.on("create", fetchOnce);
          s.on("update", fetchOnce);
          s.on("delete", fetchOnce);
          s.on("enter", fetchOnce);
          s.on("leave", fetchOnce);
          s.on("error", () => alive && opts.onStatus?.(false));
          s.on("close", () => alive && opts.onStatus?.(false));
        })
        .catch(() => {
          /* fall back to polling below */
        });
    } catch {
      /* fall back to polling below */
    }
  }

  const interval = opts.pollMs ?? (PARSE_LIVE_QUERY_URL ? 30_000 : 5_000);
  timer = window.setInterval(() => {
    if (!document.hidden) fetchOnce();
  }, interval);

  const onVis = () => {
    if (!document.hidden) fetchOnce();
  };
  document.addEventListener("visibilitychange", onVis);

  return () => {
    alive = false;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVis);
    try { sub?.unsubscribe?.(); } catch { /* ignore */ }
  };
}
