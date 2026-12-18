import { auth } from "../config/firebase";
import { getSavedTheme } from "../context/ThemeContext";
import { getValidIdToken } from "../services/authService";

export function computeInitials(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  const first = parts[0]?.[0] || "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

export async function buildMeetingLobbyRedirectUrl(searchParams, user, userProfile) {
  const room = searchParams.get("room") || "";
  if (!room) return null;

  const base =
    import.meta.env.VITE_MEETING_APP_URL ||
    `${window.location.protocol}//${window.location.hostname}:5174`;

  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem("connectvee_user") || "{}");
  } catch {
    stored = {};
  }

  // Always resolve the participant's own profile name — never the meeting title.
  const profileFromContext = userProfile
    ? `${userProfile.firstName || ""} ${userProfile.lastName || ""}`.trim()
    : "";
  const profileDisplayName = (
    user?.displayName ||
    profileFromContext ||
    stored.displayName ||
    ""
  ).trim();
  const profileEmail = (user?.email || userProfile?.email || stored.email || "").trim();
  const profileInitials =
    computeInitials(profileDisplayName) ||
    stored.initials ||
    computeInitials(profileEmail.split("@")[0]);

  const params = new URLSearchParams();
  if (profileDisplayName) params.set("uname", profileDisplayName);
  if (profileEmail) params.set("uemail", profileEmail);
  if (profileInitials) params.set("uinitials", profileInitials);

  const meetingName =
    searchParams.get("meetingName") || searchParams.get("name") || "";
  if (meetingName.trim()) params.set("meetingName", meetingName.trim());

  const invite = searchParams.get("invite") || "";
  if (invite.trim()) params.set("invite", invite.trim());

  params.set("theme", getSavedTheme());

  const target = new URL(
    `/lobby/${encodeURIComponent(room)}?${params.toString()}`,
    base,
  );

  if (
    target.protocol === "https:" ||
    ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)
  ) {
    const activeUser = user || auth.currentUser;
    const token = await getValidIdToken(activeUser, true).catch(() => null);
    if (token) {
      target.hash = new URLSearchParams({ locker_token: token }).toString();
    }
  }

  return target.href;
}
