const tokenKey = "connectvee_locker_token";
let mediaReset = Promise.resolve();

function isJwtExpired(token, skewSeconds = 30) {
  if (typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  try {
    const seg = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = seg + "=".repeat((4 - (seg.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    if (typeof payload?.exp !== "number") return false;
    return payload.exp <= Math.floor(Date.now() / 1000) + skewSeconds;
  } catch {
    // Non-JWT tokens (such as test fixture credentials) are verified by the backend.
    return false;
  }
}

export function getStoredLockerToken() {
  const token = sessionStorage.getItem(tokenKey);
  if (!token) return null;
  if (isJwtExpired(token, 15)) {
    sessionStorage.removeItem(tokenKey);
    mediaReset = fetch("/api/locker/media-session", { method: "DELETE" }).catch(() => {});
    return null;
  }
  return token;
}

export function receiveLockerToken() {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const token = fragment.get("locker_token");
  if (!token) return;
  fragment.delete("locker_token");
  const suffix = fragment.size ? "#" + fragment.toString() : "";
  window.history.replaceState(null, "", window.location.pathname + window.location.search + suffix);
  if (!isJwtExpired(token, 0)) {
    sessionStorage.setItem(tokenKey, token);
  } else {
    sessionStorage.removeItem(tokenKey);
  }
  mediaReset = fetch("/api/locker/media-session", { method: "DELETE" }).catch(() => {});
}

export async function lockerFetch(url, options = {}) {
  const token = getStoredLockerToken();
  if (!token) throw new Error("Open ConnectVee from the signed-in portal to use the Locker.");
  await mediaReset;
  const headers = new Headers(options.headers);
  headers.set("Authorization", "Bearer " + token);
  const response = await fetch(url, { ...options, headers, cache: "no-store" });
  if (response.status === 401) {
    if (sessionStorage.getItem(tokenKey) === token) {
      sessionStorage.removeItem(tokenKey);
      mediaReset = fetch("/api/locker/media-session", { method: "DELETE" }).catch(() => {});
    }
    throw new Error("Your Locker session expired. Reopen it from the signed-in portal.");
  }
  return response;
}

export async function clearLockerSession() {
  sessionStorage.removeItem(tokenKey);
  await fetch("/api/locker/media-session", { method: "DELETE" });
}
