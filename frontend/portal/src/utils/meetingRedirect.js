import { auth } from "../config/firebase";
import { MEETING_APP_URL, isSecureTokenTarget } from "../config/networkConfig";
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

  const base = MEETING_APP_URL;
  if (!base) return null;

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

  params.set("theme", getSavedTheme("meeting"));

  const target = new URL(
    `/lobby/${encodeURIComponent(room)}?${params.toString()}`,
    base,
  );

  if (isSecureTokenTarget(target)) {
    const activeUser = user || auth.currentUser;
    const token = await getValidIdToken(activeUser, true).catch(() => null);
    if (token) {
      target.hash = new URLSearchParams({ locker_token: token }).toString();
    }
  }

  return target.href;
}

export async function buildLockerRedirectUrl(searchParams, user, userProfile) {
  const base = MEETING_APP_URL;
  if (!base) return null;

  const meetingDetailId = searchParams?.get("meetingId");
  const targetPath =
    meetingDetailId && /^\d+$/.test(meetingDetailId)
      ? `/meeting/${encodeURIComponent(meetingDetailId)}`
      : "/locker";

  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem("connectvee_user") || "{}");
  } catch {
    stored = {};
  }

  const profileFromContext = userProfile
    ? `${userProfile.firstName || ""} ${userProfile.lastName || ""}`.trim()
    : "";
  const displayName = (
    user?.displayName ||
    profileFromContext ||
    stored.displayName ||
    ""
  ).trim();
  const email = (user?.email || userProfile?.email || stored.email || "").trim();
  const initials =
    userProfile?.initials ||
    computeInitials(displayName) ||
    stored.initials ||
    computeInitials(email.split("@")[0]) ||
    "U";

  const target = new URL(targetPath, base);
  const requestedTheme = searchParams?.get("theme") || getSavedTheme("locker");
  if (requestedTheme) target.searchParams.set("theme", requestedTheme);
  if (displayName) target.searchParams.set("uname", displayName);
  if (email) target.searchParams.set("uemail", email);
  if (initials) target.searchParams.set("uinitials", initials);

  if (isSecureTokenTarget(target)) {
    const activeUser = user || auth.currentUser;
    const token = await getValidIdToken(activeUser, true).catch(() => null);
    if (token) {
      target.hash = new URLSearchParams({ locker_token: token }).toString();
    }
  }

  return target.href;
}
