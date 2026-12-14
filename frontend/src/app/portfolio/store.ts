/* Client side of the self-building portfolio: loads the live content from
   the backend (falling back to the static snapshot, then the bundled copy)
   and listens for rebuilds over server-sent events.                    */
import fallback from "./default.json";
import type { Portfolio, Diff, BuildEvent } from "./types";

export type { Portfolio, Diff, BuildEvent };
export const BUNDLED = fallback as unknown as Portfolio;

const isPortfolio = (x: unknown): x is Portfolio =>
  !!x && typeof x === "object" && (x as Portfolio).schemaVersion === 1 && Array.isArray((x as Portfolio).projects);

async function getJson(url: string, timeoutMs = 2500): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { Accept: "application/json" } });
    if (!res.ok || !res.headers.get("content-type")?.includes("json")) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export type Source = "live" | "snapshot" | "bundled";
export const apiBase = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");

/* the newest content available: backend, then static snapshot, then bundle */
export async function fetchPortfolio(): Promise<{ data: Portfolio; source: Source }> {
  const live = await getJson(`${apiBase}/api/portfolio`, 6000);
  if (isPortfolio(live)) return { data: live, source: "live" };
  const snap = await getJson(`${apiBase}/portfolio.json`);
  if (isPortfolio(snap)) return { data: snap, source: "snapshot" };
  return { data: BUNDLED, source: "bundled" };
}

/* live build stream; reconnects on its own. Returns an unsubscribe. */
export function subscribeBuilds(onEvent: (ev: BuildEvent) => void, onStatus?: (connected: boolean) => void) {
  if (typeof EventSource === "undefined") return () => {};
  const es = new EventSource(`${apiBase}/api/events`);
  const types: BuildEvent["type"][] = ["hello", "build:start", "build:stage", "build:log", "build:done", "build:skip", "build:error"];
  for (const t of types) es.addEventListener(t, (e) => {
    try { onEvent(JSON.parse((e as MessageEvent).data)); } catch { /* malformed event */ }
  });
  es.onopen = () => onStatus?.(true);
  es.onerror = () => {
    onStatus?.(false);
    // no backend at all (static hosting): stop retrying
    if (es.readyState === EventSource.CLOSED) es.close();
  };
  return () => es.close();
}

/* the last version this visitor saw, so a returning visitor watches the
   site rebuild with what changed since their last visit */
const SEEN_KEY = "portfolio-seen-version";
export const lastSeenVersion = () => { try { return Number(localStorage.getItem(SEEN_KEY)) || 0; } catch { return 0; } };
export const markSeen = (v: number) => { try { localStorage.setItem(SEEN_KEY, String(v)); } catch { /* storage blocked */ } };

/* admin calls used by the studio */
export async function api<T = unknown>(path: string, opts: { method?: string; body?: BodyInit; token?: string; headers?: Record<string, string> } = {}): Promise<T> {
  const res = await fetch(`${apiBase}/api${path}`, {
    method: opts.method || "GET",
    body: opts.body,
    headers: { ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}), ...opts.headers },
  });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("json") ? await res.json() : null;
  if (!res.ok) {
    const reason = (data as { error?: string } | null)?.error;
    // `answered`: the backend itself refused, as opposed to being unreachable
    throw Object.assign(new Error(reason || `request failed (${res.status})`), { answered: Boolean(reason) && res.status < 500 });
  }
  return data as T;
}
