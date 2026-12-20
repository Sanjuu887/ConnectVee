import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  LuLayoutDashboard,
  LuCalendar,
  LuCalendarPlus,
  LuFolderLock,
  LuVideo,
  LuSettings,
  LuCircleHelp,
  LuSearch,
  LuBell,
  LuMoon,
  LuSun,
  LuPlus,
  LuLogIn,
  LuClock,
  LuCopy,
  LuCheck,
  LuRefreshCw,
  LuMenu,
  LuX,
  LuLogOut,
  LuShieldCheck,
  LuExternalLink,
  LuTrash2,
  LuPlay,
  LuPanelLeftClose,
  LuPanelLeftOpen,
  LuChevronDown,
  LuUser,
  LuSlidersHorizontal,
  LuUsers,
  LuLock,
  LuLockOpen,
  LuEye,
  LuEyeOff,
  LuKeyRound,
} from "react-icons/lu";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import {
  PAGE_THEME_ITEMS,
  formatMaskedUid,
} from "../../utils/themePreferences";
import {
  logout,
  getValidIdToken,
  resendVerificationEmail,
  reauthenticateWithAccountPassword,
  reauthenticateWithOAuth,
  updateUserDisplayName,
  validateDisplayName,
} from "../../services/authService";
import { ConnectVeeEmblem } from "../landing/CinematicNavbar";
import DashboardInfinityBadge from "./DashboardInfinityBadge";
import ConnectVeeLoader from "../common/ConnectVeeLoader";
import {
  BACKEND_URL,
  MEETING_APP_URL,
  buildAiBackendUrl,
  buildBackendUrl,
  buildMeetingAppUrl,
  isSecureTokenTarget,
} from "../../config/networkConfig";
import {
  formatDateOnly as formatLocalDateOnly,
  formatTimeOnly as formatLocalTimeOnly,
  parseMeetingTimestamp,
} from "../../utils/dateTime";
import "../../styles/dashboard.css";

function formatServiceError(err, fallback, unreachableMessage) {
  const msg = err?.message || "";
  if (
    err?.name === "TypeError" ||
    /failed to fetch|networkerror|load failed/i.test(msg)
  ) {
    return unreachableMessage;
  }
  return msg || fallback;
}

function Modal({ onClose, maxWidth = "max-w-md", children }) {
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#04070b]/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-[24px] border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] text-[var(--dash-ink)] p-6`}
        style={{ boxShadow: "var(--dash-shadow-lg)" }}
      >
        {children}
      </div>
    </div>
  );
}

function getMeetingStatus(dateStr, now, durationMinutes = 60) {
  if (!dateStr) return { label: "Scheduled", tone: "neutral", expired: false };
  const parsed = parseMeetingTimestamp(dateStr);
  const start = parsed ? parsed.getTime() : NaN;
  if (Number.isNaN(start)) return { label: "Scheduled", tone: "neutral", expired: false };
  const duration = Math.max(30, Number(durationMinutes) || 60);
  const diffMin = (start - now.getTime()) / 60000;
  if (diffMin < -duration) return { label: "Meeting time has passed", tone: "expired", expired: true };
  if (diffMin <= 0) return { label: "Active", tone: "live", expired: false };
  if (diffMin <= 15) return { label: "Starting soon", tone: "soon", expired: false };
  if (diffMin <= 1440) return { label: "Upcoming", tone: "upcoming", expired: false };
  return { label: "Scheduled", tone: "neutral", expired: false };
}

const DISMISSED_ACTIVITY_PREFIX = "connectvee_dismissed_activity_";

function readDismissedActivity(uid) {
  if (!uid) return { historyIds: [], meetingIds: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(`${DISMISSED_ACTIVITY_PREFIX}${uid}`) || "{}");
    return {
      historyIds: Array.isArray(raw.historyIds) ? raw.historyIds.map(String) : [],
      meetingIds: Array.isArray(raw.meetingIds) ? raw.meetingIds.map(String) : [],
    };
  } catch {
    return { historyIds: [], meetingIds: [] };
  }
}

function writeDismissedActivity(uid, data) {
  if (!uid) return;
  try {
    localStorage.setItem(`${DISMISSED_ACTIVITY_PREFIX}${uid}`, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

const SEEN_MEETINGS_PREFIX = "connectvee_seen_meetings_";

function getScheduledMeetingKey(item) {
  return String(item?.id ?? item?.roomId ?? item?.dateTime ?? "");
}

function readSeenMeetingIds(uid) {
  if (!uid) return [];
  try {
    const raw = JSON.parse(localStorage.getItem(`${SEEN_MEETINGS_PREFIX}${uid}`) || "[]");
    return Array.isArray(raw) ? raw.map(String) : [];
  } catch {
    return [];
  }
}

function writeSeenMeetingIds(uid, ids) {
  if (!uid) return;
  try {
    localStorage.setItem(`${SEEN_MEETINGS_PREFIX}${uid}`, JSON.stringify(ids));
  } catch {
    // Ignore storage errors
  }
}

const Dashboard = () => {
  const navigate = useNavigate();
  const { currentUser, userProfile, tokenReady, loading: authLoading, refreshUserProfile } = useAuth();
  const {
    theme,
    globalTheme,
    pageThemes,
    setTheme,
    setPageTheme,
    resetPageThemes,
    getThemeForPage,
  } = useTheme();
  const isLight = theme === "light";

  const [activeNav, setActiveNav] = useState("overview"); // "overview" | "meetings" | "settings"
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [settingsCategory, setSettingsCategory] = useState("profile"); // "profile" | "appearance" | "security" | "about"
  const [revealUid, setRevealUid] = useState(false);
  const [copiedUid, setCopiedUid] = useState(false);

  const [meetingId, setMeetingId] = useState("");
  const [meetingName, setMeetingName] = useState("");
  const [showProfile, setShowProfile] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [readNotificationIds, setReadNotificationIds] = useState([]);
  const [loadingNotifReads, setLoadingNotifReads] = useState(false);
  const [notifReadError, setNotifReadError] = useState("");
  const [markingNotif, setMarkingNotif] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [copiedRoomId, setCopiedRoomId] = useState("");
  const [scheduledMeetings, setScheduledMeetings] = useState([]);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [scheduleListError, setScheduleListError] = useState("");
  const [recentMeetings, setRecentMeetings] = useState([]);
  const [recentHistory, setRecentHistory] = useState([]);
  const [dismissedActivity, setDismissedActivity] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("connectvee_user") || "{}");
      return readDismissedActivity(saved?.uid);
    } catch {
      return { historyIds: [], meetingIds: [] };
    }
  });
  const [seenMeetingIds, setSeenMeetingIds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("connectvee_user") || "{}");
      return readSeenMeetingIds(saved?.uid);
    } catch {
      return [];
    }
  });
  const [activityConfirm, setActivityConfirm] = useState(null);
  const [lockerLocked, setLockerLocked] = useState(false);
  const [lockerHasPassword, setLockerHasPassword] = useState(false);
  const [unlockingLocker, setUnlockingLocker] = useState(false);
  const [lockerUnlockPassword, setLockerUnlockPassword] = useState("");
  const [showLockerUnlockPw, setShowLockerUnlockPw] = useState(false);
  const [lockerUnlockError, setLockerUnlockError] = useState("");
  const [showSetLockerPwModal, setShowSetLockerPwModal] = useState(false);
  const [setLockerPwMode, setSetLockerPwMode] = useState("lock"); // "lock" | "open"
  const [checkingOpenLocker, setCheckingOpenLocker] = useState(false);
  const [showOpenLockerPwModal, setShowOpenLockerPwModal] = useState(false);
  const [openLockerPw, setOpenLockerPw] = useState("");
  const [showOpenLockerPw, setShowOpenLockerPw] = useState(false);
  const [openLockerError, setOpenLockerError] = useState("");
  const [verifyingOpenLocker, setVerifyingOpenLocker] = useState(false);
  const [firstLockPw, setFirstLockPw] = useState("");
  const [firstLockConfirmPw, setFirstLockConfirmPw] = useState("");
  const [showFirstLockPw, setShowFirstLockPw] = useState(false);
  const [firstLockError, setFirstLockError] = useState("");
  const [savingFirstLock, setSavingFirstLock] = useState(false);
  const [secCurrentPw, setSecCurrentPw] = useState("");
  const [secNewPw, setSecNewPw] = useState("");
  const [secConfirmPw, setSecConfirmPw] = useState("");
  const [showSecCurrentPw, setShowSecCurrentPw] = useState(false);
  const [showSecNewPw, setShowSecNewPw] = useState(false);
  const [secPwError, setSecPwError] = useState("");
  const [secPwSuccess, setSecPwSuccess] = useState("");
  const [savingSecPw, setSavingSecPw] = useState(false);
  const [showResetLockerModal, setShowResetLockerModal] = useState(false);
  const [resetAccountPw, setResetAccountPw] = useState("");
  const [resetNewLockerPw, setResetNewLockerPw] = useState("");
  const [resetConfirmLockerPw, setResetConfirmLockerPw] = useState("");
  const [showResetAccountPw, setShowResetAccountPw] = useState(false);
  const [showResetNewLockerPw, setShowResetNewLockerPw] = useState(false);
  const [resetLockerError, setResetLockerError] = useState("");
  const [resetLockerSuccess, setResetLockerSuccess] = useState("");
  const [resettingLockerPw, setResettingLockerPw] = useState(false);
  const [profileNameInput, setProfileNameInput] = useState("");
  const [profileNameError, setProfileNameError] = useState("");
  const [profileNameSuccess, setProfileNameSuccess] = useState("");
  const [savingProfileName, setSavingProfileName] = useState(false);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [recentError, setRecentError] = useState("");
  const [showDeviceModal, setShowDeviceModal] = useState(false);
  const [devices, setDevices] = useState({ audio: [], video: [] });
  const [selectedAudioId, setSelectedAudioId] = useState(
    () => localStorage.getItem("connectvee_audio_device") || "",
  );
  const [selectedVideoId, setSelectedVideoId] = useState(
    () => localStorage.getItem("connectvee_video_device") || "",
  );
  const [deviceError, setDeviceError] = useState("");
  const [verifyNotice, setVerifyNotice] = useState("");
  const devicePreviewRef = useRef(null);
  const deviceStreamRef = useRef(null);
  const [currentTime, setCurrentTime] = useState(new Date());

  const [joinError, setJoinError] = useState("");
  const [createError, setCreateError] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);

  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState(null);
  const [scheduleTitle, setScheduleTitle] = useState("");
  const [scheduleDesc, setScheduleDesc] = useState("");
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleTime, setScheduleTime] = useState("12:00");
  const [scheduleDuration, setScheduleDuration] = useState("60");
  const [scheduleParticipants, setScheduleParticipants] = useState([]);
  const [scheduleEmailInput, setScheduleEmailInput] = useState("");
  const [isScheduling, setIsScheduling] = useState(false);
  const [isRetryingInvites, setIsRetryingInvites] = useState(false);
  const [scheduleError, setScheduleError] = useState("");
  const [scheduleSuccess, setScheduleSuccess] = useState(null);
  const localTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  const profileRef = useRef(null);
  const notifRef = useRef(null);

  const storedUser = JSON.parse(localStorage.getItem("connectvee_user") || "{}");
  const displayName = userProfile
    ? `${userProfile.firstName} ${userProfile.lastName}`.trim()
    : storedUser.displayName || currentUser?.displayName || "User";
  const email =
    userProfile?.email || storedUser.email || currentUser?.email || "";
  const initials =
    userProfile?.initials ||
    storedUser.initials ||
    (() => {
      const parts = displayName.trim().split(/\s+/);
      const f = parts[0]?.[0] || "";
      const l = parts.length > 1 ? parts[parts.length - 1][0] : "";
      return (f + l).toUpperCase() || "U";
    })();

  useEffect(() => {
    if (authLoading) return;
    if (!currentUser) {
      navigate("/signin", { replace: true });
      return;
    }
    if (!currentUser.emailVerified) {
      navigate("/verify-email", {
        replace: true,
        state: { email: currentUser.email, autoSent: false },
      });
      return;
    }
    const saved = JSON.parse(localStorage.getItem("connectvee_user") || "{}");
    localStorage.setItem(
      "connectvee_user",
      JSON.stringify({
        email,
        uid: currentUser.uid,
        displayName,
        initials,
        firstName: userProfile?.firstName || saved.firstName || "",
        lastName: userProfile?.lastName || saved.lastName || "",
        photoURL: userProfile?.photoURL || saved.photoURL || null,
        provider: userProfile?.provider || saved.provider || "email",
        verified: Boolean(currentUser.emailVerified),
      }),
    );
  }, [authLoading, currentUser, userProfile, navigate, email, displayName, initials]);

  const handleExpiredSession = useCallback(async () => {
    await logout().catch(() => {});
    localStorage.removeItem("connectvee_user");
    navigate("/signin", {
      replace: true,
      state: { errorMessage: "Your session expired. Please sign in again." },
    });
  }, [navigate]);

  const fetchWithAuth = useCallback(
    async (url, options = {}) => {
      if (!currentUser || !currentUser.emailVerified) {
        throw new Error("Verified ConnectVee sign-in is required.");
      }
      let token = await getValidIdToken(currentUser, false).catch(() => null);
      if (!token) {
        await handleExpiredSession();
        throw new Error("Session expired. Please sign in again.");
      }
      const makeHeaders = (t) => {
        const h = new Headers(options.headers);
        h.set("Authorization", `Bearer ${t}`);
        return h;
      };
      let res = await fetch(url, { ...options, headers: makeHeaders(token) });
      if (res.status === 401) {
        token = await getValidIdToken(currentUser, true).catch(() => null);
        if (!token) {
          await handleExpiredSession();
          throw new Error("Session expired. Please sign in again.");
        }
        res = await fetch(url, { ...options, headers: makeHeaders(token) });
        if (res.status === 401) {
          await handleExpiredSession();
          throw new Error("Session expired. Please sign in again.");
        }
      }
      return res;
    },
    [currentUser, handleExpiredSession],
  );

  const withUserParams = (url) => {
    const sep = url.includes("?") ? "&" : "?";
    const isLockerTarget = url.includes("/locker") || url.includes("/meeting/");
    const targetTheme = getThemeForPage(isLockerTarget ? "locker" : "meeting");
    const collabThemeParam = isLockerTarget
      ? ""
      : `&ctheme=${encodeURIComponent(getThemeForPage("collaboration"))}`;
    return `${url}${sep}uname=${encodeURIComponent(displayName)}&uemail=${encodeURIComponent(email)}&uinitials=${encodeURIComponent(initials)}&theme=${encodeURIComponent(targetTheme)}${collabThemeParam}`;
  };

  const fetchScheduledMeetings = useCallback(async () => {
    if (!currentUser || !currentUser.emailVerified || !tokenReady) return;
    setLoadingSchedule(true);
    setScheduleListError("");
    try {
      const res = await fetchWithAuth(buildAiBackendUrl("/api/schedule"));
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(
          "Schedule service returned an unexpected response. Verify VITE_AI_BACKEND_URL points to the AI Assistant service.",
        );
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Unable to load schedule (${res.status})`);
      }
      const data = await res.json();
      setScheduledMeetings(Array.isArray(data.meetings) ? data.meetings : []);
    } catch (err) {
      setScheduleListError(
        formatServiceError(
          err,
          "Schedule service unavailable.",
          "Could not reach the scheduling service. Verify it is running and try again.",
        ),
      );
    } finally {
      setLoadingSchedule(false);
    }
  }, [currentUser, tokenReady, fetchWithAuth]);

  const fetchRecentMeetings = useCallback(async () => {
    if (!currentUser || !currentUser.emailVerified || !tokenReady) return;
    setLoadingRecent(true);
    setRecentError("");
    try {
      const lockerStatusUrl = buildBackendUrl("/locker/status");
      const meetingsUrl = buildBackendUrl("/meetings");
      const historyUrl = buildBackendUrl("/meeting-history");
      const statusRes = await fetchWithAuth(lockerStatusUrl).catch(() => null);
      if (statusRes?.ok && (statusRes.headers.get("content-type") || "").includes("application/json")) {
        const statusData = await statusRes.json().catch(() => ({}));
        setLockerHasPassword(Boolean(statusData.has_password));
        if (statusData.locked) {
          setLockerLocked(true);
          setRecentMeetings([]);
          setRecentHistory([]);
          return;
        }
      }
      setLockerLocked(false);
      const [res, histRes] = await Promise.all([
        fetchWithAuth(meetingsUrl),
        fetchWithAuth(historyUrl).catch(() => null),
      ]);
      if (res.status === 423 || histRes?.status === 423) {
        setLockerLocked(true);
        setRecentMeetings([]);
        setRecentHistory([]);
        return;
      }
      if (!(res.headers.get("content-type") || "").includes("application/json")) {
        throw new Error(
          "Meeting backend returned an unexpected response. Verify VITE_BACKEND_URL points to the FastAPI backend.",
        );
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `Unable to load recent recordings (${res.status})`);
      }
      const data = await res.json();
      setRecentMeetings(Array.isArray(data.meetings) ? data.meetings : []);
      if (histRes?.ok) {
        const histData = await histRes.json().catch(() => ({}));
        setRecentHistory(Array.isArray(histData.history) ? histData.history : []);
      } else {
        setRecentHistory([]);
      }
    } catch (err) {
      setRecentError(
        formatServiceError(
          err,
          "Recent activity unavailable.",
          "Could not reach the meeting backend. Verify the backend server is running and retry.",
        ),
      );
    } finally {
      setLoadingRecent(false);
    }
  }, [currentUser, tokenReady, fetchWithAuth]);

  const performDashboardLock = async (password = null) => {
    const res = await fetchWithAuth(buildBackendUrl("/locker/lock"), {
      method: "POST",
      ...(password !== null
        ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ password }),
          }
        : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || "Could not lock Smart Locker.");
    setLockerHasPassword(Boolean(data.has_password));
    setLockerLocked(true);
    setLockerUnlockPassword("");
    setLockerUnlockError("");
    setRecentMeetings([]);
    setRecentHistory([]);
  };

  const handleLockLocker = async () => {
    if (!currentUser) return;
    if (!lockerHasPassword) {
      setSetLockerPwMode("lock");
      setFirstLockPw("");
      setFirstLockConfirmPw("");
      setShowFirstLockPw(false);
      setFirstLockError("");
      setShowSetLockerPwModal(true);
      return;
    }
    try {
      await performDashboardLock();
    } catch (err) {
      setRecentError(err?.message || "Could not lock Smart Locker.");
    }
  };

  const handleOpenLocker = async () => {
    if (!currentUser || checkingOpenLocker) return;
    setRecentError("");
    setCheckingOpenLocker(true);
    try {
      const statusRes = await fetchWithAuth(buildBackendUrl("/locker/status"));
      if (!(statusRes.headers.get("content-type") || "").includes("application/json")) {
        throw new Error(
          "Meeting backend returned an unexpected response. Verify VITE_BACKEND_URL points to the FastAPI backend.",
        );
      }
      const statusData = await statusRes.json().catch(() => ({}));
      if (!statusRes.ok) {
        throw new Error(statusData.detail || `Unable to check Smart Locker status (${statusRes.status})`);
      }
      const hasPassword = Boolean(statusData.has_password);
      setLockerHasPassword(hasPassword);
      setLockerLocked(Boolean(statusData.locked));
      if (!hasPassword) {
        setSetLockerPwMode("open");
        setFirstLockPw("");
        setFirstLockConfirmPw("");
        setShowFirstLockPw(false);
        setFirstLockError("");
        setShowSetLockerPwModal(true);
        return;
      }
      setOpenLockerPw("");
      setShowOpenLockerPw(false);
      setOpenLockerError("");
      setShowOpenLockerPwModal(true);
    } catch (err) {
      setRecentError(
        formatServiceError(
          err,
          "Unable to open Smart Locker.",
          "Could not verify Smart Locker password state. Please try again.",
        ),
      );
    } finally {
      setCheckingOpenLocker(false);
    }
  };

  const handleVerifyOpenLocker = async (e) => {
    e.preventDefault();
    if (!currentUser) return;
    setOpenLockerError("");
    if (!openLockerPw) {
      setOpenLockerError("Enter your Smart Locker password to open Locker.");
      return;
    }
    setVerifyingOpenLocker(true);
    try {
      const token = await getValidIdToken(currentUser, true);
      if (!token) {
        await handleExpiredSession();
        return;
      }
      const res = await fetch(buildBackendUrl("/locker/unlock"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password: openLockerPw }),
      });
      if (res.status === 401) {
        await handleExpiredSession();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOpenLockerError(data.detail || "Incorrect Smart Locker password. Please try again.");
        return;
      }
      setOpenLockerPw("");
      setOpenLockerError("");
      setLockerLocked(false);
      setLockerHasPassword(true);
      setShowOpenLockerPwModal(false);
      await openMeetingApp(`${MEETING_APP_URL}/locker`);
    } catch (err) {
      setOpenLockerError(err?.message || "Incorrect Smart Locker password. Please try again.");
    } finally {
      setVerifyingOpenLocker(false);
    }
  };

  const handleConfirmFirstLock = async (e) => {
    e.preventDefault();
    setFirstLockError("");
    if (!firstLockPw || !firstLockPw.trim()) {
      setFirstLockError("Password cannot be empty.");
      return;
    }
    if (firstLockPw.length < 6) {
      setFirstLockError("Password must be at least 6 characters.");
      return;
    }
    if (firstLockPw.length > 128) {
      setFirstLockError("Password must be 128 characters or fewer.");
      return;
    }
    if (firstLockPw !== firstLockConfirmPw) {
      setFirstLockError("Passwords do not match.");
      return;
    }
    setSavingFirstLock(true);
    try {
      if (setLockerPwMode === "open") {
        const res = await fetchWithAuth(buildBackendUrl("/locker/password"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ new_password: firstLockPw }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || "Could not set Smart Locker password.");
        if (data.locked) {
          const unlockRes = await fetchWithAuth(buildBackendUrl("/locker/unlock"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ password: firstLockPw }),
          });
          const unlockData = await unlockRes.json().catch(() => ({}));
          if (!unlockRes.ok) throw new Error(unlockData.detail || "Could not unlock Smart Locker.");
        }
        setLockerHasPassword(true);
        setLockerLocked(false);
        setFirstLockPw("");
        setFirstLockConfirmPw("");
        setShowSetLockerPwModal(false);
        await openMeetingApp(`${MEETING_APP_URL}/locker`);
        return;
      }
      await performDashboardLock(firstLockPw);
      setShowSetLockerPwModal(false);
    } catch (err) {
      setFirstLockError(
        err?.message ||
          (setLockerPwMode === "open"
            ? "Could not set Smart Locker password."
            : "Could not set password and lock."),
      );
    } finally {
      setSavingFirstLock(false);
    }
  };

  const handleUnlockLocker = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (!currentUser) return;
    setLockerUnlockError("");
    if (lockerHasPassword && !lockerUnlockPassword) {
      setLockerUnlockError("Enter your Smart Locker password to unlock.");
      return;
    }
    setUnlockingLocker(true);
    try {
      const token = await getValidIdToken(currentUser, true);
      if (!token) {
        await handleExpiredSession();
        return;
      }
      const res = await fetch(buildBackendUrl("/locker/unlock"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          ...(lockerHasPassword ? { "Content-Type": "application/json" } : {}),
        },
        ...(lockerHasPassword ? { body: JSON.stringify({ password: lockerUnlockPassword }) } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not unlock Smart Locker.");
      setLockerUnlockPassword("");
      setLockerUnlockError("");
      await fetchRecentMeetings();
    } catch (err) {
      if (lockerHasPassword) {
        setLockerUnlockError(err?.message || "Incorrect Smart Locker password.");
      } else {
        setRecentError(err?.message || "Could not unlock Smart Locker.");
      }
    } finally {
      setUnlockingLocker(false);
    }
  };

  const handleUpdateLockerPasswordInSettings = async (e) => {
    e.preventDefault();
    setSecPwError("");
    setSecPwSuccess("");
    if (lockerHasPassword && !secCurrentPw) {
      setSecPwError("Enter your current Smart Locker password.");
      return;
    }
    if (!secNewPw || !secNewPw.trim()) {
      setSecPwError("Password cannot be empty.");
      return;
    }
    if (secNewPw.length < 6) {
      setSecPwError("New password must be at least 6 characters.");
      return;
    }
    if (secNewPw.length > 128) {
      setSecPwError("New password must be 128 characters or fewer.");
      return;
    }
    if (secNewPw !== secConfirmPw) {
      setSecPwError("New passwords do not match.");
      return;
    }
    if (lockerHasPassword && secNewPw === secCurrentPw) {
      setSecPwError("New password must be different from your current password.");
      return;
    }
    setSavingSecPw(true);
    try {
      const res = await fetchWithAuth(buildBackendUrl("/locker/password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(lockerHasPassword ? { current_password: secCurrentPw } : {}),
          new_password: secNewPw,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not update Smart Locker password.");
      setLockerHasPassword(true);
      setSecCurrentPw("");
      setSecNewPw("");
      setSecConfirmPw("");
      setSecPwSuccess(data.message || "Smart Locker password updated.");
    } catch (err) {
      setSecPwError(err?.message || "Could not update Smart Locker password.");
    } finally {
      setSavingSecPw(false);
    }
  };

  const hasPasswordProvider = Boolean(
    currentUser?.providerData?.some((p) => p?.providerId === "password"),
  );
  const oauthProviderId =
    currentUser?.providerData?.find(
      (p) => p?.providerId === "google.com" || p?.providerId === "microsoft.com",
    )?.providerId || "google.com";

  const openResetLockerModal = () => {
    setResetAccountPw("");
    setResetNewLockerPw("");
    setResetConfirmLockerPw("");
    setShowResetAccountPw(false);
    setShowResetNewLockerPw(false);
    setResetLockerError("");
    setResetLockerSuccess("");
    setShowResetLockerModal(true);
  };

  useEffect(() => {
    if (!currentUser) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("lockerAction") === "reset-password") {
      params.delete("lockerAction");
      const nextSearch = params.toString();
      window.history.replaceState(
        null,
        "",
        window.location.pathname + (nextSearch ? `?${nextSearch}` : "") + window.location.hash,
      );
      openResetLockerModal();
    }
  }, [currentUser]);

  const handleResetLockerPassword = async (e) => {
    e.preventDefault();
    setResetLockerError("");
    setResetLockerSuccess("");
    if (hasPasswordProvider && !resetAccountPw) {
      setResetLockerError("Enter your main ConnectVee account password to verify your identity.");
      return;
    }
    if (!resetNewLockerPw || !resetNewLockerPw.trim()) {
      setResetLockerError("New Locker password cannot be empty.");
      return;
    }
    if (resetNewLockerPw.length < 6) {
      setResetLockerError("New Locker password must be at least 6 characters.");
      return;
    }
    if (resetNewLockerPw.length > 128) {
      setResetLockerError("New Locker password must be 128 characters or fewer.");
      return;
    }
    if (resetNewLockerPw !== resetConfirmLockerPw) {
      setResetLockerError("New Locker passwords do not match.");
      return;
    }
    setResettingLockerPw(true);
    try {
      const reauth = hasPasswordProvider
        ? await reauthenticateWithAccountPassword(resetAccountPw)
        : await reauthenticateWithOAuth(oauthProviderId);
      if (!reauth.success || !reauth.token) {
        setResetLockerError(reauth.message || "Could not verify your ConnectVee account.");
        return;
      }
      const res = await fetch(buildBackendUrl("/locker/password/reset"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${reauth.token}`,
        },
        body: JSON.stringify({ new_password: resetNewLockerPw }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Could not reset Smart Locker password.");
      }
      setLockerHasPassword(true);
      setResetAccountPw("");
      setResetNewLockerPw("");
      setResetConfirmLockerPw("");
      setLockerUnlockPassword("");
      setLockerUnlockError("");
      setResetLockerSuccess(
        data.message ||
          "Smart Locker password reset. Your existing recordings and transcripts are preserved.",
      );
    } catch (err) {
      setResetLockerError(err?.message || "Could not reset Smart Locker password.");
    } finally {
      setResettingLockerPw(false);
    }
  };

  useEffect(() => {
    if (!currentUser?.uid) return;
    const raf = requestAnimationFrame(() => {
      setDismissedActivity(readDismissedActivity(currentUser.uid));
      setSeenMeetingIds(readSeenMeetingIds(currentUser.uid));
    });
    return () => cancelAnimationFrame(raf);
  }, [currentUser?.uid]);

  const markScheduledMeetingsRead = useCallback(() => {
    if (!scheduledMeetings.length) return;
    const uid = currentUser?.uid;
    const keys = scheduledMeetings.map(getScheduledMeetingKey).filter(Boolean);
    if (!keys.length) return;
    setSeenMeetingIds((prev) => {
      const merged = Array.from(new Set([...prev, ...keys]));
      if (merged.length === prev.length) return prev;
      writeSeenMeetingIds(uid, merged);
      return merged;
    });
  }, [scheduledMeetings, currentUser?.uid]);

  useEffect(() => {
    if (activeNav !== "meetings" || !scheduledMeetings.length) return;
    const raf = requestAnimationFrame(() => {
      markScheduledMeetingsRead();
    });
    return () => cancelAnimationFrame(raf);
  }, [activeNav, scheduledMeetings, markScheduledMeetingsRead]);

  useEffect(() => {
    document.title =
      activeNav === "meetings"
        ? "ConnectVee · Meetings"
        : activeNav === "settings"
          ? "ConnectVee · Settings"
          : "ConnectVee · Dashboard";
  }, [activeNav]);

  const fetchNotificationReads = useCallback(async () => {
    if (!currentUser || !currentUser.emailVerified || !tokenReady) return;
    setLoadingNotifReads(true);
    setNotifReadError("");
    try {
      const res = await fetchWithAuth(buildBackendUrl("/notifications/reads"));
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `Could not load notifications (${res.status})`);
      }
      const data = await res.json();
      setReadNotificationIds(Array.isArray(data.read_ids) ? data.read_ids : []);
    } catch (err) {
      setNotifReadError(
        formatServiceError(
          err,
          "Could not sync notification read state.",
          "Backend unreachable — notification read state may be stale.",
        ),
      );
    } finally {
      setLoadingNotifReads(false);
    }
  }, [currentUser, tokenReady, fetchWithAuth]);

  const markNotificationsRead = useCallback(
    async (ids, { markAll = false } = {}) => {
      const cleanIds = [...new Set((ids || []).filter((id) => typeof id === "string" && id.trim()))];
      if (!cleanIds.length || !currentUser || !tokenReady) return;
      const previous = readNotificationIds;
      const merged = [...new Set([...previous, ...cleanIds])];
      setReadNotificationIds(merged);
      setNotifReadError("");
      setMarkingNotif(true);
      try {
        const endpoint = markAll ? "/notifications/read-all" : "/notifications/read";
        const res = await fetchWithAuth(buildBackendUrl(endpoint), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ notification_ids: cleanIds }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.detail || "Could not update notification status.");
        }
        const data = await res.json().catch(() => ({}));
        if (Array.isArray(data.read_ids)) {
          setReadNotificationIds(data.read_ids);
        }
      } catch (err) {
        setReadNotificationIds(previous);
        setNotifReadError(
          formatServiceError(
            err,
            "Could not save notification read state.",
            "Could not reach server to save notification state.",
          ),
        );
      } finally {
        setMarkingNotif(false);
      }
    },
    [currentUser, tokenReady, readNotificationIds, fetchWithAuth],
  );

  useEffect(() => {
    if (authLoading || !tokenReady || !currentUser?.emailVerified) return;
    fetchScheduledMeetings();
    fetchRecentMeetings();
    fetchNotificationReads();
  }, [authLoading, tokenReady, currentUser, fetchScheduledMeetings, fetchRecentMeetings, fetchNotificationReads]);

  useEffect(() => {
    if (!showDeviceModal) {
      if (deviceStreamRef.current) {
        deviceStreamRef.current.getTracks().forEach((t) => t.stop());
        deviceStreamRef.current = null;
      }
      return;
    }
    let active = true;
    setDeviceError("");
    (async () => {
      try {
        if (navigator.mediaDevices?.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: selectedAudioId ? { deviceId: { exact: selectedAudioId } } : true,
            video: selectedVideoId ? { deviceId: { exact: selectedVideoId } } : true,
          });
          if (!active) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          deviceStreamRef.current = stream;
          if (devicePreviewRef.current) {
            devicePreviewRef.current.srcObject = stream;
          }
        }
        const list = (await navigator.mediaDevices?.enumerateDevices?.()) || [];
        if (active) {
          setDevices({
            audio: list.filter((d) => d.kind === "audioinput"),
            video: list.filter((d) => d.kind === "videoinput"),
          });
        }
      } catch (err) {
        if (active) {
          setDeviceError(err?.message || "Camera or microphone permission blocked.");
        }
      }
    })();
    return () => {
      active = false;
      if (deviceStreamRef.current) {
        deviceStreamRef.current.getTracks().forEach((t) => t.stop());
        deviceStreamRef.current = null;
      }
    };
  }, [showDeviceModal, selectedAudioId, selectedVideoId]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setShowProfile(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const openMeetingApp = async (destination) => {
    if (!MEETING_APP_URL) {
      window.alert(
        "VITE_MEETING_APP_URL is not configured. Set a full http(s) URL in your deployment environment and rebuild the Portal.",
      );
      return;
    }
    const url = new URL(withUserParams(destination), window.location.href);
    const meetingOrigin = new URL(MEETING_APP_URL).origin;
    if (url.origin === meetingOrigin && isSecureTokenTarget(url)) {
      try {
        const token = await getValidIdToken(currentUser, true);
        if (token) {
          url.hash = new URLSearchParams({ locker_token: token }).toString();
        } else if (url.pathname === "/locker" || url.pathname.startsWith("/meeting/")) {
          await handleExpiredSession();
          return;
        }
      } catch {
        if (url.pathname === "/locker" || url.pathname.startsWith("/meeting/")) {
          window.alert("Could not refresh your sign-in. Sign in again to open the Locker.");
          return;
        }
      }
    }
    window.location.assign(url);
  };

  const handleCreateMeeting = async () => {
    if (!meetingName.trim()) {
      setCreateError("Please enter a meeting name.");
      return;
    }
    setCreateError("");
    setIsCreating(true);
    try {
      const res = await fetchWithAuth(buildBackendUrl("/create-room"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meeting_name: meetingName.trim(),
          host_name: displayName || "Host",
          require_auth: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.room_id) {
        throw new Error(data.detail || `Meeting creation failed (${res.status}).`);
      }
      const nameToUse = meetingName.trim();
      setShowCreateModal(false);
      setMeetingName("");
      await openMeetingApp(
        buildMeetingAppUrl(
          `/meeting?meetingName=${encodeURIComponent(nameToUse)}&name=${encodeURIComponent(nameToUse)}&room=${data.room_id}&host=true`,
        ),
      );
    } catch (err) {
      console.error(err);
      setCreateError(
        formatServiceError(
          err,
          "Could not create an authenticated meeting. Please sign in again or check the server.",
          "Could not reach the meeting backend. Verify the backend server is running and try again.",
        ),
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleJoinMeeting = async () => {
    const trimmed = meetingId.trim();
    if (!trimmed) {
      setJoinError("Please enter a meeting code or link.");
      return;
    }
    setJoinError("");
    let roomId = trimmed;
    let inviteParam = "";
    let meetingNameParam = "";
    if (trimmed.includes("/join/")) {
      roomId = trimmed.split("/join/").pop().split("?")[0].split("#")[0];
      try {
        const parsed = new URL(trimmed, window.location.origin);
        inviteParam = parsed.searchParams.get("invite") || "";
        meetingNameParam = parsed.searchParams.get("meetingName") || parsed.searchParams.get("name") || "";
      } catch { /* ignore */ }
    } else if (trimmed.includes("/lobby/")) {
      roomId = trimmed.split("/lobby/").pop().split("?")[0].split("#")[0];
      try {
        const parsed = new URL(trimmed, window.location.origin);
        inviteParam = parsed.searchParams.get("invite") || "";
        meetingNameParam = parsed.searchParams.get("meetingName") || parsed.searchParams.get("name") || "";
      } catch { /* ignore */ }
    } else if (trimmed.includes("room=")) {
      try {
        const parsed = new URL(trimmed, window.location.origin);
        roomId = parsed.searchParams.get("room") || roomId;
        inviteParam = parsed.searchParams.get("invite") || "";
        meetingNameParam = parsed.searchParams.get("meetingName") || parsed.searchParams.get("name") || "";
      } catch {
        // fallback to trimmed string
      }
    }
    roomId = roomId.trim();
    if (!roomId || !/^[a-zA-Z0-9_-]{4,64}$/.test(roomId)) {
      setJoinError("Invalid meeting code format. Check the code or link and try again.");
      return;
    }

    setIsJoining(true);
    try {
      const lookupQuery = inviteParam ? `?invite=${encodeURIComponent(inviteParam)}` : "";
      const res = await fetch(buildBackendUrl(`/room/${encodeURIComponent(roomId)}${lookupQuery}`));
      if (!res.ok) {
        throw new Error(`Meeting lookup failed (${res.status}).`);
      }
      const data = await res.json();
      if (data.exists) {
        setShowJoinModal(false);
        setMeetingId("");
        const lobbyParams = new URLSearchParams();
        if (inviteParam) lobbyParams.set("invite", inviteParam);
        if (meetingNameParam) lobbyParams.set("meetingName", meetingNameParam);
        const lobbyQs = lobbyParams.toString();
        await openMeetingApp(buildMeetingAppUrl(`/lobby/${encodeURIComponent(roomId)}${lobbyQs ? `?${lobbyQs}` : ""}`));
      } else {
        setJoinError("Meeting not found or has already ended. Check the code and try again.");
      }
    } catch (err) {
      setJoinError(
        formatServiceError(
          err,
          "Could not reach the meeting server. Verify backend status and retry.",
          "Could not reach the meeting server. Verify backend status and retry.",
        ),
      );
    } finally {
      setIsJoining(false);
    }
  };

  const openScheduleModal = (existing = null) => {
    const refDate = existing?.dateTime ? new Date(existing.dateTime) : new Date();
    if (!existing) refDate.setHours(refDate.getHours() + 1, 0, 0, 0);
    const yyyy = refDate.getFullYear();
    const mm = String(refDate.getMonth() + 1).padStart(2, "0");
    const dd = String(refDate.getDate()).padStart(2, "0");
    const hh = String(refDate.getHours()).padStart(2, "0");
    const min = String(refDate.getMinutes()).padStart(2, "0");
    setEditingScheduleId(existing?.id || null);
    setScheduleDate(`${yyyy}-${mm}-${dd}`);
    setScheduleTime(`${hh}:${min}`);
    setScheduleDuration(String(existing?.durationMinutes || 60));
    setScheduleTitle(existing?.title || "");
    setScheduleDesc(existing?.description || "");
    setScheduleParticipants(Array.isArray(existing?.participants) ? existing.participants : []);
    setScheduleEmailInput("");
    setScheduleError("");
    setScheduleSuccess(null);
    setShowScheduleModal(true);
  };

  const addScheduleParticipant = () => {
    const trimmed = scheduleEmailInput.trim().toLowerCase();
    if (!trimmed) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setScheduleError("Please enter a valid email address.");
      return;
    }
    if (scheduleParticipants.includes(trimmed)) {
      setScheduleError("This email has already been added.");
      return;
    }
    setScheduleParticipants((prev) => [...prev, trimmed]);
    setScheduleEmailInput("");
    setScheduleError("");
  };

  const removeScheduleParticipant = (emailToRemove) => {
    setScheduleParticipants((prev) => prev.filter((e) => e !== emailToRemove));
  };

  const handleScheduleMeeting = async () => {
    if (!scheduleTitle.trim()) {
      setScheduleError("Please enter a meeting title.");
      return;
    }
    if (!scheduleDate) {
      setScheduleError("Please select a date.");
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(scheduleTime)) {
      setScheduleError("Please enter a valid start time.");
      return;
    }
    const parsedDate = new Date(`${scheduleDate}T${scheduleTime}`);
    if (Number.isNaN(parsedDate.getTime())) {
      setScheduleError("Invalid date or time selected.");
      return;
    }
    if (!editingScheduleId && parsedDate.getTime() < Date.now() - 60000) {
      setScheduleError("Please choose a future date and start time.");
      return;
    }

    setScheduleError("");
    setIsScheduling(true);
    try {
      const url = editingScheduleId
        ? buildAiBackendUrl(`/api/schedule/${encodeURIComponent(editingScheduleId)}`)
        : buildAiBackendUrl("/api/schedule");
      const method = editingScheduleId ? "PATCH" : "POST";
      const res = await fetchWithAuth(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: scheduleTitle.trim(),
          description: scheduleDesc.trim(),
          dateTime: parsedDate.toISOString(),
          durationMinutes: Number(scheduleDuration) || 60,
          timeZone: localTimeZone,
          participants: scheduleParticipants,
          organizer: { name: displayName, email },
          loginUrl: window.location.origin,
          meetingUrl: MEETING_APP_URL,
        }),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error("Scheduler service is currently unavailable.");
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to schedule meeting.");
      setScheduleSuccess({
        ...data,
        roomId: data.roomId || data.meeting?.roomId,
        joinUrl: data.joinUrl || data.meeting?.joinUrl,
        isUpdate: Boolean(editingScheduleId),
      });
      setEditingScheduleId(null);
      fetchScheduledMeetings();
    } catch (err) {
      console.error(err);
      setScheduleError(err.message || "Failed to schedule meeting.");
    } finally {
      setIsScheduling(false);
    }
  };

  const handleRetryInvites = async (scheduleId, failedEmails = null) => {
    if (!currentUser || !scheduleId) return;
    setIsRetryingInvites(true);
    try {
      const res = await fetchWithAuth(
        buildAiBackendUrl(`/api/schedule/${encodeURIComponent(scheduleId)}/retry-invites`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ emails: failedEmails }),
        },
      );
      if (!(res.headers.get("content-type") || "").includes("application/json")) return;
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.emailResults)) {
        setScheduleSuccess((prev) =>
          prev
            ? {
                ...prev,
                emailResults: data.emailResults,
                previewUrls: data.previewUrls || prev.previewUrls,
                emailMode: data.emailMode || prev.emailMode,
              }
            : prev,
        );
        fetchScheduledMeetings();
      }
    } finally {
      setIsRetryingInvites(false);
    }
  };

  const handleDeleteScheduled = async (id) => {
    if (!currentUser) return;
    try {
      const res = await fetchWithAuth(
        buildAiBackendUrl(`/api/schedule/${encodeURIComponent(id)}`),
        {
          method: "DELETE",
        },
      );
      if (res.ok) {
        setScheduledMeetings((prev) => prev.filter((item) => item.id !== id));
      }
    } catch {
      // Ignore transient cancel failure
    }
  };

  const handleLogout = async () => {
    try {
      const token = await currentUser?.getIdToken().catch(() => null);
      if (token && BACKEND_URL) {
        await fetch(buildBackendUrl("/locker/lock"), {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
    } catch { /* best-effort lock on signout */ }
    await logout();
    localStorage.removeItem("connectvee_user");
    setReadNotificationIds([]);
    setShowNotifications(false);
    navigate("/", { replace: true });
  };

  const handleSaveDisplayName = async (e) => {
    e.preventDefault();
    setProfileNameError("");
    setProfileNameSuccess("");
    const check = validateDisplayName(profileNameInput);
    if (!check.valid) {
      setProfileNameError(check.message);
      return;
    }
    if (check.value === displayName) {
      setProfileNameSuccess("Your display name is already up to date.");
      return;
    }
    setSavingProfileName(true);
    try {
      const result = await updateUserDisplayName(check.value, currentUser);
      if (!result.success) {
        setProfileNameError(result.message || "Could not update display name.");
        return;
      }
      refreshUserProfile(result.user);
      setProfileNameInput(result.displayName);
      setProfileNameSuccess(result.message || "Display name updated.");
    } finally {
      setSavingProfileName(false);
    }
  };

  useEffect(() => {
    if (showAccountModal) {
      setProfileNameInput(displayName);
      setProfileNameError("");
      setProfileNameSuccess("");
    }
    // Reset only when opening the modal so saving a new name keeps the success notice visible.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showAccountModal]);

  const copyText = (val, kind) => {
    navigator.clipboard.writeText(val).then(() => {
      setCopiedRoomId(kind);
      setTimeout(() => setCopiedRoomId(""), 2000);
    });
  };

  const firstName =
    userProfile?.firstName || storedUser.firstName || displayName.split(" ")[0];

  const formatDateOnly = (dateStr) => formatLocalDateOnly(dateStr, localTimeZone);

  const formatTimeOnly = (dateStr) => formatLocalTimeOnly(dateStr, localTimeZone);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredScheduled = scheduledMeetings.filter(
    (item) =>
      !normalizedQuery ||
      item.title?.toLowerCase().includes(normalizedQuery) ||
      item.roomId?.toLowerCase().includes(normalizedQuery),
  );
  const visibleScheduled = filteredScheduled.filter(
    (item) => !getMeetingStatus(item.dateTime, currentTime, item.durationMinutes).expired,
  );
  const expiredScheduled = filteredScheduled.filter(
    (item) => getMeetingStatus(item.dateTime, currentTime, item.durationMinutes).expired,
  );
  const dismissedHistorySet = new Set(dismissedActivity.historyIds);
  const dismissedMeetingSet = new Set(dismissedActivity.meetingIds);
  const visibleHistory = recentHistory
    .filter((h) => !dismissedHistorySet.has(String(h.history_id)))
    .filter((h) => !normalizedQuery || h.meeting_name?.toLowerCase().includes(normalizedQuery))
    .slice(0, 4);
  const visibleRecent = recentMeetings
    .filter((item) => !dismissedMeetingSet.has(String(item.meeting_id)))
    .filter(
      (item) =>
        !normalizedQuery ||
        item.meeting_name?.toLowerCase().includes(normalizedQuery) ||
        item.meeting_id?.toLowerCase().includes(normalizedQuery),
    )
    .slice(0, 6);

  const handleConfirmActivityRemoval = () => {
    if (!activityConfirm) return;
    const uid = currentUser?.uid || storedUser?.uid;
    if (activityConfirm.mode === "single") {
      setDismissedActivity((prev) => {
        const next =
          activityConfirm.itemType === "history"
            ? {
                ...prev,
                historyIds: Array.from(new Set([...prev.historyIds, String(activityConfirm.id)])),
              }
            : {
                ...prev,
                meetingIds: Array.from(new Set([...prev.meetingIds, String(activityConfirm.id)])),
              };
        writeDismissedActivity(uid, next);
        return next;
      });
    } else if (activityConfirm.mode === "clearAll") {
      setDismissedActivity((prev) => {
        const next = {
          historyIds: Array.from(
            new Set([...prev.historyIds, ...recentHistory.map((h) => String(h.history_id))]),
          ),
          meetingIds: Array.from(
            new Set([...prev.meetingIds, ...recentMeetings.map((m) => String(m.meeting_id))]),
          ),
        };
        writeDismissedActivity(uid, next);
        return next;
      });
    }
    setActivityConfirm(null);
  };

  const rawNotificationItems = [
    ...(currentUser && !currentUser.emailVerified
      ? [
          {
            id: "verify-email",
            title: "Email verification pending",
            detail: `Verify ${email} to secure your account.`,
          },
        ]
      : []),
    ...scheduledMeetings.slice(0, 6).map((s) => ({
      id: `sched-${s.id}`,
      title: `Scheduled: ${s.title}`,
      detail: `${formatDateOnly(s.dateTime)} · ${formatTimeOnly(s.dateTime)} · ${s.roomId}`,
    })),
  ];
  const seenNotifItemIds = new Set();
  const readNotifSet = new Set(readNotificationIds);
  const notificationItems = rawNotificationItems
    .filter((item) => {
      if (!item?.id || seenNotifItemIds.has(item.id)) return false;
      seenNotifItemIds.add(item.id);
      return true;
    })
    .map((item) => ({
      ...item,
      isRead: readNotifSet.has(item.id),
    }));
  const unreadNotificationsCount = notificationItems.filter((n) => !n.isRead).length;

  const seenMeetingSet = new Set(seenMeetingIds);
  const unreadMeetingsCount =
    activeNav === "meetings"
      ? 0
      : scheduledMeetings.filter((s) => {
          const key = getScheduledMeetingKey(s);
          return key && !seenMeetingSet.has(key);
        }).length;

  const workspaceItems = [
    {
      id: "overview",
      label: "Overview",
      icon: LuLayoutDashboard,
      active: activeNav === "overview",
      onClick: () => {
        setActiveNav("overview");
        setMobileSidebarOpen(false);
      },
    },
    {
      id: "meetings",
      label: "Meetings",
      icon: LuCalendar,
      active: activeNav === "meetings",
      badge: unreadMeetingsCount > 0 ? unreadMeetingsCount : null,
      onClick: () => {
        markScheduledMeetingsRead();
        setActiveNav("meetings");
        setMobileSidebarOpen(false);
      },
    },
    {
      id: "schedule",
      label: "Schedule",
      icon: LuCalendarPlus,
      onClick: () => {
        openScheduleModal();
        setMobileSidebarOpen(false);
      },
    },
    {
      id: "locker",
      label: "Smart Locker",
      icon: LuFolderLock,
      onClick: () => openMeetingApp(`${MEETING_APP_URL}/locker`),
    },
  ];

  const preferenceItems = [
    {
      id: "settings",
      label: "Settings",
      icon: LuSettings,
      active: activeNav === "settings",
      onClick: () => {
        setSettingsCategory("profile");
        setActiveNav("settings");
        setMobileSidebarOpen(false);
      },
    },
    {
      id: "support",
      label: "Help & Support",
      icon: LuCircleHelp,
      onClick: () => navigate("/#feedback"),
    },
  ];

  const renderSidebarNavGroup = (title, items, collapsed) => (
    <div>
      {!collapsed && (
        <p className="px-3 mb-2 cv-dash-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--dash-subtle)]">
          {title}
        </p>
      )}
      <nav aria-label={`${title} navigation`} className="space-y-1">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center ${
                collapsed ? "justify-center px-2" : "justify-between px-3"
              } gap-2.5 py-2.5 rounded-xl text-[13px] font-medium transition-colors cursor-pointer ${
                item.active
                  ? "bg-[var(--dash-accent-soft)] text-[var(--dash-accent)] font-semibold border border-[var(--dash-border-strong)]"
                  : "text-[var(--dash-muted)] hover:bg-[var(--dash-surface-hover)] hover:text-[var(--dash-ink)] border border-transparent"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && item.badge != null && (
                <span className="px-2 py-0.5 rounded-full cv-dash-mono text-[10px] font-semibold bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)]">
                  {item.badge}
                </span>
              )}
              {!collapsed && item.external && (
                <LuExternalLink className="w-3.5 h-3.5 opacity-60 shrink-0" />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );

  const renderSidebarContent = (collapsed = false) => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--dash-border)] shrink-0">
        <button
          type="button"
          onClick={() => {
            setActiveNav("overview");
            setMobileSidebarOpen(false);
            navigate("/dashboard");
          }}
          className="cursor-pointer bg-transparent border-0 p-0 flex items-center"
          aria-label="ConnectVee Dashboard"
        >
          {collapsed ? (
            <span
              className={`inline-flex items-center justify-center w-8 h-8 rounded-full border ${
                !isLight
                  ? "bg-[#0f1722] border-[#7dd3fc]/40 text-[#7dd3fc]"
                  : "bg-[#0a0f14] border-white/25 text-[#6ce5ff]"
              }`}
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="w-[56%] h-[56%]">
                <circle cx="9.2" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.9" />
                <circle cx="14.8" cy="12" r="4.5" stroke="#ffffff" strokeOpacity="0.88" strokeWidth="1.9" />
                <circle cx="12" cy="12" r="1.4" fill="currentColor" />
              </svg>
            </span>
          ) : (
            <ConnectVeeEmblem darkSurface={!isLight} size={30} />
          )}
        </button>

        {/* Desktop collapse button */}
        <button
          type="button"
          onClick={() => setSidebarCollapsed((c) => !c)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="hidden lg:inline-flex p-1.5 rounded-lg text-[var(--dash-muted)] hover:text-[var(--dash-ink)] hover:bg-[var(--dash-surface-hover)] cursor-pointer transition-colors"
        >
          {collapsed ? (
            <LuPanelLeftOpen className="w-4 h-4" />
          ) : (
            <LuPanelLeftClose className="w-4 h-4" />
          )}
        </button>

        {/* Mobile close button */}
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-[var(--dash-muted)] hover:bg-[var(--dash-surface-hover)] cursor-pointer"
        >
          <LuX className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3.5 flex-1 overflow-y-auto space-y-5">
        {renderSidebarNavGroup("WORKSPACE", workspaceItems, collapsed)}
        <div className="border-t border-[var(--dash-border)] pt-4">
          {renderSidebarNavGroup("PREFERENCES", preferenceItems, collapsed)}
        </div>
      </div>

      <div className="p-3.5 border-t border-[var(--dash-border)]">
        <button
          type="button"
          onClick={handleLogout}
          title={collapsed ? "Sign Out" : undefined}
          className={`w-full flex items-center ${
            collapsed ? "justify-center" : ""
          } gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-medium text-[var(--dash-danger)] hover:bg-[var(--dash-danger-soft)] transition-colors cursor-pointer`}
        >
          <LuLogOut className="w-4 h-4 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div
      data-dash-theme={theme}
      className="cv-dash-shell min-h-screen flex bg-[var(--dash-bg)] text-[var(--dash-ink)] transition-colors duration-300"
    >
      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-[var(--dash-border)] sticky top-0 h-screen backdrop-blur-xl transition-all duration-250 ${
          sidebarCollapsed ? "w-[74px]" : "w-64"
        }`}
        style={{ background: "var(--dash-sidebar)" }}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileSidebarOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#04070b]/65 backdrop-blur-xs flex"
          onClick={() => setMobileSidebarOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-72 max-w-[85vw] h-full border-r border-[var(--dash-border)] backdrop-blur-xl"
            style={{ background: "var(--dash-sidebar)" }}
          >
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Header */}
        <header
          className="sticky top-0 z-40 h-16 border-b border-[var(--dash-border)] backdrop-blur-xl px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4"
          style={{ background: "var(--dash-header)" }}
        >
          {/* Left: Breadcrumb / Current View Title */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-xl border border-[var(--dash-border)] bg-[var(--dash-surface)] hover:bg-[var(--dash-surface-hover)] cursor-pointer"
            >
              <LuMenu className="w-4 h-4" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="cv-dash-mono text-[10px] uppercase tracking-[0.12em] text-[var(--dash-accent)] hidden sm:inline">
                  Workspace
                </span>
                <span className="text-[var(--dash-subtle)] hidden sm:inline">/</span>
                <span className="cv-dash-display text-[17px] font-medium tracking-[-0.02em] truncate">
                  {activeNav === "meetings"
                    ? "Meetings & Schedule"
                    : activeNav === "settings"
                      ? "Settings"
                      : "Overview"}
                </span>
              </div>
              <p className="hidden md:block text-[11.5px] text-[var(--dash-muted)] truncate">
                {activeNav === "meetings"
                  ? "Manage scheduled rooms and launch upcoming sessions."
                  : activeNav === "settings"
                    ? "Profile identity, page-wise appearance, and Smart Locker privacy."
                    : "Instant rooms, upcoming schedule, and Smart Locker activity."}
              </p>
            </div>
          </div>

          {/* Right: Search, Notifications, Theme Toggle, Profile Dropdown */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div className="relative hidden sm:block w-52 md:w-64">
              <LuSearch className="w-3.5 h-3.5 text-[var(--dash-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search meetings or codes..."
                aria-label="Search meetings"
                className="cv-dash-input h-9 pl-9 pr-3 text-xs"
              />
            </div>

            {/* Notifications Popover */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setShowNotifications((p) => !p)}
                aria-label={
                  unreadNotificationsCount > 0
                    ? `Notifications (${unreadNotificationsCount} unread)`
                    : "Notifications"
                }
                className="relative w-9 h-9 rounded-full border border-[var(--dash-border)] bg-[var(--dash-surface)] hover:bg-[var(--dash-surface-hover)] text-[var(--dash-muted)] hover:text-[var(--dash-ink)] flex items-center justify-center cursor-pointer transition-colors"
              >
                <LuBell className="w-4 h-4" />
                {unreadNotificationsCount > 0 && (
                  <span className={`absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--dash-accent)] cv-dash-mono text-[9px] font-bold flex items-center justify-center leading-none ${isLight ? "text-white" : "text-[#04070b]"}`}>
                    {unreadNotificationsCount > 9 ? "9+" : unreadNotificationsCount}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div
                  className="absolute right-0 top-full mt-2 w-72 sm:w-80 rounded-2xl border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] p-4 z-50 space-y-3"
                  style={{ boxShadow: "var(--dash-shadow-lg)" }}
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--dash-border)]">
                    <div className="flex items-center gap-2">
                      <span className="cv-dash-mono text-[10.5px] uppercase tracking-[0.1em] font-semibold">
                        Notifications
                      </span>
                      <span className="cv-dash-mono text-[10px] px-2 py-0.5 rounded-full bg-[var(--dash-surface-subtle)] text-[var(--dash-muted)]">
                        {unreadNotificationsCount} unread
                      </span>
                    </div>
                    {unreadNotificationsCount > 0 && (
                      <button
                        type="button"
                        disabled={markingNotif}
                        onClick={() =>
                          void markNotificationsRead(
                            notificationItems.filter((n) => !n.isRead).map((n) => n.id),
                            { markAll: true },
                          )
                        }
                        className="text-[10.5px] font-medium text-[var(--dash-accent)] hover:underline cursor-pointer disabled:opacity-50"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  {notifReadError && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-400">
                      <span className="truncate">{notifReadError}</span>
                      <button
                        type="button"
                        onClick={() => void fetchNotificationReads()}
                        className="underline shrink-0 cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  {loadingNotifReads && notificationItems.length === 0 ? (
                    <p className="py-5 text-center text-xs text-[var(--dash-muted)]">
                      Loading notifications...
                    </p>
                  ) : notificationItems.length === 0 ? (
                    <p className="py-5 text-center text-xs text-[var(--dash-muted)]">
                      You have no new notifications.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto cv-dash-scroll">
                      {notificationItems.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (!n.isRead) void markNotificationsRead([n.id]);
                          }}
                          className={`w-full text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                            n.isRead
                              ? "border-[var(--dash-border)] bg-transparent opacity-65 hover:opacity-90"
                              : "border-[var(--dash-border-strong)] bg-[var(--dash-accent-soft)] hover:bg-[var(--dash-surface-hover)]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--dash-ink)] truncate">
                              {n.title}
                            </span>
                            {!n.isRead && (
                              <span
                                aria-label="Unread"
                                className="w-2 h-2 rounded-full bg-[var(--dash-accent)] shrink-0"
                              />
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--dash-muted)] mt-0.5">{n.detail}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setShowProfile((p) => !p)}
                aria-label="Account menu"
                className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full border border-[var(--dash-border)] bg-[var(--dash-surface)] hover:bg-[var(--dash-surface-hover)] cursor-pointer transition-colors"
              >
                <span className="w-7 h-7 rounded-full bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)] text-[11px] font-bold flex items-center justify-center">
                  {initials}
                </span>
                <span className="hidden md:inline text-xs font-medium max-w-[110px] truncate">
                  {firstName}
                </span>
                <LuChevronDown className="w-3.5 h-3.5 text-[var(--dash-muted)]" />
              </button>

              {showProfile && (
                <div
                  className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] p-3 z-50"
                  style={{ boxShadow: "var(--dash-shadow-lg)" }}
                >
                  <div className="flex items-center gap-3 pb-3 mb-2 border-b border-[var(--dash-border)]">
                    <div className="w-10 h-10 rounded-full bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)] text-xs font-bold flex items-center justify-center shrink-0">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{displayName}</div>
                      <div className="text-xs text-[var(--dash-muted)] truncate">{email}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfile(false);
                      setSettingsCategory("profile");
                      setActiveNav("settings");
                    }}
                    className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer"
                  >
                    <LuUser className="w-3.5 h-3.5 text-[var(--dash-muted)]" />
                    <span>My Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfile(false);
                      setSettingsCategory("appearance");
                      setActiveNav("settings");
                    }}
                    className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer"
                  >
                    <LuSettings className="w-3.5 h-3.5 text-[var(--dash-muted)]" />
                    <span>Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfile(false);
                      setShowDeviceModal(true);
                    }}
                    className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer"
                  >
                    <LuSlidersHorizontal className="w-3.5 h-3.5 text-[var(--dash-muted)]" />
                    <span>Audio &amp; Video Check</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfile(false);
                      navigate("/#feedback");
                    }}
                    className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer mb-1"
                  >
                    <LuCircleHelp className="w-3.5 h-3.5 text-[var(--dash-muted)]" />
                    <span>Help &amp; Support</span>
                  </button>
                  <div className="border-t border-[var(--dash-border)] pt-1.5">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl text-xs font-medium text-[var(--dash-danger)] hover:bg-[var(--dash-danger-soft)] cursor-pointer"
                    >
                      <LuLogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace Content */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {/* Mobile Search Input */}
          <div className="sm:hidden relative">
            <LuSearch className="w-3.5 h-3.5 text-[var(--dash-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search meetings or room codes..."
              aria-label="Search meetings"
              className="cv-dash-input h-10 pl-9 pr-3 text-xs"
            />
          </div>

          {/* Compact Personalized Welcome Section */}
          <section className="cv-dash-card rounded-[24px] px-6 py-5 sm:px-7 sm:py-6 flex items-center justify-between gap-6 relative overflow-hidden">
            <div className="relative z-10 space-y-1">
              <h1 className="cv-dash-display text-[26px] sm:text-[32px] font-medium tracking-[-0.03em] leading-[1.12]">
                Welcome back, {firstName}!
              </h1>
              <p className="text-[13.5px] sm:text-[14.5px] text-[var(--dash-muted)]">
                Ready to connect with your team?
              </p>
            </div>

            {/* Interactive 3D ConnectVee Infinity Emblem */}
            <DashboardInfinityBadge isLight={isLight} />
          </section>

          {/* Email Verification Banner if Unverified */}
          {currentUser && !currentUser.emailVerified && (
            <div className="rounded-2xl border border-[var(--dash-warning)]/30 bg-[var(--dash-warning-soft)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span>
                Your email <strong>{email}</strong> is not verified yet. {verifyNotice}
              </span>
              <button
                type="button"
                onClick={async () => {
                  const result = await resendVerificationEmail(currentUser);
                  setVerifyNotice(result.message || "Could not send email right now.");
                }}
                className="px-3.5 py-1.5 rounded-full border border-[var(--dash-warning)]/40 bg-[var(--dash-surface)] font-semibold text-[var(--dash-ink)] hover:bg-[var(--dash-surface-hover)] cursor-pointer"
              >
                Resend Verification
              </button>
            </div>
          )}

          {/* Three Primary Quick Actions (Immediately Visible on Overview) */}
          {activeNav === "overview" && (
            <section aria-label="Quick Actions" className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() => {
                  setCreateError("");
                  setShowCreateModal(true);
                }}
                className="cv-dash-action-card text-left rounded-[22px] p-5 flex items-start gap-4 cursor-pointer group"
              >
                <div className="w-11 h-11 rounded-2xl bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                  <LuVideo className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="cv-dash-display text-[17px] font-semibold tracking-[-0.015em] group-hover:text-[var(--dash-accent)] transition-colors">
                    New Meeting
                  </h2>
                  <p className="text-[13px] text-[var(--dash-muted)] leading-snug">
                    Start an instant meeting.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setJoinError("");
                  setShowJoinModal(true);
                }}
                className="cv-dash-action-card text-left rounded-[22px] p-5 flex items-start gap-4 cursor-pointer group"
              >
                <div className="w-11 h-11 rounded-2xl bg-[var(--dash-accent-soft)] text-[var(--dash-accent)] border border-[var(--dash-border-strong)] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                  <LuLogIn className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="cv-dash-display text-[17px] font-semibold tracking-[-0.015em] group-hover:text-[var(--dash-accent)] transition-colors">
                    Join Meeting
                  </h2>
                  <p className="text-[13px] text-[var(--dash-muted)] leading-snug">
                    Enter a meeting link or code.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={openScheduleModal}
                className="cv-dash-action-card text-left rounded-[22px] p-5 flex items-start gap-4 cursor-pointer group"
              >
                <div className="w-11 h-11 rounded-2xl bg-[var(--dash-surface-subtle)] text-[var(--dash-ink)] border border-[var(--dash-border)] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                  <LuCalendarPlus className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="cv-dash-display text-[17px] font-semibold tracking-[-0.015em] group-hover:text-[var(--dash-accent)] transition-colors">
                    Schedule Meeting
                  </h2>
                  <p className="text-[13px] text-[var(--dash-muted)] leading-snug">
                    Plan your next meeting.
                  </p>
                </div>
              </button>
            </section>
          )}

          {/* Full-Size Settings Workspace View */}
          {activeNav === "settings" && (
            <section
              aria-label="Settings"
              className="cv-dash-card rounded-[24px] p-5 sm:p-6 lg:p-7 min-h-[calc(100vh-140px)] flex flex-col lg:flex-row gap-6"
            >
              {/* Settings Category Navigation */}
              <nav
                aria-label="Settings categories"
                className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible pb-2 lg:pb-0 lg:w-56 xl:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--dash-border)] lg:pr-5"
              >
                {[
                  { id: "profile", label: "Profile", icon: LuUser },
                  { id: "appearance", label: "Appearance", icon: isLight ? LuSun : LuMoon },
                  { id: "security", label: "Privacy & Security", icon: LuShieldCheck },
                  { id: "about", label: "About", icon: LuCircleHelp },
                ].map((cat) => {
                  const Icon = cat.icon;
                  const active = settingsCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSettingsCategory(cat.id);
                        setSecPwError("");
                        setSecPwSuccess("");
                      }}
                      className={`inline-flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        active
                          ? "bg-[var(--dash-accent-soft)] text-[var(--dash-accent)] border border-[var(--dash-border-strong)]"
                          : "text-[var(--dash-muted)] hover:text-[var(--dash-ink)] hover:bg-[var(--dash-surface-hover)] border border-transparent"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Settings Content Area */}
              <div className="flex-1 min-w-0 max-w-4xl space-y-6">
                {settingsCategory === "profile" && (
                  <div className="space-y-5">
                    <div>
                      <h2 className="cv-dash-display text-2xl font-medium">Profile</h2>
                      <p className="text-xs sm:text-sm text-[var(--dash-muted)] mt-1">
                        Manage how your name appears across Portal, Meeting rooms, and Smart Locker.
                      </p>
                    </div>

                    <div className="flex items-center gap-4 p-4 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)]">
                      <div className="w-14 h-14 rounded-full bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)] text-base font-bold flex items-center justify-center shrink-0">
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <div className="text-base font-semibold truncate">{displayName}</div>
                        <div className="text-xs text-[var(--dash-muted)] truncate">{email}</div>
                      </div>
                    </div>

                    <form
                      onSubmit={handleSaveDisplayName}
                      className="p-4 sm:p-5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] space-y-3"
                    >
                      <label
                        htmlFor="cv-settings-display-name"
                        className="block cv-dash-mono text-[10px] uppercase tracking-wider text-[var(--dash-muted)]"
                      >
                        Display Name
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                          id="cv-settings-display-name"
                          type="text"
                          value={profileNameInput}
                          maxLength={50}
                          onChange={(e) => {
                            setProfileNameInput(e.target.value);
                            if (profileNameError) setProfileNameError("");
                            if (profileNameSuccess) setProfileNameSuccess("");
                          }}
                          placeholder="Enter your display name"
                          className="cv-dash-input flex-1 px-3.5 py-2.5 text-sm"
                        />
                        <button
                          type="submit"
                          disabled={savingProfileName}
                          className="cv-dash-primary-btn px-5 py-2.5 text-xs shrink-0"
                        >
                          {savingProfileName ? "Saving..." : "Save Name"}
                        </button>
                      </div>
                      <p className="text-xs text-[var(--dash-subtle)]">
                        Your account email, authentication identity, meeting ownership, and recordings remain unchanged.
                      </p>
                      {profileNameError && (
                        <p role="alert" className="text-xs font-medium text-[var(--dash-danger)]">
                          {profileNameError}
                        </p>
                      )}
                      {profileNameSuccess && (
                        <p role="status" className="text-xs font-medium text-[var(--dash-success)]">
                          {profileNameSuccess}
                        </p>
                      )}
                    </form>

                    <div className="grid sm:grid-cols-2 gap-4">
                      <div className="p-4 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)]">
                        <div className="cv-dash-mono text-[10px] uppercase tracking-wider text-[var(--dash-subtle)] mb-1">
                          Sign-In Provider
                        </div>
                        <div className="text-sm font-semibold capitalize">
                          {storedUser.provider || "Firebase Auth"}
                        </div>
                      </div>
                      <div className="p-4 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)]">
                        <div className="cv-dash-mono text-[10px] uppercase tracking-wider text-[var(--dash-subtle)] mb-1">
                          Email Verification
                        </div>
                        <div
                          className={`text-sm font-semibold ${
                            currentUser?.emailVerified
                              ? "text-[var(--dash-success)]"
                              : "text-[var(--dash-warning)]"
                          }`}
                        >
                          {currentUser?.emailVerified ? "Verified" : "Unverified"}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {settingsCategory === "appearance" && (
                  <div className="space-y-6">
                    <div>
                      <h2 className="cv-dash-display text-2xl font-medium">Appearance</h2>
                      <p className="text-xs sm:text-sm text-[var(--dash-muted)] mt-1">
                        Dark Mode is enabled by default for new users. Customize global or page-wise themes independently.
                      </p>
                    </div>

                    {/* Global Default Theme */}
                    <div className="p-4 sm:p-5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-semibold">Global Default Theme</div>
                        <div className="text-xs text-[var(--dash-muted)] mt-0.5">
                          Used for any page without an explicit page-wise preference.
                        </div>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        {["dark", "light"].map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setTheme(mode)}
                            className={`px-4 py-2 rounded-full text-xs font-medium capitalize cursor-pointer transition-colors ${
                              globalTheme === mode
                                ? "bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)]"
                                : "border border-[var(--dash-border)] bg-[var(--dash-surface)] text-[var(--dash-muted)] hover:text-[var(--dash-ink)]"
                            }`}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Page-wise Theme Preferences */}
                    <div className="p-4 sm:p-5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--dash-border)]">
                        <div>
                          <h3 className="text-sm font-semibold">Page-wise Theme Preferences</h3>
                          <p className="text-xs text-[var(--dash-muted)] mt-0.5">
                            Choose Light or Dark independently for each ConnectVee surface without affecting other pages.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={resetPageThemes}
                          className="px-3 py-1.5 rounded-full border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] text-[11px] font-medium text-[var(--dash-muted)] hover:text-[var(--dash-ink)] hover:bg-[var(--dash-surface-hover)] cursor-pointer transition-colors"
                        >
                          Reset overrides
                        </button>
                      </div>

                      <div className="divide-y divide-[var(--dash-border)]">
                        {PAGE_THEME_ITEMS.map((item) => {
                          const override = pageThemes?.[item.key] || "";
                          const effective = override || globalTheme;
                          return (
                            <div
                              key={item.key}
                              className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-medium">{item.label}</span>
                                  <span className="cv-dash-mono text-[10px] px-2 py-0.5 rounded-full border border-[var(--dash-border)] bg-[var(--dash-surface)] text-[var(--dash-muted)] uppercase">
                                    {override ? override : `Default (${effective})`}
                                  </span>
                                </div>
                                <p className="text-xs text-[var(--dash-muted)] mt-0.5">
                                  {item.description}
                                </p>
                              </div>
                              <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--dash-surface)] border border-[var(--dash-border)] shrink-0">
                                {[
                                  { id: "", label: "Default" },
                                  { id: "dark", label: "Dark" },
                                  { id: "light", label: "Light" },
                                ].map((opt) => (
                                  <button
                                    key={opt.label}
                                    type="button"
                                    onClick={() => setPageTheme(item.key, opt.id)}
                                    className={`px-3 py-1 rounded-full text-[11px] font-medium cursor-pointer transition-colors ${
                                      override === opt.id
                                        ? "bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)]"
                                        : "text-[var(--dash-muted)] hover:text-[var(--dash-ink)]"
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Devices shortcut */}
                    <div className="p-4 sm:p-5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold">Audio &amp; Video Devices</div>
                        <div className="text-xs text-[var(--dash-muted)] mt-0.5">
                          Test camera and microphone input before joining meetings.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowDeviceModal(true)}
                        className="px-4 py-2 rounded-full border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer shrink-0"
                      >
                        Test Devices
                      </button>
                    </div>
                  </div>
                )}

                {settingsCategory === "security" && (
                  <div className="space-y-5">
                    <div>
                      <h2 className="cv-dash-display text-2xl font-medium">Privacy &amp; Security</h2>
                      <p className="text-xs sm:text-sm text-[var(--dash-muted)] mt-1">
                        Account isolation, Smart Locker User UID, and password protection controls.
                      </p>
                    </div>

                    {/* Smart Locker User UID (Private by default) */}
                    <div className="p-4 sm:p-5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-semibold text-sm">
                          <LuShieldCheck className="w-4 h-4 text-[var(--dash-accent)]" />
                          <span>Smart Locker User UID</span>
                        </div>
                        <span className="cv-dash-mono text-[10px] px-2.5 py-0.5 rounded-full border border-[var(--dash-border)] bg-[var(--dash-surface)] text-[var(--dash-muted)] uppercase">
                          Private
                        </span>
                      </div>
                      <p className="text-xs text-[var(--dash-muted)] leading-relaxed">
                        Another ConnectVee user may ask for this UID when granting you read-only access to a shared Smart Meeting Locker recording. It is kept private by default and never grants access on its own—every request is verified server-side against your authenticated session.
                      </p>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <div
                          data-testid="locker-uid-value"
                          className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] font-mono text-xs sm:text-sm truncate select-all"
                        >
                          {revealUid
                            ? currentUser?.uid || "Unavailable"
                            : formatMaskedUid(currentUser?.uid)}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setRevealUid((prev) => !prev)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer transition-colors"
                          >
                            {revealUid ? <LuEyeOff className="w-3.5 h-3.5" /> : <LuEye className="w-3.5 h-3.5" />}
                            <span>{revealUid ? "Hide" : "Reveal"}</span>
                          </button>
                          <button
                            type="button"
                            disabled={!currentUser?.uid}
                            onClick={async () => {
                              if (!currentUser?.uid) return;
                              try {
                                await navigator.clipboard.writeText(currentUser.uid);
                                setCopiedUid(true);
                                setTimeout(() => setCopiedUid(false), 2000);
                              } catch { /* ignore */ }
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)] text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {copiedUid ? <LuCheck className="w-3.5 h-3.5" /> : <LuCopy className="w-3.5 h-3.5" />}
                            <span>{copiedUid ? "Copied" : "Copy UID"}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Smart Locker Privacy Status */}
                    <div className="p-4 sm:p-5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] space-y-2.5 text-xs">
                      <div className="flex items-center gap-2 font-semibold text-sm">
                        <LuLock className="w-4 h-4 text-[var(--dash-success)]" />
                        <span>Smart Meeting Locker Privacy</span>
                      </div>
                      <p className="text-[var(--dash-muted)] leading-relaxed">
                        Saved recordings, transcripts, and AI summaries remain private to your ConnectVee account
                        {currentUser?.email ? ` (${currentUser.email})` : ""} unless you explicitly grant access.
                      </p>
                      <div className="grid sm:grid-cols-2 gap-3 pt-1">
                        <div className="p-3 rounded-xl border border-[var(--dash-border)] bg-[var(--dash-surface)] flex items-center justify-between">
                          <span className="text-[var(--dash-muted)]">Locker status</span>
                          <span className="font-semibold text-[var(--dash-ink)]">
                            {lockerLocked ? "Locked" : "Unlocked"}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl border border-[var(--dash-border)] bg-[var(--dash-surface)] flex items-center justify-between">
                          <span className="text-[var(--dash-muted)]">Password protection</span>
                          <span className="font-semibold text-[var(--dash-ink)]">
                            {lockerHasPassword ? "Enabled" : "Not set"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Change / Set Locker Password */}
                    <form
                      onSubmit={handleUpdateLockerPasswordInSettings}
                      className="p-4 sm:p-5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] space-y-3 text-xs"
                    >
                      <div className="flex items-center gap-2 font-semibold text-sm">
                        <LuKeyRound className="w-4 h-4 text-[var(--dash-accent)]" />
                        <span>{lockerHasPassword ? "Change Locker Password" : "Set Smart Locker Password"}</span>
                      </div>
                      <p className="text-[var(--dash-muted)] leading-relaxed">
                        {lockerHasPassword
                          ? "Update the password required to unlock your Smart Meeting Locker."
                          : "Create a password (at least 6 characters) to protect your locked recordings."}
                      </p>

                      {lockerHasPassword && (
                        <div>
                          <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                            Current Password
                          </label>
                          <div className="relative">
                            <input
                              type={showSecCurrentPw ? "text" : "password"}
                              value={secCurrentPw}
                              onChange={(e) => {
                                setSecCurrentPw(e.target.value);
                                setSecPwError("");
                                setSecPwSuccess("");
                              }}
                              placeholder="Enter current password"
                              className="cv-dash-input pl-3 pr-9 py-2.5"
                            />
                            <button
                              type="button"
                              onClick={() => setShowSecCurrentPw((prev) => !prev)}
                              aria-label={showSecCurrentPw ? "Hide current password" : "Show current password"}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--dash-muted)] hover:text-[var(--dash-ink)] cursor-pointer"
                            >
                              {showSecCurrentPw ? <LuEyeOff className="w-3.5 h-3.5" /> : <LuEye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                          <div className="mt-1 text-right">
                            <button
                              type="button"
                              onClick={openResetLockerModal}
                              className="text-[11px] font-medium text-[var(--dash-accent)] hover:underline cursor-pointer"
                            >
                              Forgot Locker password?
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="grid sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                            {lockerHasPassword ? "New Password" : "Password"}
                          </label>
                          <div className="relative">
                            <input
                              type={showSecNewPw ? "text" : "password"}
                              value={secNewPw}
                              onChange={(e) => {
                                setSecNewPw(e.target.value);
                                setSecPwError("");
                                setSecPwSuccess("");
                              }}
                              placeholder="At least 6 characters"
                              className="cv-dash-input pl-3 pr-9 py-2.5"
                            />
                            <button
                              type="button"
                              onClick={() => setShowSecNewPw((prev) => !prev)}
                              aria-label={showSecNewPw ? "Hide new password" : "Show new password"}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--dash-muted)] hover:text-[var(--dash-ink)] cursor-pointer"
                            >
                              {showSecNewPw ? <LuEyeOff className="w-3.5 h-3.5" /> : <LuEye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                            Confirm {lockerHasPassword ? "New " : ""}Password
                          </label>
                          <input
                            type={showSecNewPw ? "text" : "password"}
                            value={secConfirmPw}
                            onChange={(e) => {
                              setSecConfirmPw(e.target.value);
                              setSecPwError("");
                              setSecPwSuccess("");
                            }}
                            placeholder="Re-enter password"
                            className="cv-dash-input px-3 py-2.5"
                          />
                        </div>
                      </div>

                      {secPwError && (
                        <p role="alert" className="text-xs font-medium text-[var(--dash-danger)]">
                          {secPwError}
                        </p>
                      )}
                      {secPwSuccess && (
                        <p role="status" className="text-xs font-medium text-[var(--dash-success)]">
                          {secPwSuccess}
                        </p>
                      )}

                      <div className="flex justify-end pt-1">
                        <button
                          type="submit"
                          disabled={savingSecPw}
                          className="cv-dash-primary-btn px-5 py-2 text-xs disabled:opacity-50"
                        >
                          {savingSecPw
                            ? "Saving..."
                            : lockerHasPassword
                              ? "Update Password"
                              : "Set Locker Password"}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {settingsCategory === "about" && (
                  <div className="space-y-4">
                    <div>
                      <h2 className="cv-dash-display text-2xl font-medium">About ConnectVee</h2>
                      <p className="text-xs sm:text-sm text-[var(--dash-muted)] mt-1">
                        Communicate Conversations Beyond Boundaries.
                      </p>
                    </div>
                    <div className="p-5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] space-y-3 text-xs sm:text-sm text-[var(--dash-muted)] leading-relaxed">
                      <p>
                        ConnectVee combines WebRTC video meetings, real-time Inclusive Communication (Speech-to-Sign, Sign-to-Speech, and Live Captions), AI Meeting Assistance, Live Collaboration, ReLive rewind, and Smart Meeting Locker in one unified platform.
                      </p>
                      <div className="grid sm:grid-cols-3 gap-3 pt-2">
                        <div className="p-3 rounded-xl border border-[var(--dash-border)] bg-[var(--dash-surface)]">
                          <div className="cv-dash-mono text-[10px] uppercase text-[var(--dash-subtle)]">Frontends</div>
                          <div className="text-xs font-semibold text-[var(--dash-ink)] mt-0.5">Portal, Meeting, Collab (Vercel)</div>
                        </div>
                        <div className="p-3 rounded-xl border border-[var(--dash-border)] bg-[var(--dash-surface)]">
                          <div className="cv-dash-mono text-[10px] uppercase text-[var(--dash-subtle)]">Backends</div>
                          <div className="text-xs font-semibold text-[var(--dash-ink)] mt-0.5">FastAPI &amp; AI Assistant (Render)</div>
                        </div>
                        <div className="p-3 rounded-xl border border-[var(--dash-border)] bg-[var(--dash-surface)]">
                          <div className="cv-dash-mono text-[10px] uppercase text-[var(--dash-subtle)]">Realtime Collab</div>
                          <div className="text-xs font-semibold text-[var(--dash-ink)] mt-0.5">Convex &amp; Liveblocks</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Upcoming Meetings & Recent Activity */}
          {activeNav !== "settings" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Upcoming Meetings */}
            <div className={activeNav === "meetings" ? "lg:col-span-12" : "lg:col-span-7"}>
              <section className="cv-dash-card rounded-[24px] p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <div>
                    <h2 className="cv-dash-display text-[19px] font-medium tracking-[-0.02em]">
                      Upcoming Meetings
                    </h2>
                    <p className="text-xs text-[var(--dash-muted)] mt-0.5">
                      Scheduled rooms ready to join or launch.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={fetchScheduledMeetings}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer transition-colors"
                    >
                      <LuRefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh</span>
                    </button>
                    <button
                      type="button"
                      onClick={openScheduleModal}
                      className="cv-dash-primary-btn px-4 py-1.5"
                    >
                      <LuPlus className="w-3.5 h-3.5" />
                      <span>Schedule</span>
                    </button>
                  </div>
                </div>

                {scheduleListError && (
                  <div className="mb-4 px-3.5 py-2.5 rounded-xl border border-[var(--dash-warning)]/30 bg-[var(--dash-warning-soft)] text-[var(--dash-warning)] text-xs flex items-center justify-between gap-2">
                    <span>{scheduleListError}</span>
                    <button
                      type="button"
                      onClick={fetchScheduledMeetings}
                      className="underline font-semibold shrink-0 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {loadingSchedule ? (
                  <ConnectVeeLoader
                    size="sm"
                    message="Verifying identity & loading upcoming meetings..."
                    className="py-8 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)]"
                  />
                ) : scheduleListError && visibleScheduled.length === 0 ? null : visibleScheduled.length === 0 ? (
                  <div className="py-10 text-center rounded-2xl border border-dashed border-[var(--dash-border-strong)] bg-[var(--dash-surface-subtle)] px-4">
                    <p className="cv-dash-display text-base font-medium mb-1">
                      {normalizedQuery ? "No matching upcoming meetings" : "No upcoming meetings"}
                    </p>
                    <p className="text-xs text-[var(--dash-muted)] mb-4">
                      {normalizedQuery
                        ? "Try a different meeting title or room code."
                        : "Your scheduled meetings will appear here."}
                    </p>
                    {!normalizedQuery && (
                      <button
                        type="button"
                        onClick={openScheduleModal}
                        className="cv-dash-primary-btn px-5 py-2"
                      >
                        Schedule Meeting
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[396px] sm:max-h-[288px] overflow-y-auto pr-1.5 cv-dash-scroll">
                    {visibleScheduled.map((item) => {
                      const status = getMeetingStatus(item.dateTime, currentTime, item.durationMinutes);
                      const hostLabel = item.organizer?.name || displayName;
                      const participantCount = Array.isArray(item.participants)
                        ? item.participants.length
                        : 0;
                      const results = Array.isArray(item.emailResults) ? item.emailResults : [];
                      const sentCount = results.filter((r) => r.sent).length;
                      const failedCount = results.filter((r) => !r.sent && r.status === "failed").length;
                      const inviteLink =
                        item.joinUrl ||
                        `${window.location.origin}/signin?redirect=meeting&room=${encodeURIComponent(item.roomId)}&meetingName=${encodeURIComponent(item.title)}${item.inviteToken ? `&invite=${encodeURIComponent(item.inviteToken)}` : ""}`;
                      return (
                        <div
                          key={item.id}
                          className="rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-[var(--dash-border-strong)] transition-colors"
                        >
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-semibold truncate">{item.title}</h3>
                              <span
                                className={`cv-dash-mono text-[9.5px] uppercase px-2 py-0.5 rounded-full border ${
                                  status.tone === "live"
                                    ? "bg-[var(--dash-success-soft)] text-[var(--dash-success)] border-[var(--dash-success)]/30"
                                    : status.tone === "soon"
                                      ? "bg-[var(--dash-warning-soft)] text-[var(--dash-warning)] border-[var(--dash-warning)]/30"
                                      : "bg-[var(--dash-accent-soft)] text-[var(--dash-accent)] border-[var(--dash-border-strong)]"
                                }`}
                              >
                                {status.label}
                              </span>
                              <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-[var(--dash-surface)] border border-[var(--dash-border)] text-[var(--dash-muted)]">
                                {item.roomId}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--dash-muted)]">
                              <span className="inline-flex items-center gap-1.5">
                                <LuClock className="w-3.5 h-3.5" />
                                {formatDateOnly(item.dateTime)} · {formatTimeOnly(item.dateTime)}
                                {localTimeZone ? ` (${localTimeZone})` : ""}
                                {item.durationMinutes ? ` · ${item.durationMinutes}m` : ""}
                              </span>
                              <span>Host: {hostLabel}</span>
                              {participantCount > 0 && (
                                <span className="inline-flex items-center gap-1">
                                  <LuUsers className="w-3.5 h-3.5" />
                                  {participantCount} invited
                                  {sentCount > 0 && ` · ${sentCount} sent`}
                                  {failedCount > 0 && ` · ${failedCount} failed`}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                openMeetingApp(
                                  `${MEETING_APP_URL}/meeting?meetingName=${encodeURIComponent(item.title)}&name=${encodeURIComponent(item.title)}&room=${encodeURIComponent(item.roomId)}&host=true`,
                                )
                              }
                              className="cv-dash-primary-btn px-4 py-1.5"
                            >
                              Join
                            </button>
                            <button
                              type="button"
                              onClick={() => copyText(inviteLink, item.id)}
                              className="py-1.5 px-3 rounded-full border border-[var(--dash-border)] bg-[var(--dash-surface)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer transition-colors"
                            >
                              {copiedRoomId === item.id ? "Copied" : "Copy Link"}
                            </button>
                            <button
                              type="button"
                              onClick={() => openScheduleModal(item)}
                              className="py-1.5 px-3 rounded-full border border-[var(--dash-border)] bg-[var(--dash-surface)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer transition-colors"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteScheduled(item.id)}
                              aria-label="Cancel scheduled meeting"
                              className="p-2 rounded-full border border-[var(--dash-danger)]/25 text-[var(--dash-danger)] hover:bg-[var(--dash-danger-soft)] cursor-pointer transition-colors"
                            >
                              <LuTrash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {expiredScheduled.length > 0 && (
                  <div className="mt-6 pt-5 border-t border-[var(--dash-border)] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="cv-dash-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--dash-muted)]">
                        Expired Scheduled Meetings
                      </h3>
                      <span className="cv-dash-mono text-[10px] text-[var(--dash-subtle)]">
                        {expiredScheduled.length}
                      </span>
                    </div>
                    {expiredScheduled.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 opacity-85"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-medium truncate">{item.title}</h4>
                            <span className="cv-dash-mono text-[9.5px] uppercase px-2 py-0.5 rounded-full border border-[var(--dash-danger)]/30 bg-[var(--dash-danger-soft)] text-[var(--dash-danger)]">
                              Meeting time has passed
                            </span>
                          </div>
                          <div className="text-xs text-[var(--dash-muted)]">
                            {formatDateOnly(item.dateTime)} · {formatTimeOnly(item.dateTime)} · {item.roomId}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteScheduled(item.id)}
                          aria-label={`Remove expired meeting ${item.title}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--dash-danger)]/25 text-[var(--dash-danger)] text-xs font-medium hover:bg-[var(--dash-danger-soft)] cursor-pointer transition-colors shrink-0"
                        >
                          <LuTrash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Recent Activity */}
            {activeNav === "overview" && (() => {
              const historyRecordedIds = new Set(
                visibleHistory
                  .filter((h) => h.has_recording && h.saved_meeting_id)
                  .map((h) => String(h.saved_meeting_id)),
              );
              const dedupedRecent = visibleRecent.filter(
                (m) => !historyRecordedIds.has(String(m.meeting_id)),
              );
              const totalActivityCount = visibleHistory.length + dedupedRecent.length;
              return (
              <section className="lg:col-span-5 cv-dash-card rounded-[24px] p-5 sm:p-6">
                <div className="flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-3 mb-4">
                  <div className="min-w-0">
                    <h2 className="cv-dash-display text-[19px] font-medium tracking-[-0.02em]">
                      Recent Activity
                    </h2>
                    <p className="text-xs text-[var(--dash-muted)] mt-0.5">
                      Recent meetings &amp; recordings.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!lockerLocked && !loadingRecent && totalActivityCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setActivityConfirm({
                            mode: "clearAll",
                            count: totalActivityCount,
                          })
                        }
                        title="Clear Recent Activity list"
                        className="h-8 px-2.5 rounded-full border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] text-xs font-medium text-[var(--dash-muted)] hover:text-[var(--dash-danger)] hover:border-[var(--dash-danger)]/40 hover:bg-[var(--dash-danger-soft)] cursor-pointer transition-colors inline-flex items-center gap-1"
                      >
                        <LuTrash2 className="w-3.5 h-3.5" />
                        <span>Clear All</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleOpenLocker}
                      disabled={checkingOpenLocker}
                      className="h-8 px-3 rounded-full border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer transition-colors inline-flex items-center disabled:opacity-60"
                    >
                      {checkingOpenLocker ? "Checking..." : "Open Locker"}
                    </button>
                  </div>
                </div>

                {recentError && (
                  <div className="mb-4 px-3.5 py-2.5 rounded-xl border border-[var(--dash-warning)]/30 bg-[var(--dash-warning-soft)] text-[var(--dash-warning)] text-xs flex items-center justify-between gap-2">
                    <span>{recentError}</span>
                    <button
                      type="button"
                      onClick={fetchRecentMeetings}
                      className="underline font-semibold shrink-0 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {loadingRecent ? (
                  <ConnectVeeLoader
                    size="sm"
                    message="Loading Smart Locker sessions..."
                    className="py-8 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)]"
                  />
                ) : lockerLocked ? (
                  <div className="py-8 text-center rounded-2xl border border-[var(--dash-border-strong)] bg-[var(--dash-surface-subtle)] px-4 space-y-3">
                    <LuLock className="w-6 h-6 mx-auto text-[var(--dash-accent)]" />
                    <p className="text-xs font-semibold">Smart Meeting Locker Locked</p>
                    <p className="text-[11px] text-[var(--dash-muted)]">
                      {lockerHasPassword
                        ? "Enter your Smart Locker password to view recent meetings and saved recordings."
                        : "Unlock with your ConnectVee identity to view recent meetings and saved recordings."}
                    </p>
                    {lockerHasPassword ? (
                      <form onSubmit={handleUnlockLocker} className="max-w-xs mx-auto space-y-2.5 text-left pt-1">
                        <div className="relative">
                          <input
                            type={showLockerUnlockPw ? "text" : "password"}
                            value={lockerUnlockPassword}
                            onChange={(e) => {
                              setLockerUnlockPassword(e.target.value);
                              if (lockerUnlockError) setLockerUnlockError("");
                            }}
                            placeholder="Smart Locker password"
                            aria-label="Smart Locker password"
                            className="cv-dash-input pl-3 pr-9 py-2 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setShowLockerUnlockPw((prev) => !prev)}
                            aria-label={showLockerUnlockPw ? "Hide password" : "Show password"}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--dash-muted)] hover:text-[var(--dash-ink)] cursor-pointer"
                          >
                            {showLockerUnlockPw ? <LuEyeOff className="w-3.5 h-3.5" /> : <LuEye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        {lockerUnlockError && (
                          <p role="alert" className="text-[11px] font-medium text-[var(--dash-danger)]">
                            {lockerUnlockError}
                          </p>
                        )}
                        <button
                          type="submit"
                          disabled={unlockingLocker}
                          className="cv-dash-primary-btn w-full px-4 py-1.5 text-xs inline-flex items-center justify-center gap-1.5"
                        >
                          <LuLockOpen className="w-3.5 h-3.5" />
                          {unlockingLocker ? "Verifying..." : "Unlock Locker"}
                        </button>
                        <div className="text-center pt-0.5">
                          <button
                            type="button"
                            onClick={openResetLockerModal}
                            className="text-[11px] font-medium text-[var(--dash-accent)] hover:underline cursor-pointer"
                          >
                            Forgot Locker password?
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        disabled={unlockingLocker}
                        onClick={handleUnlockLocker}
                        className="cv-dash-primary-btn px-4 py-1.5 text-xs inline-flex items-center gap-1.5"
                      >
                        <LuLockOpen className="w-3.5 h-3.5" />
                        {unlockingLocker ? "Unlocking..." : "Unlock Locker"}
                      </button>
                    )}
                  </div>
                ) : recentError && totalActivityCount === 0 ? null : totalActivityCount === 0 ? (
                  <div className="py-10 text-center rounded-2xl border border-dashed border-[var(--dash-border-strong)] bg-[var(--dash-surface-subtle)] px-4">
                    <p className="text-xs font-medium text-[var(--dash-muted)]">
                      {normalizedQuery
                        ? "No matching recent activity."
                        : "Your recent activity will appear here."}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1.5 cv-dash-scroll">
                    {visibleHistory.map((h) => {
                      const hasRecording = Boolean(h.has_recording && h.saved_meeting_id);
                      return (
                        <div
                          key={`hist-${h.history_id}`}
                          className={`w-full rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] px-3.5 py-3 flex items-center justify-between gap-2 transition-colors group ${
                            hasRecording
                              ? "hover:border-[var(--dash-accent)]"
                              : "hover:border-[var(--dash-border-strong)]"
                          }`}
                        >
                          {hasRecording ? (
                            <button
                              type="button"
                              onClick={() => openMeetingApp(`${MEETING_APP_URL}/meeting/${h.saved_meeting_id}`)}
                              className="flex-1 min-w-0 text-left cursor-pointer flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="text-[13.5px] font-semibold leading-snug truncate">
                                  {h.meeting_name}
                                </div>
                                <div className="text-[11px] text-[var(--dash-muted)] tabular-nums truncate">
                                  {h.started_at ? `${formatDateOnly(h.started_at)} · ${formatTimeOnly(h.started_at)}` : ""}
                                  {h.duration_seconds > 0 ? ` · ${Math.floor(h.duration_seconds / 60)}m ${h.duration_seconds % 60}s` : ""}
                                  {` · ${h.attendance_status}`}
                                </div>
                              </div>
                              <span className="cv-dash-mono text-[9.5px] font-medium uppercase px-2.5 py-1 rounded-full bg-[var(--dash-success-soft)] text-[var(--dash-success)] group-hover:opacity-85 shrink-0 transition-opacity">
                                Recorded
                              </span>
                            </button>
                          ) : (
                            <div className="flex-1 min-w-0 flex items-center justify-between gap-3">
                              <div className="min-w-0 space-y-0.5">
                                <div className="text-[13.5px] font-semibold leading-snug truncate">
                                  {h.meeting_name}
                                </div>
                                <div className="text-[11px] text-[var(--dash-muted)] tabular-nums truncate">
                                  {h.started_at ? `${formatDateOnly(h.started_at)} · ${formatTimeOnly(h.started_at)}` : ""}
                                  {h.duration_seconds > 0 ? ` · ${Math.floor(h.duration_seconds / 60)}m ${h.duration_seconds % 60}s` : ""}
                                  {` · ${h.attendance_status}`}
                                </div>
                              </div>
                              <span className="cv-dash-mono text-[9.5px] uppercase px-2.5 py-1 rounded-full bg-[var(--dash-surface)] border border-[var(--dash-border)] text-[var(--dash-muted)] shrink-0">
                                Not recorded
                              </span>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setActivityConfirm({
                                mode: "single",
                                itemType: "history",
                                id: h.history_id,
                                title: h.meeting_name || "Activity item",
                              })
                            }
                            title="Remove from Recent Activity"
                            aria-label={`Remove ${h.meeting_name || "activity item"} from Recent Activity`}
                            className="w-7 h-7 flex items-center justify-center rounded-full text-[var(--dash-muted)] hover:text-[var(--dash-danger)] hover:bg-[var(--dash-danger-soft)] cursor-pointer transition-colors shrink-0"
                          >
                            <LuX className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                    {dedupedRecent.map((m) => (
                      <div
                        key={m.meeting_id}
                        className="w-full rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] hover:border-[var(--dash-accent)] px-3.5 py-3 transition-colors flex items-center justify-between gap-2 group"
                      >
                        <button
                          type="button"
                          onClick={() => openMeetingApp(`${MEETING_APP_URL}/meeting/${m.meeting_id}`)}
                          className="flex-1 min-w-0 text-left cursor-pointer flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-[13.5px] font-semibold leading-snug truncate">
                              {m.meeting_name}
                            </div>
                            <div className="text-[11px] text-[var(--dash-muted)] tabular-nums truncate">
                              {(m.date_time || m.created_at)
                                ? `${formatDateOnly(m.date_time || m.created_at)} · ${formatTimeOnly(m.date_time || m.created_at)}`
                                : ""}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`cv-dash-mono text-[9.5px] font-medium uppercase px-2.5 py-1 rounded-full ${
                                m.is_owner
                                  ? "bg-[var(--dash-accent-soft)] text-[var(--dash-accent)]"
                                  : "bg-[var(--dash-success-soft)] text-[var(--dash-success)]"
                              }`}
                            >
                              {m.is_owner ? "Owner" : "Shared"}
                            </span>
                            <LuPlay className="w-3.5 h-3.5 text-[var(--dash-subtle)] group-hover:text-[var(--dash-accent)] transition-colors" />
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setActivityConfirm({
                              mode: "single",
                              itemType: "meeting",
                              id: m.meeting_id,
                              title: m.meeting_name || "Saved meeting",
                            })
                          }
                          title="Remove from Recent Activity"
                          aria-label={`Remove ${m.meeting_name || "saved meeting"} from Recent Activity`}
                          className="w-7 h-7 flex items-center justify-center rounded-full text-[var(--dash-muted)] hover:text-[var(--dash-danger)] hover:bg-[var(--dash-danger-soft)] cursor-pointer transition-colors shrink-0"
                        >
                          <LuX className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              );
            })()}
          </div>
          )}
        </main>
      </div>

      {/* Create Meeting Modal */}
      {showCreateModal && (
        <Modal
          onClose={() => {
            if (isCreating) return;
            setShowCreateModal(false);
            setMeetingName("");
            setCreateError("");
          }}
        >
          <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--dash-border)]">
            <ConnectVeeEmblem darkSurface={!isLight} size={24} />
            <span className="cv-dash-mono text-[10px] uppercase tracking-[0.12em] px-2.5 py-1 rounded-full bg-[var(--dash-accent-soft)] text-[var(--dash-accent)] border border-[var(--dash-border-strong)]">
              Host Entry
            </span>
          </div>
          {isCreating ? (
            <ConnectVeeLoader
              size="md"
              message="Creating authenticated meeting room..."
              submessage="Allocating host credentials and opening Pre-Join Lobby"
              className="py-4"
            />
          ) : (
            <>
              <h2 className="cv-dash-display text-xl font-medium mb-1">Create a Meeting</h2>
              <p className="text-xs text-[var(--dash-muted)] mb-4">
                Name your room to configure camera, microphone, and communication mode in the Pre-Join Lobby.
              </p>
              <label
                htmlFor="create-meeting-name"
                className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1.5"
              >
                Meeting Title
              </label>
              <input
                id="create-meeting-name"
                type="text"
                placeholder="e.g. Product Architecture Review"
                value={meetingName}
                onChange={(e) => {
                  setMeetingName(e.target.value);
                  setCreateError("");
                }}
                autoFocus
                onKeyDown={(e) => e.key === "Enter" && handleCreateMeeting()}
                className="cv-dash-input px-3.5 py-2.5"
              />
              {createError && (
                <p role="alert" className="text-xs text-[var(--dash-danger)] mt-2">
                  {createError}
                </p>
              )}
              <div className="flex justify-end gap-2.5 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setMeetingName("");
                    setCreateError("");
                  }}
                  className="px-4 py-2 rounded-full border border-[var(--dash-border)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCreateMeeting}
                  disabled={isCreating}
                  className="cv-dash-primary-btn px-5 py-2"
                >
                  Continue to Lobby
                </button>
              </div>
            </>
          )}
        </Modal>
      )}

      {/* Join Meeting Modal */}
      {showJoinModal && (
        <Modal
          onClose={() => {
            if (isJoining) return;
            setShowJoinModal(false);
            setMeetingId("");
            setJoinError("");
          }}
        >
          <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--dash-border)]">
            <ConnectVeeEmblem darkSurface={!isLight} size={24} />
            <span className="cv-dash-mono text-[10px] uppercase tracking-[0.12em] px-2.5 py-1 rounded-full bg-[var(--dash-accent-soft)] text-[var(--dash-accent)] border border-[var(--dash-border-strong)]">
              Participant Entry
            </span>
          </div>
          {isJoining ? (
            <ConnectVeeLoader
              size="md"
              message="Verifying your meeting..."
              submessage="Checking room availability before entering Pre-Join Lobby"
              className="py-4"
            />
          ) : (
            <>
              <h2 className="cv-dash-display text-xl font-medium mb-1">Join a Meeting</h2>
              <p className="text-xs text-[var(--dash-muted)] mb-4">
                Enter the meeting code or paste an invite link shared by the host.
              </p>
              <label
                htmlFor="join-meeting-code"
                className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1.5"
              >
                Meeting Link or Code
              </label>
              <input
                id="join-meeting-code"
                type="text"
                placeholder="e.g. a1b2c3d4e5f6 or https://.../join/..."
                value={meetingId}
                onChange={(e) => {
                  setMeetingId(e.target.value);
                  setJoinError("");
                }}
                autoFocus
                onKeyDown={(e) => e.key === "Enter" && handleJoinMeeting()}
                className="cv-dash-input px-3.5 py-2.5"
              />
              {joinError && (
                <p role="alert" className="text-xs text-[var(--dash-danger)] mt-2">
                  {joinError}
                </p>
              )}
              <div className="flex justify-end gap-2.5 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowJoinModal(false);
                    setMeetingId("");
                    setJoinError("");
                  }}
                  className="px-4 py-2 rounded-full border border-[var(--dash-border)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleJoinMeeting}
                  disabled={isJoining}
                  className="cv-dash-primary-btn px-5 py-2"
                >
                  Continue to Lobby
                </button>
              </div>
            </>
          )}
        </Modal>
      )}

      {/* Schedule Meeting Modal */}
      {showScheduleModal && (
        <Modal onClose={() => setShowScheduleModal(false)} maxWidth="max-w-xl">
          {scheduleSuccess ? (
            <div className="space-y-4">
              <div>
                <h2 className="cv-dash-display text-xl font-medium">
                  {scheduleSuccess.isUpdate ? "Meeting Updated" : "Meeting Scheduled"}
                </h2>
                <p className="text-xs text-[var(--dash-muted)]">
                  Room code allocated and added to your upcoming meetings ({localTimeZone}).
                </p>
              </div>
              <div className="p-4 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[var(--dash-muted)]">Title</span>
                  <span className="font-semibold">{scheduleSuccess.meeting?.title}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--dash-muted)]">When</span>
                  <span className="font-medium">
                    {formatDateOnly(scheduleSuccess.meeting?.dateTime)} ·{" "}
                    {formatTimeOnly(scheduleSuccess.meeting?.dateTime)} ({scheduleSuccess.meeting?.durationMinutes || 60}m)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--dash-muted)]">Room Code</span>
                  <code className="font-mono font-semibold text-[var(--dash-accent)]">
                    {scheduleSuccess.roomId}
                  </code>
                </div>
              </div>

              {Array.isArray(scheduleSuccess.emailResults) && scheduleSuccess.emailResults.length > 0 && (
                <div className="p-3.5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)]">
                      Invitation Delivery Status
                    </span>
                    {scheduleSuccess.emailResults.some((r) => !r.sent) && scheduleSuccess.meeting?.id && (
                      <button
                        type="button"
                        onClick={() =>
                          handleRetryInvites(
                            scheduleSuccess.meeting.id,
                            scheduleSuccess.emailResults.filter((r) => !r.sent).map((r) => r.email),
                          )
                        }
                        disabled={isRetryingInvites}
                        className="text-[11px] font-semibold text-[var(--dash-accent)] hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {isRetryingInvites ? "Retrying..." : "Retry failed"}
                      </button>
                    )}
                  </div>
                  <div className="space-y-2 max-h-40 overflow-y-auto">
                    {scheduleSuccess.emailResults.map((entry) => (
                      <div key={entry.email} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[var(--dash-ink)]">{entry.email}</span>
                          <span
                            title={entry.error || undefined}
                            className={`cv-dash-mono text-[10px] uppercase px-2 py-0.5 rounded-full shrink-0 ${
                              entry.sent
                                ? "bg-[var(--dash-success-soft)] text-[var(--dash-success)]"
                                : entry.status === "preview"
                                  ? "bg-[var(--dash-warning-soft)] text-[var(--dash-warning)]"
                                  : "bg-[var(--dash-danger-soft)] text-[var(--dash-danger)]"
                            }`}
                          >
                            {entry.sent ? "Sent" : entry.status === "preview" ? "Preview Only" : "Failed"}
                          </span>
                        </div>
                        {!entry.sent && entry.error && (
                          <p className="text-[11px] text-[var(--dash-danger)] leading-snug">
                            {entry.error}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                  {scheduleSuccess.previewUrls?.length > 0 && (
                    <div className="pt-1">
                      <a
                        href={scheduleSuccess.previewUrls[0]}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--dash-accent)] underline"
                      >
                        Open test preview email (SMTP provider not configured)
                      </a>
                    </div>
                  )}
                </div>
              )}
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => copyText(scheduleSuccess.joinUrl, "sched-url")}
                  className="px-4 py-2 rounded-full border border-[var(--dash-border)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer"
                >
                  {copiedRoomId === "sched-url" ? "Invite Link Copied" : "Copy Invite Link"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  className="cv-dash-primary-btn px-5 py-2"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 sm:space-y-5">
              <div>
                <h2 className="cv-dash-display text-xl font-medium">
                  {editingScheduleId ? "Update Scheduled Meeting" : "Schedule a Meeting"}
                </h2>
                <p className="text-xs text-[var(--dash-muted)] mt-0.5">
                  Set date, start time ({localTimeZone}), duration, and invited participants.
                </p>
              </div>

              <div>
                <label
                  htmlFor="schedule-title"
                  className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1.5"
                >
                  Meeting Title
                </label>
                <input
                  id="schedule-title"
                  type="text"
                  placeholder="e.g. Sprint Planning"
                  value={scheduleTitle}
                  onChange={(e) => {
                    setScheduleTitle(e.target.value);
                    setScheduleError("");
                  }}
                  className="cv-dash-input px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="schedule-desc"
                  className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1.5"
                >
                  Description (Optional)
                </label>
                <input
                  id="schedule-desc"
                  type="text"
                  placeholder="Agenda or notes..."
                  value={scheduleDesc}
                  onChange={(e) => setScheduleDesc(e.target.value)}
                  className="cv-dash-input px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="min-w-0">
                    <label
                      htmlFor="schedule-date"
                      className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1.5"
                    >
                      Date
                    </label>
                    <input
                      id="schedule-date"
                      type="date"
                      min={
                        editingScheduleId
                          ? undefined
                          : `${currentTime.getFullYear()}-${String(currentTime.getMonth() + 1).padStart(2, "0")}-${String(currentTime.getDate()).padStart(2, "0")}`
                      }
                      value={scheduleDate}
                      onChange={(e) => {
                        setScheduleDate(e.target.value);
                        setScheduleError("");
                      }}
                      className="cv-dash-input w-full px-3 py-2.5 text-sm"
                    />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor="schedule-time"
                      className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1.5"
                    >
                      Start Time
                    </label>
                    <input
                      id="schedule-time"
                      type="time"
                      step="60"
                      value={scheduleTime}
                      onChange={(e) => {
                        setScheduleTime(e.target.value);
                        setScheduleError("");
                      }}
                      className="cv-dash-input w-full px-3 py-2.5 text-sm"
                    />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor="schedule-duration"
                      className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1.5"
                    >
                      Duration
                    </label>
                    <select
                      id="schedule-duration"
                      aria-label="Meeting duration"
                      value={scheduleDuration}
                      onChange={(e) => setScheduleDuration(e.target.value)}
                      className="cv-dash-input w-full px-3 py-2.5 text-sm"
                    >
                      <option value="15">15 min</option>
                      <option value="30">30 min</option>
                      <option value="45">45 min</option>
                      <option value="60">60 min</option>
                      <option value="90">90 min</option>
                      <option value="120">120 min</option>
                    </select>
                  </div>
                </div>

                {scheduleDate && /^\d{2}:\d{2}$/.test(scheduleTime) && (() => {
                  const previewStart = new Date(`${scheduleDate}T${scheduleTime}`);
                  if (Number.isNaN(previewStart.getTime())) return null;
                  const durMin = Number(scheduleDuration) || 60;
                  const previewEnd = new Date(previewStart.getTime() + durMin * 60000);
                  return (
                    <div className="pt-2 border-t border-[var(--dash-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--dash-muted)]">
                      <span>
                        {formatDateOnly(previewStart.toISOString())} ·{" "}
                        <strong className="text-[var(--dash-ink)] font-medium">
                          {formatTimeOnly(previewStart.toISOString())} –{" "}
                          {formatTimeOnly(previewEnd.toISOString())}
                        </strong>
                      </span>
                      <span className="cv-dash-mono text-[10px]">{localTimeZone}</span>
                    </div>
                  );
                })()}
              </div>

              <div>
                <label
                  htmlFor="schedule-participant-email"
                  className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1.5"
                >
                  Invite Participants
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="schedule-participant-email"
                    type="email"
                    placeholder="participant@company.com"
                    value={scheduleEmailInput}
                    onChange={(e) => setScheduleEmailInput(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === "Enter" && (e.preventDefault(), addScheduleParticipant())
                    }
                    className="cv-dash-input flex-1 px-3.5 py-2.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={addScheduleParticipant}
                    className="px-4 py-2.5 rounded-xl border border-[var(--dash-border-strong)] bg-[var(--dash-surface-subtle)] hover:bg-[var(--dash-surface-hover)] text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Add
                  </button>
                </div>
                {scheduleParticipants.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {scheduleParticipants.map((p) => (
                      <span
                        key={p}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-[var(--dash-accent-soft)] text-[var(--dash-accent)]"
                      >
                        {p}
                        <button
                          type="button"
                          onClick={() => removeScheduleParticipant(p)}
                          className="font-bold cursor-pointer"
                          aria-label={`Remove ${p}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {scheduleError && (
                <p role="alert" className="text-xs text-[var(--dash-danger)]">
                  {scheduleError}
                </p>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  className="px-4 py-2 rounded-full border border-[var(--dash-border)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleScheduleMeeting}
                  disabled={isScheduling}
                  className="cv-dash-primary-btn px-5 py-2"
                >
                  {isScheduling
                    ? "Saving..."
                    : editingScheduleId
                      ? "Save Changes & Notify"
                      : "Schedule & Send Invites"}
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {/* Profile & Settings Modal */}
      {showAccountModal && (
        <Modal onClose={() => setShowAccountModal(false)} maxWidth="max-w-lg">
          <div className="mb-4">
            <h2 className="cv-dash-display text-xl font-medium">Profile &amp; Settings</h2>
            <p className="text-xs text-[var(--dash-muted)]">
              Workspace identity, theme preference, and Smart Locker security.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 p-1 rounded-2xl bg-[var(--dash-surface-subtle)] border border-[var(--dash-border)] mb-5">
            {[
              { id: "profile", label: "Profile" },
              { id: "appearance", label: "Appearance" },
              { id: "security", label: "Privacy & Security" },
              { id: "about", label: "About" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSettingsCategory(tab.id);
                  setSecPwError("");
                  setSecPwSuccess("");
                }}
                className={`flex-1 py-1.5 px-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  settingsCategory === tab.id
                    ? "bg-[var(--dash-surface)] text-[var(--dash-ink)] shadow-xs"
                    : "text-[var(--dash-muted)] hover:text-[var(--dash-ink)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {settingsCategory === "profile" && (
            <div className="space-y-4 text-xs">
              <div className="flex items-center gap-3 p-3.5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)]">
                <div className="w-11 h-11 rounded-full bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)] text-sm font-bold flex items-center justify-center shrink-0">
                  {initials}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{displayName}</div>
                  <div className="text-xs text-[var(--dash-muted)] truncate">{email}</div>
                </div>
              </div>
              <form
                onSubmit={handleSaveDisplayName}
                className="p-3.5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] space-y-2.5"
              >
                <label
                  htmlFor="cv-profile-display-name"
                  className="block cv-dash-mono text-[10px] uppercase tracking-wider text-[var(--dash-muted)]"
                >
                  Display Name
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="cv-profile-display-name"
                    type="text"
                    value={profileNameInput}
                    maxLength={50}
                    onChange={(e) => {
                      setProfileNameInput(e.target.value);
                      if (profileNameError) setProfileNameError("");
                      if (profileNameSuccess) setProfileNameSuccess("");
                    }}
                    placeholder="Enter your display name"
                    className="cv-dash-input flex-1 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={savingProfileName}
                    className="cv-dash-primary-btn px-4 py-2 text-xs shrink-0"
                  >
                    {savingProfileName ? "Saving..." : "Save Name"}
                  </button>
                </div>
                <p className="text-[11px] text-[var(--dash-subtle)]">
                  Shown across Portal, Smart Locker, and meetings you create or join. Your account email and UID remain unchanged.
                </p>
                {profileNameError && (
                  <p role="alert" className="text-[11px] font-medium text-[var(--dash-danger)]">
                    {profileNameError}
                  </p>
                )}
                {profileNameSuccess && (
                  <p role="status" className="text-[11px] font-medium text-[var(--dash-success)]">
                    {profileNameSuccess}
                  </p>
                )}
              </form>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)]">
                  <div className="text-[var(--dash-subtle)] mb-1">Provider</div>
                  <div className="font-semibold capitalize">
                    {storedUser.provider || "Firebase Auth"}
                  </div>
                </div>
                <div className="p-3 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)]">
                  <div className="text-[var(--dash-subtle)] mb-1">Verification</div>
                  <div
                    className={`font-semibold ${
                      currentUser?.emailVerified
                        ? "text-[var(--dash-success)]"
                        : "text-[var(--dash-warning)]"
                    }`}
                  >
                    {currentUser?.emailVerified ? "Verified" : "Unverified"}
                  </div>
                </div>
              </div>
            </div>
          )}

          {settingsCategory === "appearance" && (
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold">Global Default Theme</div>
                  <div className="text-xs text-[var(--dash-muted)]">
                    Used when a page has no custom override.
                  </div>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  {["dark", "light"].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setTheme(mode)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize cursor-pointer ${
                        globalTheme === mode
                          ? "bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)]"
                          : "border border-[var(--dash-border)] text-[var(--dash-muted)]"
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] space-y-2.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--dash-border)]">
                  <div className="text-sm font-semibold">Page-wise Themes</div>
                  <button
                    type="button"
                    onClick={resetPageThemes}
                    className="px-2.5 py-1 rounded-full border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] text-[10.5px] font-medium text-[var(--dash-muted)] cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
                <div className="divide-y divide-[var(--dash-border)]">
                  {PAGE_THEME_ITEMS.map((item) => {
                    const override = pageThemes?.[item.key] || "";
                    return (
                      <div key={item.key} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium truncate">{item.label}</span>
                        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-[var(--dash-surface)] border border-[var(--dash-border)] shrink-0">
                          {[
                            { id: "", label: "Def" },
                            { id: "dark", label: "Dark" },
                            { id: "light", label: "Light" },
                          ].map((opt) => (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => setPageTheme(item.key, opt.id)}
                              className={`px-2 py-1 rounded-full text-[10.5px] font-medium cursor-pointer ${
                                override === opt.id
                                  ? "bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)]"
                                  : "text-[var(--dash-muted)]"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold">Audio &amp; Video Devices</div>
                  <div className="text-xs text-[var(--dash-muted)]">
                    Test camera &amp; microphone before joining rooms.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowAccountModal(false);
                    setShowDeviceModal(true);
                  }}
                  className="px-3.5 py-1.5 rounded-full border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer shrink-0"
                >
                  Test Devices
                </button>
              </div>
            </div>
          )}

          {settingsCategory === "security" && (
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] space-y-2">
                <div className="flex items-center gap-1.5 font-semibold">
                  <LuShieldCheck className="w-4 h-4 text-[var(--dash-success)]" />
                  <span>Smart Meeting Locker Privacy</span>
                </div>
                <p className="text-[var(--dash-muted)] leading-relaxed">
                  Saved recordings, transcripts, and AI summaries remain private to your ConnectVee account
                  {currentUser?.email ? ` (${currentUser.email})` : ""} unless you explicitly grant access.
                </p>
                <div className="pt-1 flex items-center justify-between text-[11px] text-[var(--dash-muted)]">
                  <span>Locker status</span>
                  <span className="font-semibold text-[var(--dash-ink)]">
                    {lockerLocked ? "Locked" : "Unlocked"}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[var(--dash-muted)]">
                  <span>Password protection</span>
                  <span className="font-semibold text-[var(--dash-ink)]">
                    {lockerHasPassword ? "Enabled" : "Not set"}
                  </span>
                </div>
              </div>

              <form
                onSubmit={handleUpdateLockerPasswordInSettings}
                className="p-3.5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] space-y-3"
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <LuKeyRound className="w-4 h-4 text-[var(--dash-accent)]" />
                  <span>{lockerHasPassword ? "Change Password" : "Set Smart Locker Password"}</span>
                </div>
                <p className="text-[var(--dash-muted)] leading-relaxed">
                  {lockerHasPassword
                    ? "Update the password required to unlock your Smart Meeting Locker."
                    : "Create a password (at least 6 characters) to protect your locked recordings."}
                </p>

                {lockerHasPassword && (
                  <div>
                    <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                      Current Password
                    </label>
                    <div className="relative">
                      <input
                        type={showSecCurrentPw ? "text" : "password"}
                        value={secCurrentPw}
                        onChange={(e) => {
                          setSecCurrentPw(e.target.value);
                          setSecPwError("");
                          setSecPwSuccess("");
                        }}
                        placeholder="Enter current password"
                        className="cv-dash-input pl-3 pr-9 py-2"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecCurrentPw((prev) => !prev)}
                        aria-label={showSecCurrentPw ? "Hide current password" : "Show current password"}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--dash-muted)] hover:text-[var(--dash-ink)] cursor-pointer"
                      >
                        {showSecCurrentPw ? <LuEyeOff className="w-3.5 h-3.5" /> : <LuEye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <div className="mt-1 text-right">
                      <button
                        type="button"
                        onClick={openResetLockerModal}
                        className="text-[11px] font-medium text-[var(--dash-accent)] hover:underline cursor-pointer"
                      >
                        Forgot Locker password?
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                    {lockerHasPassword ? "New Password" : "Password"}
                  </label>
                  <div className="relative">
                    <input
                      type={showSecNewPw ? "text" : "password"}
                      value={secNewPw}
                      onChange={(e) => {
                        setSecNewPw(e.target.value);
                        setSecPwError("");
                        setSecPwSuccess("");
                      }}
                      placeholder="At least 6 characters"
                      className="cv-dash-input pl-3 pr-9 py-2"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSecNewPw((prev) => !prev)}
                      aria-label={showSecNewPw ? "Hide new password" : "Show new password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--dash-muted)] hover:text-[var(--dash-ink)] cursor-pointer"
                    >
                      {showSecNewPw ? <LuEyeOff className="w-3.5 h-3.5" /> : <LuEye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                    Confirm {lockerHasPassword ? "New " : ""}Password
                  </label>
                  <input
                    type={showSecNewPw ? "text" : "password"}
                    value={secConfirmPw}
                    onChange={(e) => {
                      setSecConfirmPw(e.target.value);
                      setSecPwError("");
                      setSecPwSuccess("");
                    }}
                    placeholder="Re-enter password"
                    className="cv-dash-input px-3 py-2"
                  />
                </div>

                {secPwError && (
                  <p role="alert" className="text-[11px] font-medium text-[var(--dash-danger)]">
                    {secPwError}
                  </p>
                )}
                {secPwSuccess && (
                  <p role="status" className="text-[11px] font-medium text-[var(--dash-success)]">
                    {secPwSuccess}
                  </p>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={savingSecPw}
                    className="px-4 py-1.5 rounded-full bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)] text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {savingSecPw
                      ? "Saving..."
                      : lockerHasPassword
                        ? "Update Password"
                        : "Set Locker Password"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {settingsCategory === "about" && (
            <div className="space-y-2 text-xs text-[var(--dash-muted)] p-3.5 rounded-2xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] leading-relaxed">
              <div className="text-sm font-semibold text-[var(--dash-ink)]">ConnectVee</div>
              <p>Communicate Conversations Beyond Boundaries.</p>
              <p>
                Includes WebRTC Rooms, Inclusive Communication, AI Meeting Assistant, Live
                Collaboration, Rewind, and Smart Meeting Locker.
              </p>
            </div>
          )}

          <div className="flex justify-end mt-6">
            <button
              type="button"
              onClick={() => setShowAccountModal(false)}
              className="cv-dash-primary-btn px-5 py-2"
            >
              Done
            </button>
          </div>
        </Modal>
      )}

      {/* Audio & Video Device Test Modal */}
      {showDeviceModal && (
        <Modal onClose={() => setShowDeviceModal(false)} maxWidth="max-w-lg">
          <h2 className="cv-dash-display text-xl font-medium mb-1">
            Audio &amp; Video Device Settings
          </h2>
          <p className="text-xs text-[var(--dash-muted)] mb-4">
            Test your camera and microphone before starting or joining a session.
          </p>

          <div className="aspect-video w-full rounded-2xl overflow-hidden border border-[var(--dash-border)] bg-[#04070b] mb-4 flex items-center justify-center">
            <video
              ref={devicePreviewRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
              style={{ transform: "scaleX(-1)" }}
            />
          </div>

          {deviceError && (
            <p role="alert" className="mb-3 text-xs text-[var(--dash-danger)]">
              {deviceError}
            </p>
          )}

          <div className="space-y-3 text-xs">
            <div>
              <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                Microphone
              </label>
              <select
                value={selectedAudioId}
                onChange={(e) => {
                  setSelectedAudioId(e.target.value);
                  localStorage.setItem("connectvee_audio_device", e.target.value);
                }}
                className="cv-dash-input px-3 py-2"
              >
                <option value="">System Default Microphone</option>
                {devices.audio.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Microphone ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                Camera
              </label>
              <select
                value={selectedVideoId}
                onChange={(e) => {
                  setSelectedVideoId(e.target.value);
                  localStorage.setItem("connectvee_video_device", e.target.value);
                }}
                className="cv-dash-input px-3 py-2"
              >
                <option value="">System Default Camera</option>
                {devices.video.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end mt-6">
            <button
              type="button"
              onClick={() => setShowDeviceModal(false)}
              className="cv-dash-primary-btn px-5 py-2"
            >
              Save &amp; Close
            </button>
          </div>
        </Modal>
      )}

      {/* Set Smart Locker Password on First Lock Modal */}
      {showSetLockerPwModal && (
        <Modal
          onClose={() => {
            if (!savingFirstLock) setShowSetLockerPwModal(false);
          }}
          maxWidth="max-w-sm"
        >
          <div className="flex items-start gap-3 mb-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--dash-accent-soft)] text-[var(--dash-accent)] flex items-center justify-center shrink-0">
              <LuKeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="cv-dash-display text-lg font-medium">Set Smart Locker Password</h2>
              <p className="text-xs text-[var(--dash-muted)] mt-0.5 leading-relaxed">
                {setLockerPwMode === "open"
                  ? "Create a password (at least 6 characters) to protect and open your Smart Meeting Locker."
                  : "Create a password (at least 6 characters) before locking your recordings for the first time."}
              </p>
            </div>
          </div>

          <form onSubmit={handleConfirmFirstLock} className="space-y-3">
            <div>
              <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  type={showFirstLockPw ? "text" : "password"}
                  value={firstLockPw}
                  onChange={(e) => {
                    setFirstLockPw(e.target.value);
                    setFirstLockError("");
                  }}
                  placeholder="At least 6 characters"
                  autoFocus
                  className="cv-dash-input pl-3 pr-9 py-2"
                />
                <button
                  type="button"
                  onClick={() => setShowFirstLockPw((prev) => !prev)}
                  aria-label={showFirstLockPw ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--dash-muted)] hover:text-[var(--dash-ink)] cursor-pointer"
                >
                  {showFirstLockPw ? <LuEyeOff className="w-3.5 h-3.5" /> : <LuEye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                Confirm Password
              </label>
              <input
                type={showFirstLockPw ? "text" : "password"}
                value={firstLockConfirmPw}
                onChange={(e) => {
                  setFirstLockConfirmPw(e.target.value);
                  setFirstLockError("");
                }}
                placeholder="Re-enter password"
                className="cv-dash-input px-3 py-2"
              />
            </div>

            {firstLockError && (
              <p role="alert" className="text-xs font-medium text-[var(--dash-danger)]">
                {firstLockError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => !savingFirstLock && setShowSetLockerPwModal(false)}
                className="px-4 py-2 rounded-full border border-[var(--dash-border)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingFirstLock}
                className="cv-dash-primary-btn px-4 py-2 text-xs"
              >
                {savingFirstLock
                  ? setLockerPwMode === "open"
                    ? "Opening..."
                    : "Locking..."
                  : setLockerPwMode === "open"
                    ? "Set Password & Open Locker"
                    : "Set Password & Lock"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Verify Smart Locker Password before Opening Locker */}
      {showOpenLockerPwModal && (
        <Modal
          onClose={() => {
            if (!verifyingOpenLocker) setShowOpenLockerPwModal(false);
          }}
          maxWidth="max-w-sm"
        >
          <div className="flex items-start gap-3 mb-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--dash-accent-soft)] text-[var(--dash-accent)] flex items-center justify-center shrink-0">
              <LuLock className="w-4 h-4" />
            </div>
            <div>
              <h2 className="cv-dash-display text-lg font-medium">Open Smart Locker</h2>
              <p className="text-xs text-[var(--dash-muted)] mt-0.5 leading-relaxed">
                Enter your Smart Locker password to verify and open your Locker.
              </p>
            </div>
          </div>

          <form onSubmit={handleVerifyOpenLocker} className="space-y-3">
            <div>
              <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                Smart Locker Password
              </label>
              <div className="relative">
                <input
                  type={showOpenLockerPw ? "text" : "password"}
                  value={openLockerPw}
                  onChange={(e) => {
                    setOpenLockerPw(e.target.value);
                    if (openLockerError) setOpenLockerError("");
                  }}
                  placeholder="Enter Smart Locker password"
                  autoFocus
                  className="cv-dash-input pl-3 pr-9 py-2"
                />
                <button
                  type="button"
                  onClick={() => setShowOpenLockerPw((prev) => !prev)}
                  aria-label={showOpenLockerPw ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--dash-muted)] hover:text-[var(--dash-ink)] cursor-pointer"
                >
                  {showOpenLockerPw ? <LuEyeOff className="w-3.5 h-3.5" /> : <LuEye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {openLockerError && (
              <p role="alert" className="text-xs font-medium text-[var(--dash-danger)]">
                {openLockerError}
              </p>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowOpenLockerPwModal(false);
                  openResetLockerModal();
                }}
                className="text-xs font-medium text-[var(--dash-accent)] hover:underline cursor-pointer"
              >
                Forgot Locker password?
              </button>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => !verifyingOpenLocker && setShowOpenLockerPwModal(false)}
                className="px-4 py-2 rounded-full border border-[var(--dash-border)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={verifyingOpenLocker}
                className="cv-dash-primary-btn px-4 py-2 text-xs"
              >
                {verifyingOpenLocker ? "Verifying..." : "Unlock & Open Locker"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Forgot / Reset Smart Locker Password Modal */}
      {showResetLockerModal && (
        <Modal
          onClose={() => {
            if (!resettingLockerPw) setShowResetLockerModal(false);
          }}
          maxWidth="max-w-md"
        >
          <form onSubmit={handleResetLockerPassword} className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[var(--dash-accent-soft)] text-[var(--dash-accent)] flex items-center justify-center shrink-0">
                <LuKeyRound className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="cv-dash-display text-lg font-medium">Reset Smart Locker Password</h2>
                <p className="text-xs text-[var(--dash-muted)] mt-1 leading-relaxed">
                  {hasPasswordProvider
                    ? "Verify your main ConnectVee account password to set a new Smart Locker password."
                    : `Verify your identity with ${oauthProviderId === "microsoft.com" ? "Microsoft" : "Google"} to set a new Smart Locker password.`}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] px-3.5 py-2.5 text-[11px] text-[var(--dash-muted)] flex items-start gap-2">
              <LuShieldCheck className="w-4 h-4 text-[var(--dash-success)] shrink-0 mt-0.5" />
              <span>
                Your existing recordings, transcripts, and AI summaries are preserved and will remain accessible after resetting your Locker password.
              </span>
            </div>

            {hasPasswordProvider && (
              <div>
                <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                  ConnectVee Account Password
                </label>
                <div className="relative">
                  <input
                    type={showResetAccountPw ? "text" : "password"}
                    value={resetAccountPw}
                    onChange={(e) => {
                      setResetAccountPw(e.target.value);
                      if (resetLockerError) setResetLockerError("");
                    }}
                    placeholder="Enter your main account password"
                    autoFocus
                    className="cv-dash-input pl-3 pr-9 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetAccountPw((prev) => !prev)}
                    aria-label={showResetAccountPw ? "Hide account password" : "Show account password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--dash-muted)] hover:text-[var(--dash-ink)] cursor-pointer"
                  >
                    {showResetAccountPw ? <LuEyeOff className="w-3.5 h-3.5" /> : <LuEye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                New Smart Locker Password
              </label>
              <div className="relative">
                <input
                  type={showResetNewLockerPw ? "text" : "password"}
                  value={resetNewLockerPw}
                  onChange={(e) => {
                    setResetNewLockerPw(e.target.value);
                    if (resetLockerError) setResetLockerError("");
                  }}
                  placeholder="At least 6 characters"
                  className="cv-dash-input pl-3 pr-9 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowResetNewLockerPw((prev) => !prev)}
                  aria-label={showResetNewLockerPw ? "Hide new Locker password" : "Show new Locker password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--dash-muted)] hover:text-[var(--dash-ink)] cursor-pointer"
                >
                  {showResetNewLockerPw ? <LuEyeOff className="w-3.5 h-3.5" /> : <LuEye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1">
                Confirm New Smart Locker Password
              </label>
              <input
                type={showResetNewLockerPw ? "text" : "password"}
                value={resetConfirmLockerPw}
                onChange={(e) => {
                  setResetConfirmLockerPw(e.target.value);
                  if (resetLockerError) setResetLockerError("");
                }}
                placeholder="Re-enter new Locker password"
                className="cv-dash-input px-3 py-2 text-xs"
              />
            </div>

            {resetLockerError && (
              <p role="alert" className="text-[11px] font-medium text-[var(--dash-danger)]">
                {resetLockerError}
              </p>
            )}

            {resetLockerSuccess && (
              <p role="status" className="text-[11px] font-medium text-[var(--dash-success)]">
                {resetLockerSuccess}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={resettingLockerPw}
                onClick={() => setShowResetLockerModal(false)}
                className="px-4 py-2 rounded-full border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer transition-colors"
              >
                {resetLockerSuccess ? "Done" : "Cancel"}
              </button>
              {!resetLockerSuccess && (
                <button
                  type="submit"
                  disabled={resettingLockerPw}
                  className="cv-dash-primary-btn px-4 py-2 text-xs inline-flex items-center gap-1.5"
                >
                  {resettingLockerPw
                    ? "Verifying..."
                    : hasPasswordProvider
                      ? "Verify & Reset Password"
                      : `Verify with ${oauthProviderId === "microsoft.com" ? "Microsoft" : "Google"} & Reset`}
                </button>
              )}
            </div>
          </form>
        </Modal>
      )}

      {/* Recent Activity Remove / Clear All Confirmation Modal */}
      {activityConfirm && (
        <Modal onClose={() => setActivityConfirm(null)} maxWidth="max-w-sm">
          <div className="flex items-start gap-3 mb-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--dash-danger-soft)] text-[var(--dash-danger)] flex items-center justify-center shrink-0">
              <LuTrash2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="cv-dash-display text-lg font-medium">
                {activityConfirm.mode === "clearAll"
                  ? "Clear Recent Activity?"
                  : "Remove Activity Item?"}
              </h2>
              <p className="text-xs text-[var(--dash-muted)] mt-1 leading-relaxed">
                {activityConfirm.mode === "clearAll" ? (
                  <>
                    This will clear all {activityConfirm.count} item(s) from your Dashboard Recent
                    Activity list.
                  </>
                ) : (
                  <>
                    Remove <strong className="text-[var(--dash-ink)]">{activityConfirm.title}</strong>{" "}
                    from your Dashboard Recent Activity list?
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] px-3.5 py-2.5 text-[11px] text-[var(--dash-muted)] flex items-start gap-2 mb-5">
            <LuShieldCheck className="w-4 h-4 text-[var(--dash-success)] shrink-0 mt-0.5" />
            <span>
              Your saved meetings, transcripts, and recordings in Smart Meeting Locker will not be
              deleted.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setActivityConfirm(null)}
              className="px-4 py-2 rounded-full border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] text-xs font-medium hover:bg-[var(--dash-surface-hover)] cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmActivityRemoval}
              className="px-4 py-2 rounded-full bg-[var(--dash-danger)] text-white text-xs font-semibold hover:opacity-90 cursor-pointer transition-opacity"
            >
              {activityConfirm.mode === "clearAll" ? "Clear All" : "Remove"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default Dashboard;
