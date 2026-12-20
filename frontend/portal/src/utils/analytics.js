import { buildBackendUrl } from "../config/networkConfig";
import {
  sanitizeAnalyticsPath,
  sanitizeClientErrorMessage,
  shouldTrackPath,
} from "./analyticsHelpers.js";

export { sanitizeAnalyticsPath, sanitizeClientErrorMessage, shouldTrackPath };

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
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      return `${prefix}-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
    }
  } catch {
    // fallback below
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getOrCreateVisitorId() {
  if (typeof localStorage === "undefined") return "";
  try {
    let existing = localStorage.getItem(VISITOR_ID_KEY);
    if (!existing) {
      existing = randomId("v");
      localStorage.setItem(VISITOR_ID_KEY, existing);
    }
    return existing;
  } catch {
    return "";
  }
}

export function getOrCreateSessionId() {
  if (typeof sessionStorage === "undefined") return "";
  try {
    let existing = sessionStorage.getItem(SESSION_ID_KEY);
    if (!existing) {
      existing = randomId("s");
      sessionStorage.setItem(SESSION_ID_KEY, existing);
    }
    return existing;
  } catch {
    return "";
  }
}

function postJsonFireAndForget(path, body, authToken = null) {
  if (typeof window === "undefined" || typeof fetch !== "function") return;
  try {
    const url = buildBackendUrl(path);
    const headers = { "Content-Type": "application/json" };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    void fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      keepalive: true,
      credentials: "omit",
    }).catch(() => {});
  } catch {
    // Analytics must never interrupt user flows
  }
}

export function trackEvent(eventType, options = {}) {
  try {
    const path = sanitizeAnalyticsPath(
      options.pagePath ?? (typeof window !== "undefined" ? window.location.pathname : "/"),
    );
    if (path.startsWith("/admin")) return;
    postJsonFireAndForget(
      "/analytics/event",
      {
        event_id: options.eventId || randomId("ev"),
        event_type: eventType,
        app: options.app || "portal",
        page_path: path,
        visitor_id: getOrCreateVisitorId(),
        session_id: getOrCreateSessionId(),
        feature: options.feature || undefined,
        outcome: options.outcome || (eventType.endsWith("_failed") ? "failure" : "success"),
        error_code: options.errorCode ? String(options.errorCode).slice(0, 64) : undefined,
      },
      options.idToken || null,
    );
  } catch {
    // ignore
  }
}

export function trackPageView(pathname, app = "portal") {
  try {
    const path = sanitizeAnalyticsPath(pathname);
    if (!shouldTrackPath(path)) return false;

    const now = Date.now();
    try {
      const raw = sessionStorage.getItem(LAST_PAGE_KEY);
      if (raw) {
        const prev = JSON.parse(raw);
        if (prev?.path === path && now - Number(prev.ts || 0) < 10_000) {
          return false;
        }
      }
      sessionStorage.setItem(LAST_PAGE_KEY, JSON.stringify({ path, ts: now }));
    } catch {
      // proceed without session dedupe
    }

    const bucket = Math.floor(now / 10_000);
    const sid = getOrCreateSessionId() || "nosession";
    trackEvent("page_view", {
      eventId: `pv-${sid.slice(-10)}-${bucket}-${path.replace(/[^a-z0-9]/gi, "").slice(0, 16) || "root"}`,
      app,
      pagePath: path,
      feature: "navigation",
    });
    return true;
  } catch {
    return false;
  }
}

export function trackError({
  category = "js_exception",
  message = "Unexpected error",
  app = "portal",
  endpoint = null,
  httpStatus = null,
  feature = null,
  correlationId = null,
} = {}) {
  try {
    const cleanEndpoint = sanitizeAnalyticsPath(
      endpoint ?? (typeof window !== "undefined" ? window.location.pathname : "/"),
    );
    const cleanMessage = sanitizeClientErrorMessage(message);
    const key = `${category}|${cleanEndpoint}|${httpStatus || ""}|${cleanMessage.slice(0, 80)}`;
    if (seenErrors.has(key) || seenErrors.size > 50) return;
    seenErrors.add(key);

    postJsonFireAndForget("/analytics/error", {
      error_id: randomId("err"),
      category,
      message: cleanMessage,
      app,
      endpoint: cleanEndpoint,
      http_status: typeof httpStatus === "number" ? httpStatus : undefined,
      feature: feature || undefined,
      correlation_id: correlationId || undefined,
    });
  } catch {
    // ignore
  }
}

export function installGlobalErrorMonitoring(app = "portal") {
  if (typeof window === "undefined" || errorListenersAttached) return;
  errorListenersAttached = true;

  window.addEventListener("error", (event) => {
    const msg = event?.message || event?.error?.message || "Script error";
    if (!msg || msg === "Script error.") return;
    trackError({
      category: "js_exception",
      message: msg,
      app,
      endpoint: window.location.pathname,
      feature: "runtime",
    });
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event?.reason;
    const msg =
      typeof reason === "string"
        ? reason
        : reason?.message || reason?.code || "Unhandled promise rejection";
    trackError({
      category: "unhandled_rejection",
      message: msg,
      app,
      endpoint: window.location.pathname,
      feature: "runtime",
    });
  });
}
