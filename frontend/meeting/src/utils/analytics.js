import { BACKEND_URL } from "../config/networkConfig";

const VISITOR_ID_KEY = "connectvee_visitor_id";
const SESSION_ID_KEY = "connectvee_session_id";
const LAST_PAGE_KEY = "connectvee_last_pv";

const seenErrors = new Set();
let errorListenersAttached = false;

function randomId(prefix) {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `${prefix}-${crypto.randomUUID()}`;
    }
  } catch {
    // fallback below
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function getStorageId(storage, key, prefix) {
  try {
    let val = storage?.getItem(key);
    if (!val) {
      val = randomId(prefix);
      storage?.setItem(key, val);
    }
    return val;
  } catch {
    return "";
  }
}

function sanitizePath(pathname) {
  const raw = typeof pathname === "string" ? pathname.split("?")[0].split("#")[0].trim() : "/";
  if (!raw || !raw.startsWith("/")) return "/";
  if (raw.startsWith("/join/")) return "/join/:roomId";
  if (raw.startsWith("/lobby/")) return "/lobby/:roomId";
  if (raw.startsWith("/meeting/")) return "/meeting/:id";
  return raw.slice(0, 160);
}

function sanitizeMessage(message) {
  return String(message || "Unexpected error")
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[REDACTED]")
    .replace(/\bAIza[0-9A-Za-z_-]{35}\b/g, "[REDACTED_API_KEY]")
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "[REDACTED]")
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED_EMAIL]")
    .replace(/(["']?)\b(password|passwd|pwd|secret|api[_-]?key|token|cookie|authorization|set-cookie|client_secret|private_key)\b\1\s*[:=]\s*(["']?)[^\s,'";&}]+\3/gi, "$1$2$1=[REDACTED]")
    .replace(/\?[A-Za-z0-9_=&%./:+~-]+/g, "")
    .slice(0, 280);
}

function postFireAndForget(path, body) {
  if (typeof window === "undefined" || typeof fetch !== "function" || !BACKEND_URL) return;
  try {
    void fetch(`${BACKEND_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
      credentials: "omit",
    }).catch(() => {});
  } catch {
    // Analytics must never interrupt meeting functionality
  }
}

export function trackMeetingPageView(pathname) {
  try {
    const path = sanitizePath(pathname);
    const now = Date.now();
    try {
      const raw = sessionStorage.getItem(LAST_PAGE_KEY);
      if (raw) {
        const prev = JSON.parse(raw);
        if (prev?.path === path && now - Number(prev.ts || 0) < 10_000) return;
      }
      sessionStorage.setItem(LAST_PAGE_KEY, JSON.stringify({ path, ts: now }));
    } catch {
      // ignore storage failure
    }
    const sid = getStorageId(typeof sessionStorage !== "undefined" ? sessionStorage : null, SESSION_ID_KEY, "s");
    const vid = getStorageId(typeof localStorage !== "undefined" ? localStorage : null, VISITOR_ID_KEY, "v");
    const bucket = Math.floor(now / 10_000);
    postFireAndForget("/analytics/event", {
      event_id: `pv-${sid.slice(-10)}-${bucket}-${path.replace(/[^a-z0-9]/gi, "").slice(0, 16) || "root"}`,
      event_type: "page_view",
      app: "meeting",
      page_path: path,
      visitor_id: vid,
      session_id: sid,
      feature: "navigation",
    });
  } catch {
    // ignore
  }
}

export function trackMeetingError({
  category = "meeting_ui",
  message = "Unexpected error",
  endpoint = null,
  httpStatus = null,
  feature = "meeting",
} = {}) {
  try {
    const cleanEndpoint = sanitizePath(
      endpoint ?? (typeof window !== "undefined" ? window.location.pathname : "/"),
    );
    const cleanMessage = sanitizeMessage(message);
    const key = `${category}|${cleanEndpoint}|${cleanMessage.slice(0, 80)}`;
    if (seenErrors.has(key) || seenErrors.size > 50) return;
    seenErrors.add(key);
    postFireAndForget("/analytics/error", {
      error_id: randomId("err"),
      category,
      message: cleanMessage,
      app: "meeting",
      endpoint: cleanEndpoint,
      http_status: typeof httpStatus === "number" ? httpStatus : undefined,
      feature,
    });
  } catch {
    // ignore
  }
}

export function installMeetingErrorMonitoring() {
  if (typeof window === "undefined" || errorListenersAttached) return;
  errorListenersAttached = true;

  window.addEventListener("error", (event) => {
    const msg = event?.message || event?.error?.message || "";
    if (!msg || msg === "Script error.") return;
    trackMeetingError({ category: "js_exception", message: msg, feature: "runtime" });
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event?.reason;
    const msg = typeof reason === "string" ? reason : reason?.message || reason?.code || "";
    if (!msg) return;
    trackMeetingError({ category: "unhandled_rejection", message: msg, feature: "runtime" });
  });
}
