import { BACKEND_URL } from "../../config/networkConfig";
import { getStoredLockerToken } from "../locker/session";

const firebaseKey = "connectvee_locker_token";
const guestKey = (room) => "connectvee_guest:" + room;

export function saveGuestCredential(room, credential) {
  if (credential) sessionStorage.setItem(guestKey(room), credential);
}

export async function roomFetch(room, suffix, options = {}) {
  const headers = new Headers(options.headers);
  const firebase = getStoredLockerToken();
  const guest = sessionStorage.getItem(guestKey(room));
  if (firebase) headers.set("Authorization", "Bearer " + firebase);
  else if (guest) headers.set("X-Meeting-Guest", guest);
  const response = await fetch(`${BACKEND_URL}/room/${encodeURIComponent(room)}/${suffix}`, {
    ...options, headers, cache: "no-store",
  });
  if (response.status === 401 && firebase && sessionStorage.getItem(firebaseKey) === firebase) {
    sessionStorage.removeItem(firebaseKey);
  }
  return response;
}

export async function getRoomTicket(room, type = "signaling-ticket") {
  const response = await roomFetch(room, type, { method: "POST" });
  if (!response.ok) {
    const error = new Error("Meeting admission required");
    error.status = response.status;
    throw error;
  }
  return (await response.json()).ticket;
}
