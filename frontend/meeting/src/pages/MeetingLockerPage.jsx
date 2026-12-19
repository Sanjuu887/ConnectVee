import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Trash2,
  Calendar,
  FileText,
  Video,
  LogOut,
  Sun,
  Moon,
  Lock,
  Unlock,
  Clock,
  Users,
  Search,
  X,
  Play,
  ShieldCheck,
  Sparkles,
  LogIn,
  RefreshCw,
  KeyRound,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  clearLockerSession,
  getStoredLockerToken,
  lockerFetch,
  receiveLockerToken,
} from "../features/locker/session";
import { BACKEND_URL, LOGIN_APP_URL } from "../config/networkConfig";
import { useTheme } from "../features/theme.jsx";
import ConnectVeeLoader, { ConnectVeeEmblem } from "../components/ConnectVeeLoader";

export default function MeetingLockerPage() {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  useEffect(() => {
    document.title = "ConnectVee · Smart Locker";
  }, []);
  const [meetings, setMeetings] = useState([]);
  const [history, setHistory] = useState([]);
  const [sectionTab, setSectionTab] = useState("recordings"); // "recordings" | "history"
  const [lockerLocked, setLockerLocked] = useState(false);
  const [hasPassword, setHasPassword] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [showUnlockPassword, setShowUnlockPassword] = useState(false);
  const [unlockError, setUnlockError] = useState("");
  const [passwordModalMode, setPasswordModalMode] = useState(null); // null | "first-lock" | "set" | "change" | "open-setup" | "open-verify"
  const [pendingRecordingId, setPendingRecordingId] = useState(null);
  const [currentLockerPassword, setCurrentLockerPassword] = useState("");
  const [newLockerPassword, setNewLockerPassword] = useState("");
  const [confirmLockerPassword, setConfirmLockerPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [passwordModalError, setPasswordModalError] = useState("");
  const [passwordModalSuccess, setPasswordModalSuccess] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authRedirecting, setAuthRedirecting] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState("all"); // "all" | "owned" | "shared"
  const [sortBy, setSortBy] = useState("newest"); // "newest" | "oldest" | "name"
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const profileRef = useRef(null);

  const signInUrl = `${LOGIN_APP_URL}/signin?redirect=locker&theme=${encodeURIComponent(theme)}`;
  const dashboardUrl = `${LOGIN_APP_URL}/dashboard?theme=${encodeURIComponent(theme)}`;

  // Read user display metadata from query params (cross-origin from portal) or local storage
  const [user] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const uname = params.get("uname");
    const uemail = params.get("uemail");
    const uinitials = params.get("uinitials");

    if (uname || uemail || uinitials) {
      const userData = {
        displayName: uname || "",
        email: uemail || "",
        initials: uinitials || "",
      };
      try {
        localStorage.setItem("connectvee_user", JSON.stringify(userData));
      } catch {
        /* ignore */
      }
      return userData;
    }

    try {
      return JSON.parse(localStorage.getItem("connectvee_user") || "{}");
    } catch {
      return {};
    }
  });

  const initials = useMemo(() => {
    if (user.initials) return user.initials;
    const name = user.displayName || "";
    const parts = name.trim().split(/\s+/);
    const f = parts[0]?.[0] || "";
    const l = parts.length > 1 ? parts[parts.length - 1][0] : "";
    return (f + l).toUpperCase() || "U";
  }, [user]);

  useEffect(() => {
    const handler = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setShowProfileMenu(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleLogout = async () => {
    await clearLockerSession().catch(() => {});
    localStorage.removeItem("connectvee_user");
    window.location.href = LOGIN_APP_URL;
  };

  const fetchMeetings = useCallback(async () => {
    try {
      setError("");
      setAuthRequired(false);
      setLoading(true);
      if (!getStoredLockerToken()) {
        setAuthRedirecting(true);
        setAuthRequired(true);
        window.location.replace(signInUrl);
        return;
      }

      const statusRes = await lockerFetch(`${BACKEND_URL}/locker/status`).catch(() => null);
      if (statusRes?.ok) {
        const statusData = await statusRes.json().catch(() => ({}));
        setHasPassword(Boolean(statusData.has_password));
        if (statusData.locked) {
          setLockerLocked(true);
          setMeetings([]);
          setHistory([]);
          return;
        }
      }
      setLockerLocked(false);

      const [res, histRes] = await Promise.all([
        lockerFetch(`${BACKEND_URL}/meetings`),
        lockerFetch(`${BACKEND_URL}/meeting-history`).catch(() => null),
      ]);

      if (res.status === 423 || histRes?.status === 423) {
        setLockerLocked(true);
        setMeetings([]);
        setHistory([]);
        return;
      }
      if (res.status === 401 || res.status === 403) {
        setAuthRequired(true);
        throw new Error("Your Smart Locker authentication expired. Sign in again to continue.");
      }
      if (!res.ok) {
        let detail = "";
        try {
          const payload = await res.json();
          detail = payload?.detail || "";
        } catch {
          /* ignore */
        }
        throw new Error(
          detail
            ? `Failed to load meetings (${res.status}): ${detail}`
            : `Failed to load meetings (${res.status})`,
        );
      }

      const data = await res.json();
      const meetingsArray = Array.isArray(data.meetings) ? data.meetings : Array.isArray(data) ? data : [];
      meetingsArray.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      setMeetings(meetingsArray);

      if (histRes?.ok) {
        const histData = await histRes.json().catch(() => ({}));
        setHistory(Array.isArray(histData.history) ? histData.history : []);
      } else {
        setHistory([]);
      }
    } catch (err) {
      const msg = err?.message || "Unable to reach the Smart Meeting Locker service.";
      if (/signed-in portal|session expired|sign in/i.test(msg)) {
        setAuthRequired(true);
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [signInUrl]);

  useEffect(() => {
    receiveLockerToken();
    const timer = setTimeout(() => {
      void fetchMeetings();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchMeetings]);

  const openPasswordModal = (mode, targetMeetingId = null) => {
    setPasswordModalMode(mode);
    setPendingRecordingId(targetMeetingId);
    setCurrentLockerPassword("");
    setNewLockerPassword("");
    setConfirmLockerPassword("");
    setShowCurrentPw(false);
    setShowNewPw(false);
    setPasswordModalError("");
    setPasswordModalSuccess("");
  };

  const handleOpenHistoryRecording = (meetingId) => {
    openPasswordModal(hasPassword ? "open-verify" : "open-setup", meetingId);
  };

  const closePasswordModal = () => {
    if (savingPassword) return;
    setPasswordModalMode(null);
    setPendingRecordingId(null);
    setCurrentLockerPassword("");
    setNewLockerPassword("");
    setConfirmLockerPassword("");
    setPasswordModalError("");
    setPasswordModalSuccess("");
  };

  const performLock = async (password = null) => {
    const res = await lockerFetch(`${BACKEND_URL}/locker/lock`, {
      method: "POST",
      ...(password !== null
        ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ password }),
          }
        : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || "Could not lock Smart Meeting Locker.");
    }
    setHasPassword(Boolean(data.has_password));
    setLockerLocked(true);
    setUnlockPassword("");
    setUnlockError("");
    setMeetings([]);
    setHistory([]);
  };

  const handleLockLocker = async () => {
    setError("");
    if (!hasPassword) {
      openPasswordModal("first-lock");
      return;
    }
    try {
      await performLock();
    } catch (err) {
      setError(err?.message || "Could not lock Smart Meeting Locker.");
    }
  };

  const handlePasswordModalSubmit = async (e) => {
    e.preventDefault();
    setPasswordModalError("");
    setPasswordModalSuccess("");

    if (passwordModalMode === "open-verify") {
      if (!currentLockerPassword) {
        setPasswordModalError("Enter your Smart Locker password to open this recording.");
        return;
      }
      setSavingPassword(true);
      try {
        const res = await lockerFetch(`${BACKEND_URL}/locker/unlock`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: currentLockerPassword }),
        });
        if (res.status === 401) {
          window.location.href = signInUrl;
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || "Incorrect Smart Locker password. Please try again.");
        }
        const targetId = pendingRecordingId;
        setCurrentLockerPassword("");
        setPasswordModalMode(null);
        setPendingRecordingId(null);
        if (targetId) {
          navigate(`/meeting/${targetId}`);
        }
      } catch (err) {
        if (/signed-in portal|session expired/i.test(err?.message || "")) {
          window.location.href = signInUrl;
          return;
        }
        setPasswordModalError(err?.message || "Incorrect Smart Locker password. Please try again.");
      } finally {
        setSavingPassword(false);
      }
      return;
    }

    if (passwordModalMode === "change" && !currentLockerPassword) {
      setPasswordModalError("Enter your current Smart Locker password.");
      return;
    }
    if (!newLockerPassword || !newLockerPassword.trim()) {
      setPasswordModalError("Password cannot be empty.");
      return;
    }
    if (newLockerPassword.length < 6) {
      setPasswordModalError("Password must be at least 6 characters.");
      return;
    }
    if (newLockerPassword.length > 128) {
      setPasswordModalError("Password must be 128 characters or fewer.");
      return;
    }
    if (newLockerPassword !== confirmLockerPassword) {
      setPasswordModalError("Passwords do not match.");
      return;
    }
    if (passwordModalMode === "change" && newLockerPassword === currentLockerPassword) {
      setPasswordModalError("New password must be different from your current password.");
      return;
    }

    setSavingPassword(true);
    try {
      if (passwordModalMode === "first-lock") {
        await performLock(newLockerPassword);
        setPasswordModalMode(null);
        return;
      }

      const res = await lockerFetch(`${BACKEND_URL}/locker/password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(passwordModalMode === "change" ? { current_password: currentLockerPassword } : {}),
          new_password: newLockerPassword,
        }),
      });
      if (res.status === 401) {
        window.location.href = signInUrl;
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Could not update Smart Locker password.");
      }
      setHasPassword(true);
      setCurrentLockerPassword("");
      setNewLockerPassword("");
      setConfirmLockerPassword("");
      if (passwordModalMode === "open-setup") {
        const targetId = pendingRecordingId;
        setPasswordModalMode(null);
        setPendingRecordingId(null);
        if (targetId) {
          navigate(`/meeting/${targetId}`);
        }
        return;
      }
      setPasswordModalSuccess(data.message || "Smart Locker password updated.");
    } catch (err) {
      setPasswordModalError(err?.message || "Could not update Smart Locker password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleUnlockLocker = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    setUnlockError("");
    setError("");
    if (hasPassword && !unlockPassword) {
      setUnlockError("Enter your Smart Locker password to unlock.");
      return;
    }
    setUnlocking(true);
    try {
      const res = await lockerFetch(`${BACKEND_URL}/locker/unlock`, {
        method: "POST",
        ...(hasPassword
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ password: unlockPassword }),
            }
          : {}),
      });
      if (res.status === 401) {
        window.location.href = signInUrl;
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Failed to unlock Smart Meeting Locker.");
      }
      setUnlockPassword("");
      setUnlockError("");
      await fetchMeetings();
    } catch (err) {
      if (/signed-in portal|session expired/i.test(err?.message || "")) {
        window.location.href = signInUrl;
        return;
      }
      if (hasPassword) {
        setUnlockError(err?.message || "Incorrect Smart Locker password.");
      } else {
        setError(err?.message || "Failed to unlock Smart Meeting Locker.");
      }
    } finally {
      setUnlocking(false);
    }
  };

  const handleDelete = async (e, id) => {
    e.preventDefault();
    e.stopPropagation();
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    try {
      const res = await lockerFetch(`${BACKEND_URL}/delete-meeting/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setMeetings((prev) => prev.filter((m) => m.meeting_id !== id));
        setConfirmDeleteId(null);
      } else if (res.status === 409) {
        setError("The recording is currently in use. Try deleting it again shortly.");
      } else {
        setError("Failed to delete meeting recording.");
      }
    } catch (err) {
      setError(err?.message || "Failed to delete meeting recording.");
    }
  };

  // Match real attendance metadata (duration & participant count) when linked to saved_meeting_id
  const historyBySavedId = useMemo(() => {
    const map = new Map();
    for (const h of history) {
      if (h.saved_meeting_id && !map.has(h.saved_meeting_id)) {
        map.set(h.saved_meeting_id, h);
      }
    }
    return map;
  }, [history]);

  const normalizedSearch = search.trim().toLowerCase();

  const filteredRecordings = useMemo(() => {
    return meetings
      .filter((m) => {
        if (normalizedSearch && !(m.meeting_name || "").toLowerCase().includes(normalizedSearch)) {
          return false;
        }
        if (filterTab === "owned") return Boolean(m.is_owner);
        if (filterTab === "shared") return !m.is_owner;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "oldest") return new Date(a.created_at) - new Date(b.created_at);
        if (sortBy === "name") return (a.meeting_name || "").localeCompare(b.meeting_name || "");
        return new Date(b.created_at) - new Date(a.created_at);
      });
  }, [meetings, normalizedSearch, filterTab, sortBy]);

  const filteredHistory = useMemo(() => {
    return history
      .filter((h) => {
        if (!normalizedSearch) return true;
        return (
          (h.meeting_name || "").toLowerCase().includes(normalizedSearch) ||
          (h.host_name || "").toLowerCase().includes(normalizedSearch)
        );
      })
      .sort((a, b) => {
        if (sortBy === "oldest") return new Date(a.started_at) - new Date(b.started_at);
        if (sortBy === "name") return (a.meeting_name || "").localeCompare(b.meeting_name || "");
        return new Date(b.started_at) - new Date(a.started_at);
      });
  }, [history, normalizedSearch, sortBy]);

  const formatDate = (dateStr) => {
    if (!dateStr) return "";
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const formatDuration = (seconds) => {
    if (!seconds || seconds <= 0) return "";
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  };

  if (authRedirecting) {
    return (
      <ConnectVeeLoader
        fullscreen
        size="lg"
        message="Authorizing Smart Meeting Locker..."
        submessage="Redirecting to ConnectVee Sign In"
      />
    );
  }

  const isScrollableHistoryView = !lockerLocked && !error && !loading && sectionTab === "history";

  return (
    <div
      data-theme={theme}
      className={`min-h-screen w-full bg-[var(--cv-bg)] font-[Inter] text-[var(--cv-text)] px-4 py-6 sm:px-6 md:px-10 md:py-8 transition-colors duration-250 ${
        isScrollableHistoryView
          ? "flex flex-col md:h-screen md:overflow-hidden overflow-y-auto"
          : "overflow-y-auto"
      }`}
    >
      <div
        className={`w-full max-w-5xl mx-auto ${
          isScrollableHistoryView ? "flex flex-col gap-6 flex-1 min-h-0" : "space-y-6"
        }`}
      >
        {/* Top Workspace Header */}
        <header
          className="shrink-0 rounded-[24px] border border-[var(--cv-border-strong)] bg-[var(--cv-surface)] px-5 py-4 flex flex-wrap items-center justify-between gap-4"
          style={{ boxShadow: "var(--cv-shadow)" }}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <a
              href={dashboardUrl}
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-[var(--cv-surface-muted)] hover:bg-[var(--cv-surface-hover)] border border-[var(--cv-border)] transition-all text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] shrink-0"
              title="Back to Dashboard"
              aria-label="Back to Dashboard"
            >
              <ArrowLeft size={18} />
            </a>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="cv-display text-xl sm:text-2xl font-bold tracking-tight">
                  Smart Meeting Locker
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-[var(--cv-accent-soft)] text-[var(--cv-accent)]">
                  <ShieldCheck size={11} /> Firebase Scoped
                </span>
              </div>
              <p className="text-[var(--cv-text-muted)] text-xs sm:text-sm truncate mt-0.5">
                {user.displayName ? `Workspace for ${user.displayName}` : "Private recordings, timestamped transcripts, and AI summaries."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {!lockerLocked ? (
              <button
                type="button"
                onClick={handleLockLocker}
                title="Lock Smart Meeting Locker"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--cv-surface-muted)] hover:bg-[var(--cv-surface-hover)] border border-[var(--cv-border-strong)] text-xs font-semibold text-[var(--cv-text)] cursor-pointer transition-colors"
              >
                <Lock size={13} style={{ color: "var(--cv-accent)" }} />
                <span className="hidden sm:inline">Lock Locker</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-amber-500/35 bg-amber-500/12 text-amber-500 text-xs font-semibold">
                <Lock size={13} /> Locked
              </span>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${isDark ? "light" : "dark"} theme`}
              className="w-9 h-9 flex items-center justify-center rounded-full bg-[var(--cv-surface-muted)] hover:bg-[var(--cv-surface-hover)] border border-[var(--cv-border-strong)] text-[var(--cv-text)] cursor-pointer transition-colors"
            >
              {isDark ? <Sun size={15} style={{ color: "var(--cv-accent)" }} /> : <Moon size={15} />}
            </button>

            <a
              href={dashboardUrl}
              title="Go to ConnectVee Dashboard"
              aria-label="Go to ConnectVee Dashboard"
              className="hidden sm:flex items-center bg-[var(--cv-surface-muted)] hover:bg-[var(--cv-surface-hover)] border border-[var(--cv-border)] hover:border-[var(--cv-border-strong)] rounded-full px-3 py-1.5 transition-colors"
            >
              <ConnectVeeEmblem darkSurface={isDark} size={20} />
            </a>

            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setShowProfileMenu((p) => !p)}
                aria-label="Account menu"
                className="w-9 h-9 rounded-full bg-[var(--cv-accent)] hover:bg-[var(--cv-accent-hover)] flex items-center justify-center text-[11px] font-bold tracking-wide text-white cursor-pointer transition-colors shadow-xs"
              >
                {initials}
              </button>

              {showProfileMenu && (
                <div
                  className="absolute right-0 top-full mt-2 w-64 bg-[var(--cv-surface)] border border-[var(--cv-border-strong)] rounded-2xl p-3 z-50"
                  style={{ boxShadow: "var(--cv-shadow)" }}
                >
                  <div className="flex items-center gap-3 px-2 py-2 mb-1">
                    <div className="w-9 h-9 rounded-full bg-[var(--cv-accent)] flex items-center justify-center text-[11px] font-bold text-white shrink-0">
                      {initials}
                    </div>
                    <div className="overflow-hidden">
                      <div className="text-[var(--cv-text)] text-sm font-semibold truncate">
                        {user.displayName || "Authenticated User"}
                      </div>
                      {user.email && (
                        <div className="text-[var(--cv-text-muted)] text-xs truncate">
                          {user.email}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="h-px bg-[var(--cv-border)] my-1.5" />
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      openPasswordModal(hasPassword ? "change" : "set");
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)] transition-all text-xs font-medium cursor-pointer"
                  >
                    <KeyRound size={14} />
                    {hasPassword ? "Change Locker Password" : "Set Locker Password"}
                  </button>
                  <a
                    href={dashboardUrl}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)] transition-all text-xs font-medium"
                  >
                    <ArrowLeft size={14} />
                    Back to Dashboard
                  </a>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-red-500 hover:bg-red-500/10 transition-all text-xs font-medium cursor-pointer"
                  >
                    <LogOut size={14} />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* User Profile & Library Summary */}
        {!lockerLocked && !authRequired && (
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl border border-[var(--cv-border)] bg-[var(--cv-surface)] text-xs">
            <div className="flex flex-wrap items-center gap-2 text-[var(--cv-text-muted)] min-w-0">
              <span className="font-semibold text-[var(--cv-text)] truncate">
                {user.displayName || "ConnectVee Account"}
              </span>
              {user.email && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{user.email}</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[var(--cv-text-muted)]">
              <span>{meetings.length} saved recording{meetings.length === 1 ? "" : "s"}</span>
              <span>·</span>
              <span>{history.length} recent session{history.length === 1 ? "" : "s"}</span>
            </div>
          </div>
        )}

        {/* Locked View */}
        {lockerLocked ? (
          <div
            className="text-center py-16 bg-[var(--cv-surface)] border border-[var(--cv-border-strong)] rounded-[24px] p-8 max-w-lg mx-auto my-8 space-y-4"
            style={{ boxShadow: "var(--cv-shadow)" }}
          >
            <div className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center bg-[var(--cv-accent-soft)] text-[var(--cv-accent)]">
              <Lock size={24} />
            </div>
            <h2 className="cv-display text-xl font-bold">Smart Meeting Locker is Locked</h2>
            <p className="text-xs sm:text-sm text-[var(--cv-text-muted)] leading-relaxed max-w-sm mx-auto">
              Private video recordings, transcripts, AI summaries, and attendance history are protected and hidden while locked.
            </p>
            {hasPassword ? (
              <form onSubmit={handleUnlockLocker} className="space-y-3 max-w-xs mx-auto pt-1 text-left">
                <div className="relative">
                  <input
                    type={showUnlockPassword ? "text" : "password"}
                    value={unlockPassword}
                    onChange={(e) => {
                      setUnlockPassword(e.target.value);
                      if (unlockError) setUnlockError("");
                    }}
                    placeholder="Enter Smart Locker password"
                    autoFocus
                    aria-label="Smart Locker password"
                    className="w-full bg-[var(--cv-input-bg)] border border-[var(--cv-border-strong)] rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-[var(--cv-text)] placeholder:text-[var(--cv-text-subtle)] focus:outline-none focus:border-[var(--cv-accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowUnlockPassword((prev) => !prev)}
                    aria-label={showUnlockPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] cursor-pointer"
                  >
                    {showUnlockPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                {unlockError && (
                  <p role="alert" className="text-xs font-medium text-red-500">
                    {unlockError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={unlocking}
                  className="w-full inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-xs font-semibold bg-[var(--cv-accent)] hover:bg-[var(--cv-accent-hover)] text-white cursor-pointer disabled:opacity-60 transition-colors"
                >
                  <Unlock size={14} />
                  {unlocking ? "Verifying password..." : "Unlock Smart Locker"}
                </button>
                <div className="text-center pt-0.5">
                  <a
                    href={`${LOGIN_APP_URL}/dashboard?lockerAction=reset-password&theme=${encodeURIComponent(theme)}`}
                    className="text-xs font-medium text-[var(--cv-accent)] hover:underline"
                  >
                    Forgot Locker password?
                  </a>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={handleUnlockLocker}
                disabled={unlocking}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-xs font-semibold bg-[var(--cv-accent)] hover:bg-[var(--cv-accent-hover)] text-white cursor-pointer disabled:opacity-60 transition-colors"
              >
                <Unlock size={14} />
                {unlocking ? "Verifying identity..." : "Unlock with ConnectVee Identity"}
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Tabs + Search + Sort + Filter Controls */}
            <div className="shrink-0 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-xl bg-[var(--cv-surface)] border border-[var(--cv-border-strong)] p-1">
                  {[
                    { id: "recordings", label: `Saved Recordings (${meetings.length})`, icon: Video },
                    { id: "history", label: `Recent Meeting History (${history.length})`, icon: Clock },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const active = sectionTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSectionTab(tab.id)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          active
                            ? "bg-[var(--cv-accent)] text-white shadow-xs"
                            : "text-[var(--cv-text-muted)] hover:text-[var(--cv-text)]"
                        }`}
                      >
                        <Icon size={13} />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    aria-label="Sort items"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="bg-[var(--cv-surface)] border border-[var(--cv-border-strong)] rounded-xl px-3.5 py-2 text-xs font-medium text-[var(--cv-text)] focus:outline-none focus:border-[var(--cv-accent)] cursor-pointer"
                  >
                    <option value="newest">Newest First</option>
                    <option value="oldest">Oldest First</option>
                    <option value="name">Title A–Z</option>
                  </select>

                  {sectionTab === "recordings" && (
                    <div className="inline-flex rounded-xl bg-[var(--cv-surface)] border border-[var(--cv-border-strong)] p-1 shrink-0">
                      {[
                        { id: "all", label: `All (${meetings.length})` },
                        { id: "owned", label: `My Recordings (${meetings.filter((m) => m.is_owner).length})` },
                        { id: "shared", label: `Shared (${meetings.filter((m) => !m.is_owner).length})` },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setFilterTab(tab.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                            filterTab === tab.id
                              ? "bg-[var(--cv-accent)] text-white shadow-xs"
                              : "text-[var(--cv-text-muted)] hover:text-[var(--cv-text)]"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Search Input */}
              <div className="relative">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--cv-text-subtle)] pointer-events-none"
                />
                <input
                  type="text"
                  placeholder={
                    sectionTab === "recordings"
                      ? "Search saved recordings by meeting title..."
                      : "Search meeting history by title or host..."
                  }
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full bg-[var(--cv-surface)] border border-[var(--cv-border-strong)] rounded-xl pl-10 pr-10 py-2.5 text-sm text-[var(--cv-text)] placeholder:text-[var(--cv-text-subtle)] focus:outline-none focus:border-[var(--cv-accent)] transition-colors"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            {/* Loading / Error / Empty / Data Views */}
            {loading ? (
              <ConnectVeeLoader
                size="md"
                message="Loading Smart Meeting Locker..."
                submessage="Verifying Firebase identity and loading recordings"
                className="py-16 rounded-[24px] border border-[var(--cv-border)] bg-[var(--cv-surface)]"
              />
            ) : error ? (
              <div
                className="text-center py-14 bg-[var(--cv-surface)] border border-red-500/25 rounded-[24px] p-6"
                style={{ boxShadow: "var(--cv-shadow)" }}
              >
                <div className="w-12 h-12 rounded-2xl mx-auto mb-3 flex items-center justify-center bg-red-500/12 text-red-500">
                  {authRequired ? <LogIn size={22} /> : <RefreshCw size={22} />}
                </div>
                <h2 className="text-base font-semibold text-[var(--cv-text)] mb-1.5">
                  {authRequired
                    ? "Sign In Required for Smart Meeting Locker"
                    : "Unable to Load Smart Meeting Locker"}
                </h2>
                <p className="text-xs text-[var(--cv-text-muted)] mb-5 max-w-md mx-auto leading-relaxed">
                  {error}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {authRequired && (
                    <a
                      href={signInUrl}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold bg-[var(--cv-accent)] text-white hover:bg-[var(--cv-accent-hover)]"
                    >
                      <LogIn size={14} />
                      Sign In to Smart Locker
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void fetchMeetings()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold bg-[var(--cv-surface-muted)] border border-[var(--cv-border-strong)] text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)] cursor-pointer"
                  >
                    <RefreshCw size={13} />
                    Retry
                  </button>
                  <a
                    href={dashboardUrl}
                    className="px-4 py-2.5 rounded-full text-xs font-medium bg-[var(--cv-surface-muted)] border border-[var(--cv-border)] text-[var(--cv-text-muted)] hover:text-[var(--cv-text)]"
                  >
                    Return to Dashboard
                  </a>
                </div>
              </div>
            ) : sectionTab === "history" ? (
              filteredHistory.length === 0 ? (
                <div className="text-center py-16 bg-[var(--cv-surface)] border border-dashed border-[var(--cv-border-strong)] rounded-[24px] px-4">
                  <Clock size={40} className="mx-auto text-[var(--cv-text-subtle)] mb-3" />
                  <p className="text-sm font-semibold mb-1">
                    {normalizedSearch ? "No matching recent meetings" : "No Recent Meeting History"}
                  </p>
                  <p className="text-xs text-[var(--cv-text-muted)] max-w-sm mx-auto">
                    {normalizedSearch
                      ? "Try clearing or changing your search terms."
                      : "Meetings you host or attend will appear here with session timestamps and attendance details."}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-3 max-h-[60vh] md:max-h-none md:flex-1 md:min-h-0 overflow-y-auto pr-1.5 pb-1 scroll-smooth">
                  {filteredHistory.map((h) => {
                    const hasRecording = Boolean(h.has_recording && h.saved_meeting_id);
                    return (
                      <div
                        key={h.history_id}
                        role={hasRecording ? "button" : undefined}
                        tabIndex={hasRecording ? 0 : undefined}
                        onClick={
                          hasRecording
                            ? () => handleOpenHistoryRecording(h.saved_meeting_id)
                            : undefined
                        }
                        onKeyDown={
                          hasRecording
                            ? (e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  handleOpenHistoryRecording(h.saved_meeting_id);
                                }
                              }
                            : undefined
                        }
                        className={`flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl bg-[var(--cv-surface)] border border-[var(--cv-border)] transition-all ${
                          hasRecording
                            ? "hover:border-[var(--cv-accent)] cursor-pointer group"
                            : "hover:border-[var(--cv-border-strong)]"
                        }`}
                      >
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold truncate">{h.meeting_name}</h3>
                            <span className="cv-mono text-[10px] uppercase px-2.5 py-0.5 rounded-full bg-[var(--cv-accent-soft)] text-[var(--cv-accent)] font-semibold">
                              {h.attendance_status}
                            </span>
                            {h.has_recording ? (
                              <span className="cv-mono text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 font-medium">
                                Recorded
                              </span>
                            ) : (
                              <span className="cv-mono text-[10px] px-2.5 py-0.5 rounded-full bg-[var(--cv-surface-muted)] text-[var(--cv-text-muted)] border border-[var(--cv-border)]">
                                Attended · Not recorded
                              </span>
                            )}
                            {h.has_summary && (
                              <span className="inline-flex items-center gap-1 cv-mono text-[10px] px-2.5 py-0.5 rounded-full bg-[var(--cv-surface-muted)] border border-[var(--cv-border)]">
                                <Sparkles size={10} /> AI Summary
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--cv-text-muted)]">
                            <span className="inline-flex items-center gap-1">
                              <Calendar size={12} /> {formatDate(h.started_at)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock size={12} />{" "}
                              {h.duration_seconds > 0
                                ? formatDuration(h.duration_seconds)
                                : "Session recorded"}
                            </span>
                            {h.host_name && <span>Host: {h.host_name}</span>}
                            <span className="inline-flex items-center gap-1">
                              <Users size={12} /> {h.participant_count} participant
                              {h.participant_count === 1 ? "" : "s"}
                            </span>
                          </div>
                        </div>
                        {hasRecording && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenHistoryRecording(h.saved_meeting_id);
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[var(--cv-accent)] text-white group-hover:bg-[var(--cv-accent-hover)] shrink-0 cursor-pointer transition-colors"
                          >
                            <Play size={12} />
                            Open Recording
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            ) : filteredRecordings.length === 0 ? (
              <div className="text-center py-16 bg-[var(--cv-surface)] border border-dashed border-[var(--cv-border-strong)] rounded-[24px] px-4">
                <FileText size={42} className="mx-auto text-[var(--cv-text-subtle)] mb-3" />
                <p className="text-sm font-semibold mb-1">
                  {normalizedSearch
                    ? "No Saved Recordings Match Your Search"
                    : filterTab === "shared"
                      ? "No Shared Recordings Yet"
                      : "No Saved Recordings Yet"}
                </p>
                <p className="text-xs text-[var(--cv-text-muted)] max-w-sm mx-auto">
                  {normalizedSearch
                    ? "Try clearing or adjusting your search query or filter."
                    : filterTab === "shared"
                      ? "Recordings shared with your ConnectVee account will appear here."
                      : "Record a meeting with participant consent to store playback, transcripts, and AI summaries here."}
                </p>
              </div>
            ) : (
              <div className="grid gap-3">
                {filteredRecordings.map((m) => {
                  const linkedHistory = historyBySavedId.get(m.meeting_id);
                  const durLabel = linkedHistory?.duration_seconds
                    ? formatDuration(linkedHistory.duration_seconds)
                    : "";
                  return (
                    <Link
                      key={m.meeting_id}
                      to={`/meeting/${m.meeting_id}`}
                      className="group flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl bg-[var(--cv-surface)] border border-[var(--cv-border)] hover:border-[var(--cv-accent)] transition-all cursor-pointer"
                      style={{ boxShadow: "var(--cv-shadow)" }}
                    >
                      <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
                        <div
                          className="w-11 h-11 rounded-xl flex items-center justify-center border shrink-0"
                          style={{
                            background: "var(--cv-accent-soft)",
                            borderColor: "var(--cv-border)",
                            color: "var(--cv-accent)",
                          }}
                        >
                          <Video size={20} />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold truncate">
                              {m.meeting_name}
                            </h3>
                            <span
                              className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full"
                              style={
                                m.is_owner
                                  ? {
                                      background: "rgba(22, 163, 106, 0.14)",
                                      color: "var(--cv-emerald)",
                                    }
                                  : {
                                      background: "var(--cv-accent-soft)",
                                      color: "var(--cv-accent)",
                                    }
                              }
                            >
                              {m.is_owner ? "Owner" : "Shared with me"}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5 text-xs text-[var(--cv-text-muted)]">
                            <span className="inline-flex items-center gap-1.5">
                              <Calendar size={12} />
                              {formatDate(m.created_at)}
                            </span>
                            {durLabel && (
                              <span className="inline-flex items-center gap-1">
                                <Clock size={12} />
                                {durLabel}
                              </span>
                            )}
                            {linkedHistory?.participant_count > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <Users size={12} />
                                {linkedHistory.participant_count} participant
                                {linkedHistory.participant_count === 1 ? "" : "s"}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {m.video_url ? (
                              <span className="cv-mono text-[10px] px-2.5 py-0.5 rounded-full border border-emerald-500/25 bg-emerald-500/12 text-emerald-500">
                                Recording ready
                              </span>
                            ) : (
                              <span className="cv-mono text-[10px] px-2.5 py-0.5 rounded-full border border-[var(--cv-border)] text-[var(--cv-text-subtle)]">
                                Metadata only
                              </span>
                            )}
                            {(m.has_transcript || m.transcript) && (
                              <span className="cv-mono text-[10px] px-2.5 py-0.5 rounded-full border border-[var(--cv-border)] bg-[var(--cv-surface-muted)]">
                                Transcript ready
                              </span>
                            )}
                            {(m.has_summary || m.summary) && (
                              <span className="inline-flex items-center gap-1 cv-mono text-[10px] px-2.5 py-0.5 rounded-full border border-[var(--cv-border)] bg-[var(--cv-surface-muted)]">
                                <Sparkles size={10} /> AI Summary ready
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[var(--cv-accent)] text-white group-hover:bg-[var(--cv-accent-hover)] transition-colors">
                          <Play size={12} />
                          Open
                        </span>
                        {m.is_owner && (
                          <div
                            className="flex items-center gap-1.5"
                            onClick={(e) => e.preventDefault()}
                          >
                            {confirmDeleteId === m.meeting_id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => handleDelete(e, m.meeting_id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-500 cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-[var(--cv-surface-muted)] text-[var(--cv-text-muted)] text-xs cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => handleDelete(e, m.meeting_id)}
                                aria-label={`Delete ${m.meeting_name}`}
                                className="w-9 h-9 rounded-full flex items-center justify-center text-red-500/70 hover:text-red-500 hover:bg-red-500/10 transition-all cursor-pointer"
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {passwordModalMode && (
        <div
          onClick={closePasswordModal}
          role="dialog"
          aria-modal="true"
          aria-label="Smart Locker Password"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[24px] border border-[var(--cv-border-strong)] bg-[var(--cv-surface)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[var(--cv-accent-soft)] text-[var(--cv-accent)] flex items-center justify-center shrink-0">
                  <KeyRound size={17} />
                </div>
                <div>
                  <h2 className="cv-display text-lg font-bold">
                    {passwordModalMode === "first-lock"
                      ? "Set Smart Locker Password"
                      : passwordModalMode === "change"
                        ? "Change Locker Password"
                        : passwordModalMode === "open-verify"
                          ? "Enter Locker Password"
                          : passwordModalMode === "open-setup"
                            ? "Create Locker Password"
                            : "Set Locker Password"}
                  </h2>
                  <p className="text-xs text-[var(--cv-text-muted)]">
                    {passwordModalMode === "first-lock"
                      ? "Protect your recordings with a password before locking for the first time."
                      : passwordModalMode === "change"
                        ? "Verify your current password to update your Smart Locker password."
                        : passwordModalMode === "open-verify"
                          ? "Verify your Smart Locker password to open this recording."
                          : passwordModalMode === "open-setup"
                            ? "Create and confirm a password (at least 6 characters) before opening this recording."
                            : "Create a password (at least 6 characters) to protect your locked recordings."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closePasswordModal}
                aria-label="Close password modal"
                className="p-1.5 rounded-lg text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handlePasswordModalSubmit} className="space-y-3">
              {(passwordModalMode === "change" || passwordModalMode === "open-verify") && (
                <div>
                  <label className="block cv-mono text-[10px] uppercase tracking-wider text-[var(--cv-text-muted)] mb-1">
                    {passwordModalMode === "open-verify" ? "Smart Locker Password" : "Current Password"}
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrentPw ? "text" : "password"}
                      value={currentLockerPassword}
                      onChange={(e) => {
                        setCurrentLockerPassword(e.target.value);
                        setPasswordModalError("");
                      }}
                      placeholder={
                        passwordModalMode === "open-verify"
                          ? "Enter Smart Locker password"
                          : "Enter current password"
                      }
                      autoFocus
                      className="w-full bg-[var(--cv-input-bg)] border border-[var(--cv-border-strong)] rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-[var(--cv-text)] focus:outline-none focus:border-[var(--cv-accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPw((prev) => !prev)}
                      aria-label={showCurrentPw ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] cursor-pointer"
                    >
                      {showCurrentPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              )}

              {passwordModalMode !== "open-verify" && (
                <>
                  <div>
                    <label className="block cv-mono text-[10px] uppercase tracking-wider text-[var(--cv-text-muted)] mb-1">
                      {passwordModalMode === "change" ? "New Password" : "Password"}
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPw ? "text" : "password"}
                        value={newLockerPassword}
                        onChange={(e) => {
                          setNewLockerPassword(e.target.value);
                          setPasswordModalError("");
                        }}
                        placeholder="At least 6 characters"
                        autoFocus={passwordModalMode !== "change"}
                        className="w-full bg-[var(--cv-input-bg)] border border-[var(--cv-border-strong)] rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-[var(--cv-text)] focus:outline-none focus:border-[var(--cv-accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw((prev) => !prev)}
                        aria-label={showNewPw ? "Hide password" : "Show password"}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] cursor-pointer"
                      >
                        {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block cv-mono text-[10px] uppercase tracking-wider text-[var(--cv-text-muted)] mb-1">
                      Confirm Password
                    </label>
                    <input
                      type={showNewPw ? "text" : "password"}
                      value={confirmLockerPassword}
                      onChange={(e) => {
                        setConfirmLockerPassword(e.target.value);
                        setPasswordModalError("");
                      }}
                      placeholder="Re-enter password"
                      className="w-full bg-[var(--cv-input-bg)] border border-[var(--cv-border-strong)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--cv-text)] focus:outline-none focus:border-[var(--cv-accent)]"
                    />
                  </div>
                </>
              )}

              {passwordModalError && (
                <p role="alert" className="text-xs font-medium text-red-500">
                  {passwordModalError}
                </p>
              )}
              {passwordModalSuccess && (
                <p role="status" className="text-xs font-medium text-emerald-500">
                  {passwordModalSuccess}
                </p>
              )}

              {passwordModalMode === "open-verify" && (
                <div className="text-left pt-0.5">
                  <a
                    href={`${LOGIN_APP_URL}/dashboard?lockerAction=reset-password&theme=${encodeURIComponent(theme)}`}
                    className="text-xs font-medium text-[var(--cv-accent)] hover:underline"
                  >
                    Forgot Locker password?
                  </a>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closePasswordModal}
                  className="px-4 py-2 rounded-full border border-[var(--cv-border)] text-xs font-medium text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] cursor-pointer"
                >
                  {passwordModalSuccess ? "Close" : "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="px-5 py-2 rounded-full bg-[var(--cv-accent)] hover:bg-[var(--cv-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingPassword
                    ? passwordModalMode === "open-verify"
                      ? "Verifying..."
                      : "Saving..."
                    : passwordModalMode === "first-lock"
                      ? "Set Password & Lock"
                      : passwordModalMode === "change"
                        ? "Update Password"
                        : passwordModalMode === "open-verify"
                          ? "Verify & Open"
                          : passwordModalMode === "open-setup"
                            ? "Create Password & Open"
                            : "Save Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
