import { buildBackendUrl } from "../config/networkConfig";

const ADMIN_SESSION_KEY = "connectvee_admin_session";

export function readAdminSession() {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.token || typeof parsed.token !== "string") return null;
    if (typeof parsed.expires_at === "number" && parsed.expires_at <= Date.now() / 1000) {
      localStorage.removeItem(ADMIN_SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveAdminSession(session) {
  if (typeof localStorage === "undefined" || !session?.token) return;
  try {
    localStorage.setItem(
      ADMIN_SESSION_KEY,
      JSON.stringify({
        token: session.token,
        admin: session.admin || null,
        expires_at: session.expires_at || null,
      }),
    );
  } catch {
    // Ignore storage errors
  }
}

export function clearAdminSession() {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(ADMIN_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function hasStoredAdminSession() {
  return Boolean(readAdminSession()?.token);
}

export async function adminFetch(path, options = {}) {
  const session = readAdminSession();
  if (!session?.token) {
    const err = new Error("Admin session expired. Please sign in again.");
    err.status = 401;
    throw err;
  }

  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${session.token}`);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), options.timeoutMs || 15000);
  try {
    const res = await fetch(buildBackendUrl(path), {
      ...options,
      headers,
      signal: options.signal || controller.signal,
      cache: "no-store",
    });
    if (res.status === 401) {
      clearAdminSession();
      const err = new Error("Admin session expired or invalid. Please sign in again.");
      err.status = 401;
      throw err;
    }
    return res;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function verifyAdminSession() {
  const session = readAdminSession();
  if (!session?.token) return null;
  try {
    const res = await adminFetch("/admin/session", { method: "GET", timeoutMs: 12000 });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.admin) {
      saveAdminSession({
        token: session.token,
        admin: data.admin,
        expires_at: data.expires_at || session.expires_at,
      });
      return data.admin;
    }
    return null;
  } catch (err) {
    if (err?.status === 401) return null;
    throw err;
  }
}

export async function logoutAdmin() {
  const session = readAdminSession();
  if (session?.token) {
    try {
      await fetch(buildBackendUrl("/admin/logout"), {
        method: "POST",
        headers: { Authorization: `Bearer ${session.token}` },
        signal: AbortSignal.timeout(5000),
      }).catch(() => {});
    } catch {
      // Best-effort server revocation
    }
  }
  clearAdminSession();
}
