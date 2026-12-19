import { BACKEND_URL } from "../../config/networkConfig";

const tokenKey = "connectvee_locker_token";
let mediaReset = Promise.resolve();

function clearRemoteMediaSession(token = null) {
  const headers = token ? { Authorization: "Bearer " + token } : undefined;
  return fetch(`${BACKEND_URL}/locker/media-session`, {
    method: "DELETE",
    ...(headers ? { headers } : {}),
  }).catch(() => {});
}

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
    mediaReset = clearRemoteMediaSession();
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
  mediaReset = clearRemoteMediaSession();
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
      mediaReset = clearRemoteMediaSession();
    }
    throw new Error("Your Locker session expired. Reopen it from the signed-in portal.");
  }
  return response;
}

export async function clearLockerSession() {
  const token = sessionStorage.getItem(tokenKey);
  sessionStorage.removeItem(tokenKey);
  await clearRemoteMediaSession(token && !isJwtExpired(token, 0) ? token : null);
}

export async function requestMediaTicket(meetingId) {
  const response = await lockerFetch(`${BACKEND_URL}/locker/media-session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ meeting_id: Number(meetingId) }),
  });
  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    const error = new Error(
      typeof errData.detail === "string"
        ? errData.detail
        : "Could not authorize recording playback.",
    );
    error.status = response.status;
    throw error;
  }
  return response.json();
}
