import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  PlaySquare,
  FileText,
  Languages,
  Sun,
  Moon,
  RefreshCw,
  Download,
  Search,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  KeyRound,
  X,
} from "lucide-react";
import {
  getStoredLockerToken,
  lockerFetch,
  receiveLockerToken,
  requestMediaTicket,
} from "../features/locker/session";
import ShareControls from "../features/locker/ShareControls";
import { BACKEND_URL, LOGIN_APP_URL } from "../config/networkConfig";
import { useTheme } from "../features/theme.jsx";
import ConnectVeeLoader, { ConnectVeeEmblem } from "../components/ConnectVeeLoader";

const LANGUAGES = {
  en: "English",
  ta: "Tamil (தமிழ்)",
  te: "Telugu (తెలుగు)",
  hi: "Hindi (हिन्दी)",
  ja: "Japanese (日本語)",
  ko: "Korean (한국어)",
  zh: "Chinese (中文)",
  es: "Spanish (Español)",
  fr: "French (Français)",
  de: "German (Deutsch)",
  ar: "Arabic (العربية)",
  pt: "Portuguese (Português)",
  ru: "Russian (Русский)",
};

const formatSummaryText = (text) => {
  if (!text) return null;
  const lines = text.split("\n");
  const elements = [];

  lines.forEach((line, index) => {
    const trimmedLine = line.trim();
    if (!trimmedLine) {
      elements.push(<br key={`br-${index}`} />);
      return;
    }
    if (trimmedLine.startsWith("## ")) {
      const headerText = trimmedLine.replace("## ", "");
      if (headerText.toLowerCase() === "summary") return;
      elements.push(
        <div
          key={`h-${index}`}
          className="font-bold text-lg mt-4 mb-2 text-[var(--cv-text)]"
        >
          {headerText}
        </div>,
      );
      return;
    }
    if (trimmedLine.startsWith("**") && trimmedLine.endsWith("**")) {
      const boldText = trimmedLine.replace(/\*\*/g, "");
      if (boldText.toLowerCase() === "summary") return;
      elements.push(
        <div
          key={`b-${index}`}
          className="font-bold text-lg mt-4 mb-2 text-[var(--cv-text)]"
        >
          {boldText}
        </div>,
      );
      return;
    }
    if (trimmedLine.startsWith("- ") || trimmedLine.startsWith("• ")) {
      const bulletText = trimmedLine.substring(2);
      elements.push(
        <div
          key={`li-${index}`}
          className="pl-4 mb-1 relative before:content-['•'] before:absolute before:left-0 before:text-emerald-400"
        >
          {bulletText}
        </div>,
      );
      return;
    }
    elements.push(
      <div key={`p-${index}`} className="mb-2">
        {trimmedLine}
      </div>,
    );
  });
  return elements;
};

function parseTimestampSeconds(stamp = "") {
  const parts = String(stamp).trim().split(":").map((n) => Number(n));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return null;
}

const formatTranscriptText = (text, { canSeek = false, currentSeconds = -1, onSeekTimestamp } = {}) => {
  if (!text) return null;
  const parsed = text.split("\n").map((rawLine, index) => {
    const trimmedLine = rawLine.trim();
    if (!trimmedLine) return null;
    const match = trimmedLine.match(/^\[(.*?)\]\s+(.*?):\s+(.*)$/);
    if (!match) {
      return { index, raw: trimmedLine };
    }
    const timestamp = match[1];
    const seconds = parseTimestampSeconds(timestamp);
    return { index, timestamp, seconds, speaker: match[2], content: match[3] };
  }).filter(Boolean);

  let activeIndex = -1;
  if (currentSeconds >= 0) {
    for (const row of parsed) {
      if (row.seconds !== null && row.seconds !== undefined && row.seconds <= currentSeconds + 0.5) {
        activeIndex = row.index;
      }
    }
  }

  return parsed.map((entry) => {
    if (entry.raw !== undefined) {
      return (
        <div key={`trans-${entry.index}`} className="mb-2 text-[var(--cv-text-muted)] text-sm italic">
          {entry.raw}
        </div>
      );
    }
    const isHost = entry.speaker.toLowerCase().includes("host");
    const isActive = entry.index === activeIndex;
    const seekable = canSeek && entry.seconds !== null && onSeekTimestamp;
    return (
      <div
        key={`trans-${entry.index}`}
        className="flex gap-4 mb-3.5 items-start px-3 py-2.5 rounded-xl transition-colors border"
        style={{
          background: isActive ? "var(--cv-accent-soft)" : "transparent",
          borderColor: isActive ? "var(--cv-border-strong)" : "transparent",
        }}
      >
        {seekable ? (
          <button
            type="button"
            onClick={() => onSeekTimestamp(entry.seconds)}
            title={`Jump to ${entry.timestamp}`}
            className="flex-shrink-0 w-16 text-left text-xs font-mono mt-0.5 tracking-wider tabular-nums hover:underline cursor-pointer"
            style={{ color: "var(--cv-accent)" }}
          >
            {entry.timestamp}
          </button>
        ) : (
          <div className="flex-shrink-0 w-16 text-[var(--cv-text-subtle)] text-xs font-mono mt-0.5 tracking-wider tabular-nums">
            {entry.timestamp}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div
            className="font-semibold text-sm tracking-wide mb-1 flex items-center gap-2"
            style={{ color: isHost ? "var(--cv-emerald)" : "var(--cv-accent)" }}
          >
            {entry.speaker}
            {isHost && (
              <span
                className="text-[10px] tracking-wider uppercase px-1.5 py-0.5 rounded-md font-semibold"
                style={{ background: "rgba(22, 163, 106, 0.14)", color: "var(--cv-emerald)" }}
              >
                Host
              </span>
            )}
          </div>
          <div className="text-[var(--cv-text)] leading-relaxed text-[15px]">
            {entry.content}
          </div>
        </div>
      </div>
    );
  });
};

export default function MeetingDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const { theme, toggleTheme } = useTheme();

  const [meeting, setMeeting] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.title = meeting?.meeting_name
      ? `ConnectVee · ${meeting.meeting_name}`
      : "ConnectVee · Meeting Details";
  }, [meeting?.meeting_name]);
  const [lockerLocked, setLockerLocked] = useState(false);
  const [hasPassword, setHasPassword] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [showUnlockPassword, setShowUnlockPassword] = useState(false);
  const [unlockError, setUnlockError] = useState("");
  const [showSetPwModal, setShowSetPwModal] = useState(false);
  const [newLockPassword, setNewLockPassword] = useState("");
  const [confirmLockPassword, setConfirmLockPassword] = useState("");
  const [showNewLockPw, setShowNewLockPw] = useState(false);
  const [setPwError, setSetPwError] = useState("");
  const [locking, setLocking] = useState(false);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("summary");

  const [selectedLanguage, setSelectedLanguage] = useState("en");
  const [translatedSummary, setTranslatedSummary] = useState("");
  const [translatedTranscript, setTranslatedTranscript] = useState("");
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState("");
  const [regenerating, setRegenerating] = useState(false);
  const [transcriptSearch, setTranscriptSearch] = useState("");
  const [currentVideoSeconds, setCurrentVideoSeconds] = useState(-1);
  const [pollCycles, setPollCycles] = useState(0);
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaError, setMediaError] = useState("");
  const mediaTicketRef = useRef({ meetingId: null, filename: "", expiresAt: 0, url: "" });
  const mediaRetryCountRef = useRef(0);

  const ensureMediaTicket = async (meetingData, { force = false } = {}) => {
    const filename = meetingData?.video_url
      ? meetingData.video_url.replace(/\\/g, "/").split("/").pop()
      : "";
    if (!filename || !meetingData?.meeting_id) {
      mediaTicketRef.current = { meetingId: null, filename: "", expiresAt: 0, url: "" };
      setMediaUrl("");
      return "";
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const cached = mediaTicketRef.current;
    if (
      !force &&
      cached.meetingId === meetingData.meeting_id &&
      cached.filename === filename &&
      cached.url &&
      cached.expiresAt > nowSec + 60
    ) {
      return cached.url;
    }
    const ticketData = await requestMediaTicket(meetingData.meeting_id);
    if (!ticketData?.ticket) {
      throw new Error("Could not authorize recording playback.");
    }
    const resolvedFilename = ticketData.filename || filename;
    const url = `${BACKEND_URL}/video/${encodeURIComponent(resolvedFilename)}?ticket=${encodeURIComponent(ticketData.ticket)}`;
    const expiresAt =
      typeof ticketData.expires_at === "number"
        ? ticketData.expires_at
        : nowSec + (Number(ticketData.expires_in) || 300);
    mediaTicketRef.current = {
      meetingId: meetingData.meeting_id,
      filename: resolvedFilename,
      expiresAt,
      url,
    };
    setMediaError("");
    setMediaUrl(url);
    return url;
  };

  useEffect(() => {
    receiveLockerToken();
    mediaRetryCountRef.current = 0;
    mediaTicketRef.current = { meetingId: null, filename: "", expiresAt: 0, url: "" };
    if (!getStoredLockerToken()) {
      window.location.replace(
        `${LOGIN_APP_URL}/signin?redirect=locker&meetingId=${encodeURIComponent(id || "")}&theme=${encodeURIComponent(theme)}`,
      );
      return;
    }
    let intervalId = null;

    const loadMeeting = async () => {
      try {
        const statusRes = await lockerFetch(`${BACKEND_URL}/locker/status`).catch(() => null);
        if (statusRes?.ok) {
          const statusData = await statusRes.json().catch(() => ({}));
          setHasPassword(Boolean(statusData.has_password));
          if (statusData.locked) {
            setLockerLocked(true);
            setMeeting(null);
            mediaTicketRef.current = { meetingId: null, filename: "", expiresAt: 0, url: "" };
            setMediaUrl("");
            if (intervalId) {
              clearInterval(intervalId);
              intervalId = null;
            }
            return;
          }
        }
        const response = await lockerFetch(`${BACKEND_URL}/meeting/${id}`);
        if (response.status === 423) {
          setLockerLocked(true);
          setMeeting(null);
          mediaTicketRef.current = { meetingId: null, filename: "", expiresAt: 0, url: "" };
          setMediaUrl("");
          if (intervalId) {
            clearInterval(intervalId);
            intervalId = null;
          }
          return;
        }
        if (!response.ok) throw new Error("Failed to load meeting");
        setLockerLocked(false);
        const data = await response.json();
        if (data.video_url) {
          await ensureMediaTicket(data);
        } else {
          mediaTicketRef.current = { meetingId: null, filename: "", expiresAt: 0, url: "" };
          setMediaUrl("");
        }
        setMeeting(data);
        setPollCycles((c) => c + 1);

        // If the backend background task is still creating the summary, poll briefly then stop
        if (!data.summary && !data.transcript) {
          if (!intervalId) {
            intervalId = setInterval(loadMeeting, 5000);
          }
        } else if (!data.summary && data.transcript) {
          if (!intervalId) {
            intervalId = setInterval(loadMeeting, 5000);
          }
        } else {
          // Both are present, we can stop polling
          if (intervalId) {
            clearInterval(intervalId);
            intervalId = null;
          }
        }
      } catch (err) {
        if (/signed-in portal|session expired/i.test(err?.message || "")) {
          window.location.replace(
            `${LOGIN_APP_URL}/signin?redirect=locker&meetingId=${encodeURIComponent(id || "")}&theme=${encodeURIComponent(theme)}`,
          );
          return;
        }
        setError(err?.message || "Failed to load meeting details.");
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
      } finally {
        setLoading(false);
      }
    };
    
    loadMeeting();

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [id]);

  useEffect(() => {
    if (selectedLanguage === "en") {
      setTranslatedSummary("");
      setTranslatedTranscript("");
    }
  }, [selectedLanguage]);

  const translateContent = async (text, type, targetLang = null) => {
    const langToUse = targetLang || selectedLanguage;
    if (langToUse === "en" || !text) return;

    setTranslating(true);
    setTranslateError("");
    try {
      const response = await lockerFetch(`${BACKEND_URL}/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: text,
          target_language: langToUse,
          source_language: "en",
        }),
      });
      if (response.ok) {
        const data = await response.json();
        if (data.error) {
          setTranslateError(`Translation failed: ${data.error}`);
        } else {
          if (type === "summary") setTranslatedSummary(data.translated_text);
          if (type === "transcript")
            setTranslatedTranscript(data.translated_text);
        }
      } else {
        setTranslateError("Translation service unavailable. Please try again.");
      }
    } catch (err) {
      console.error("Translation failed:", err);
      setTranslateError("Could not connect to translation service.");
    } finally {
      setTranslating(false);
    }
  };

  const handleLanguageChange = async (lang) => {
    setSelectedLanguage(lang);
    setTranslatedSummary("");
    setTranslatedTranscript("");
    setTranslateError("");

    if (lang === "en") return;

    if (activeTab === "summary" && meeting?.summary) {
      await translateContent(meeting.summary, "summary", lang);
    } else if (activeTab === "transcript" && meeting?.transcript) {
      await translateContent(meeting.transcript, "transcript", lang);
    }
  };

  const handleTabChange = async (tab) => {
    setActiveTab(tab);
    if (selectedLanguage !== "en") {
      if (tab === "summary" && meeting?.summary && !translatedSummary) {
        await translateContent(meeting.summary, "summary");
      } else if (
        tab === "transcript" &&
        meeting?.transcript &&
        !translatedTranscript
      ) {
        await translateContent(meeting.transcript, "transcript");
      }
    }
  };

  const handleRegenerateSummary = async () => {
    setRegenerating(true);
    setTranslateError("");
    try {
      const res = await lockerFetch(`${BACKEND_URL}/summarize/${id}`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Summary generation failed.");
      setMeeting((prev) => (prev ? { ...prev, summary: data.summary ?? prev.summary } : prev));
      setTranslatedSummary("");
    } catch (err) {
      setTranslateError(err.message || "Could not regenerate summary.");
    } finally {
      setRegenerating(false);
    }
  };

  const downloadTextFile = (filename, content) => {
    if (!content) return;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <ConnectVeeLoader
        fullscreen
        size="lg"
        message="Loading Smart Locker session..."
        submessage="Retrieving recording, transcript, and AI summary"
      />
    );
  }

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
    if (!res.ok) throw new Error(data.detail || "Could not lock Smart Locker.");
    setHasPassword(Boolean(data.has_password));
    setLockerLocked(true);
    setMeeting(null);
    mediaTicketRef.current = { meetingId: null, filename: "", expiresAt: 0, url: "" };
    setMediaUrl("");
    setUnlockPassword("");
    setUnlockError("");
  };

  const handleLockClick = async () => {
    if (!hasPassword) {
      setNewLockPassword("");
      setConfirmLockPassword("");
      setShowNewLockPw(false);
      setSetPwError("");
      setShowSetPwModal(true);
      return;
    }
    try {
      await performLock();
    } catch (err) {
      setError(err?.message || "Could not lock Smart Locker.");
    }
  };

  const handleSetPasswordAndLock = async (e) => {
    e.preventDefault();
    setSetPwError("");
    if (!newLockPassword || !newLockPassword.trim()) {
      setSetPwError("Password cannot be empty.");
      return;
    }
    if (newLockPassword.length < 6) {
      setSetPwError("Password must be at least 6 characters.");
      return;
    }
    if (newLockPassword.length > 128) {
      setSetPwError("Password must be 128 characters or fewer.");
      return;
    }
    if (newLockPassword !== confirmLockPassword) {
      setSetPwError("Passwords do not match.");
      return;
    }
    setLocking(true);
    try {
      await performLock(newLockPassword);
      setShowSetPwModal(false);
    } catch (err) {
      setSetPwError(err?.message || "Could not set password and lock.");
    } finally {
      setLocking(false);
    }
  };

  if (lockerLocked) {
    const handleUnlock = async (e) => {
      if (e?.preventDefault) e.preventDefault();
      setUnlockError("");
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
          window.location.href = `${LOGIN_APP_URL}/signin?redirect=locker&meetingId=${encodeURIComponent(id || "")}&theme=${encodeURIComponent(theme)}`;
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || "Could not unlock Locker");
        setUnlockPassword("");
        setUnlockError("");
        setLockerLocked(false);
        setLoading(true);
        const refresh = await lockerFetch(`${BACKEND_URL}/meeting/${id}`);
        if (refresh.ok) {
          const refreshedData = await refresh.json();
          if (refreshedData.video_url) {
            await ensureMediaTicket(refreshedData, { force: true });
          } else {
            mediaTicketRef.current = { meetingId: null, filename: "", expiresAt: 0, url: "" };
            setMediaUrl("");
          }
          setMeeting(refreshedData);
        }
      } catch (err) {
        setUnlockError(err?.message || "Failed to unlock Smart Locker");
      } finally {
        setUnlocking(false);
        setLoading(false);
      }
    };
    return (
      <div className="min-h-screen w-full bg-[var(--cv-bg)] p-8 font-[Inter] text-[var(--cv-text)] flex items-center justify-center">
        <div className="max-w-md w-full rounded-[24px] border border-[var(--cv-border-strong)] bg-[var(--cv-surface)] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-[var(--cv-accent-soft)] text-[var(--cv-accent)]">
            <Lock size={22} />
          </div>
          <h1 className="cv-display text-xl font-semibold">Smart Meeting Locker Locked</h1>
          <p className="text-xs text-[var(--cv-text-muted)] leading-relaxed">
            Private recordings, transcripts, and AI summaries are hidden while your Locker is locked.
          </p>
          {hasPassword ? (
            <form onSubmit={handleUnlock} className="space-y-3 pt-1 text-left">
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
                  className="w-full bg-[var(--cv-input-bg)] border border-[var(--cv-border-strong)] rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-[var(--cv-text)] focus:outline-none focus:border-[var(--cv-accent)]"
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
                className="w-full py-2.5 px-4 rounded-full text-xs font-semibold bg-[var(--cv-accent)] text-white cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                <Unlock size={14} />
                {unlocking ? "Verifying password..." : "Unlock Recording"}
              </button>
              <div className="text-center pt-0.5">
                <a
                  href={`${LOGIN_APP_URL}/dashboard?lockerAction=reset-password&theme=${encodeURIComponent(theme)}`}
                  className="text-xs font-medium text-[var(--cv-accent)] hover:underline"
                >
                  Forgot Locker password?
                </a>
              </div>
              <button
                type="button"
                onClick={() => navigate("/locker")}
                className="w-full py-2 px-4 rounded-full text-xs border border-[var(--cv-border)] bg-[var(--cv-surface-muted)] cursor-pointer"
              >
                Back to Locker
              </button>
            </form>
          ) : (
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={unlocking}
                onClick={handleUnlock}
                className="w-full py-2.5 px-4 rounded-full text-xs font-semibold bg-[var(--cv-accent)] text-white cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                <Unlock size={14} />
                {unlocking ? "Verifying identity..." : "Unlock with ConnectVee Identity"}
              </button>
              <button
                type="button"
                onClick={() => navigate("/locker")}
                className="w-full py-2 px-4 rounded-full text-xs border border-[var(--cv-border)] bg-[var(--cv-surface-muted)] cursor-pointer"
              >
                Back to Locker
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (error || !meeting) {
    return (
      <div className="min-h-screen w-full bg-[var(--cv-bg)] p-8 font-[Inter] text-[var(--cv-text)]">
        <div className="max-w-4xl mx-auto">
          <button
            onClick={() => navigate("/locker")}
            className="flex items-center gap-2 px-4 py-2 bg-[var(--cv-surface-muted)] hover:bg-[var(--cv-surface-hover)] rounded-lg text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] transition-all w-max mb-8 cursor-pointer"
          >
            <ArrowLeft size={16} /> Back
          </button>
          <div className="bg-red-500/10 border border-red-500/20 text-red-500 p-6 rounded-xl text-center">
            {error || "Meeting not found"}
          </div>
        </div>
      </div>
    );
  }

  const displaySummary =
    selectedLanguage === "en"
      ? meeting.summary
      : translatedSummary || meeting.summary;
  const displayTranscript =
    selectedLanguage === "en"
      ? meeting.transcript
      : translatedTranscript || meeting.transcript;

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

  return (
    <div className="min-h-screen w-full bg-[var(--cv-bg)] overflow-y-auto font-[Inter] text-[var(--cv-text)] p-6 md:p-8 transition-colors duration-200">
      <div className="max-w-5xl mx-auto">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8 border-b border-[var(--cv-border)] pb-8">
          <div>
            <div className="flex items-center gap-4 mb-4">
              <ConnectVeeEmblem darkSurface={theme === "dark"} size={24} />
              <span className="h-4 w-px bg-[var(--cv-border-strong)]" aria-hidden="true" />
              <button
                onClick={() => navigate("/locker")}
                className="flex items-center gap-2 text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] transition-all text-sm cursor-pointer"
              >
                <ArrowLeft size={16} /> Back to Locker
              </button>
            </div>
            <h1 className="text-3xl font-bold tracking-tight mb-2">
              {meeting.meeting_name}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-[var(--cv-text-muted)] text-sm">
              <Calendar size={14} />
              <span>{formatDate(meeting.created_at)}</span>
              <span className="cv-mono text-[10.5px] px-2.5 py-0.5 rounded-full border border-[var(--cv-border)] bg-[var(--cv-surface)]">
                {meeting.video_url ? "Recording available" : "Not saved"}
              </span>
              <span className="cv-mono text-[10.5px] px-2.5 py-0.5 rounded-full border border-[var(--cv-border)] bg-[var(--cv-surface)]">
                {meeting.transcript ? "Transcript available" : "No transcript"}
              </span>
              <span className="cv-mono text-[10.5px] px-2.5 py-0.5 rounded-full border border-[var(--cv-border)] bg-[var(--cv-surface)]">
                {meeting.summary ? "Summary available" : "Summary pending"}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleLockClick}
              title="Lock Smart Meeting Locker"
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-[var(--cv-surface)] hover:bg-[var(--cv-surface-hover)] border border-[var(--cv-border)] text-xs font-semibold text-[var(--cv-text)] cursor-pointer transition-colors"
            >
              <Lock size={14} style={{ color: "var(--cv-accent)" }} />
              <span>Lock</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-[var(--cv-surface)] hover:bg-[var(--cv-surface-hover)] border border-[var(--cv-border)] text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] cursor-pointer transition-colors"
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <div className="flex items-center gap-3 bg-[var(--cv-surface)] border border-[var(--cv-border)] rounded-xl p-2">
              <div className="flex items-center gap-2 pl-2">
                <Languages size={18} className="text-emerald-500" />
                <span className="text-sm font-medium text-[var(--cv-text-muted)]">
                  Language:
                </span>
              </div>
              <select
                value={selectedLanguage}
                onChange={(e) => handleLanguageChange(e.target.value)}
                disabled={translating}
                className="bg-[var(--cv-input-bg)] border border-[var(--cv-border-strong)] rounded-lg px-3 py-1.5 text-sm text-[var(--cv-text)] focus:outline-none focus:border-emerald-500/50 cursor-pointer disabled:opacity-50 min-w-35"
              >
                {Object.entries(LANGUAGES).map(([code, name]) => (
                  <option
                    key={code}
                    value={code}
                    className="bg-[var(--cv-bg-elevated)] text-[var(--cv-text)]"
                  >
                    {name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </header>

        {meeting.is_owner && <ShareControls key={id} meetingId={id} />}

        {meeting.video_url && (
          <div className="bg-black border border-[var(--cv-border-strong)] rounded-2xl overflow-hidden mb-10 shadow-2xl">
            <div className="bg-[var(--cv-bg-elevated)] px-4 py-3 flex items-center gap-2 border-b border-[var(--cv-border)]">
              <PlaySquare size={16} className="text-emerald-500" />
              <span className="text-xs font-semibold tracking-wider text-[var(--cv-text-muted)]">
                RECORDING PLAYBACK
              </span>
            </div>
            {mediaUrl ? (
              <video
                ref={videoRef}
                src={mediaUrl}
                controls
                playsInline
                onLoadedData={() => {
                  mediaRetryCountRef.current = 0;
                  setMediaError("");
                }}
                onTimeUpdate={(e) => setCurrentVideoSeconds(e.currentTarget.currentTime)}
                onError={async () => {
                  if (mediaRetryCountRef.current >= 1 || !meeting) {
                    setMediaError("Could not load recording playback. Please refresh the page.");
                    return;
                  }
                  mediaRetryCountRef.current += 1;
                  const resumeAt = videoRef.current?.currentTime || 0;
                  try {
                    await ensureMediaTicket(meeting, { force: true });
                    requestAnimationFrame(() => {
                      if (videoRef.current && resumeAt > 0) {
                        try {
                          videoRef.current.currentTime = resumeAt;
                        } catch {
                          /* ignore */
                        }
                      }
                    });
                  } catch {
                    setMediaError("Recording playback authorization expired. Reopen this meeting from your Locker.");
                  }
                }}
                className="w-full max-h-125 outline-none"
              />
            ) : (
              <div className="px-4 py-10 text-center text-xs text-[var(--cv-text-muted)]">
                {mediaError || "Preparing secure recording playback..."}
              </div>
            )}
            {mediaError && mediaUrl && (
              <div className="px-4 py-2 text-xs text-red-400 bg-red-500/10 border-t border-red-500/20">
                {mediaError}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 mb-6 border-b border-[var(--cv-border)]">
          <button
            onClick={() => handleTabChange("summary")}
            className="px-6 py-3 text-sm font-semibold transition-colors relative cursor-pointer"
            style={{ color: activeTab === "summary" ? "var(--cv-accent)" : "var(--cv-text-muted)" }}
          >
            AI Summary
            {activeTab === "summary" && (
              <div className="absolute bottom-0 left-0 w-full h-0.5" style={{ background: "var(--cv-accent)" }} />
            )}
          </button>
          <button
            onClick={() => handleTabChange("transcript")}
            className="px-6 py-3 text-sm font-semibold transition-colors relative cursor-pointer"
            style={{ color: activeTab === "transcript" ? "var(--cv-accent)" : "var(--cv-text-muted)" }}
          >
            Full Transcript
            {activeTab === "transcript" && (
              <div className="absolute bottom-0 left-0 w-full h-0.5" style={{ background: "var(--cv-accent)" }} />
            )}
          </button>
        </div>

        <div className="bg-[var(--cv-surface)] border border-[var(--cv-border)] rounded-2xl p-6 md:p-8 min-h-75 shadow-sm">
          {translateError && (
            <div className="mb-4 px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-500 text-sm flex items-center justify-between">
              <span>{translateError}</span>
              <button
                onClick={() => setTranslateError("")}
                className="ml-2 hover:opacity-75 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}
          {activeTab === "summary" && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <h2 className="text-xl font-semibold flex items-center gap-2">
                  <FileText size={20} className="text-emerald-500" /> Executive
                  Summary
                </h2>
                <div className="flex items-center gap-2">
                  {translating && (
                    <span className="text-xs font-medium text-emerald-500 animate-pulse bg-emerald-500/10 px-3 py-1 rounded-full">
                      Translating...
                    </span>
                  )}
                  {meeting.is_owner && (
                    <button
                      type="button"
                      onClick={handleRegenerateSummary}
                      disabled={regenerating}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--cv-surface-muted)] border border-[var(--cv-border)] hover:bg-[var(--cv-surface-hover)] disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw size={13} className={regenerating ? "animate-spin" : ""} />
                      {regenerating ? "Regenerating..." : "Regenerate Summary"}
                    </button>
                  )}
                  {displaySummary && (
                    <button
                      type="button"
                      onClick={() => downloadTextFile(`${meeting.meeting_name || "meeting"}-summary.md`, displaySummary)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--cv-surface-muted)] border border-[var(--cv-border)] hover:bg-[var(--cv-surface-hover)] cursor-pointer"
                    >
                      <Download size={13} /> Export .md
                    </button>
                  )}
                </div>
              </div>

              {displaySummary ? (
                <div className="text-[var(--cv-text-muted)] leading-relaxed space-y-2">
                  {formatSummaryText(displaySummary)}
                </div>
              ) : !meeting.transcript && pollCycles >= 2 ? (
                <div className="text-center py-10 space-y-3">
                  <p className="font-medium text-sm text-[var(--cv-text)]">
                    Summary cannot be generated yet
                  </p>
                  <p className="text-xs text-[var(--cv-text-muted)] max-w-md mx-auto">
                    No usable spoken or captioned transcript was recorded for this session.
                  </p>
                </div>
              ) : pollCycles >= 4 ? (
                <div className="text-center py-10 space-y-3">
                  <p className="font-medium text-sm text-[var(--cv-text)]">
                    Summary generation is still pending
                  </p>
                  <p className="text-xs text-[var(--cv-text-muted)]">
                    Use Retry Summary to generate the executive overview from the saved transcript.
                  </p>
                  {meeting.is_owner && (
                    <button
                      type="button"
                      onClick={handleRegenerateSummary}
                      disabled={regenerating}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
                      style={{ background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }}
                    >
                      <RefreshCw size={13} className={regenerating ? "animate-spin" : ""} />
                      {regenerating ? "Generating..." : "Retry Summary"}
                    </button>
                  )}
                </div>
              ) : (
                <div className="text-center py-12 flex flex-col items-center gap-4">
                  <span className="relative flex h-10 w-10">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60"></span>
                    <span className="relative inline-flex rounded-full h-10 w-10 bg-emerald-500"></span>
                  </span>
                  <div className="text-emerald-500 font-medium tracking-wide">
                    AI is Generating Summary...
                  </div>
                  <div className="text-[var(--cv-text-muted)] text-sm">
                    This usually takes 10 to 30 seconds after a meeting ends.
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "transcript" && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="cv-display text-xl font-semibold flex items-center gap-2">
                  <FileText size={20} style={{ color: "var(--cv-accent)" }} /> Full
                  Transcript
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  {displayTranscript && (
                    <div className="relative">
                      <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--cv-text-subtle)] pointer-events-none" />
                      <input
                        type="search"
                        value={transcriptSearch}
                        onChange={(e) => setTranscriptSearch(e.target.value)}
                        placeholder="Search transcript..."
                        aria-label="Search transcript"
                        className="cv-input rounded-full pl-8 pr-3 py-1.5 text-xs w-48"
                      />
                    </div>
                  )}
                  {translating && (
                    <span className="text-xs font-medium animate-pulse px-3 py-1 rounded-full" style={{ background: "var(--cv-accent-soft)", color: "var(--cv-accent)" }}>
                      Translating...
                    </span>
                  )}
                  {displayTranscript && (
                    <button
                      type="button"
                      onClick={() => downloadTextFile(`${meeting.meeting_name || "meeting"}-transcript.txt`, displayTranscript)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--cv-surface-muted)] border border-[var(--cv-border)] hover:bg-[var(--cv-surface-hover)] cursor-pointer"
                    >
                      <Download size={13} /> Export .txt
                    </button>
                  )}
                </div>
              </div>

              {displayTranscript ? (
                <div className="bg-[var(--cv-bg-elevated)] rounded-xl p-6 max-h-150 overflow-y-auto border border-[var(--cv-border)]">
                  {formatTranscriptText(
                    transcriptSearch.trim()
                      ? displayTranscript
                          .split("\n")
                          .filter((line) =>
                            line.toLowerCase().includes(transcriptSearch.trim().toLowerCase()),
                          )
                          .join("\n") || `No transcript lines matched "${transcriptSearch.trim()}".`
                      : displayTranscript,
                    {
                      canSeek: Boolean(meeting.video_url),
                      currentSeconds: currentVideoSeconds,
                      onSeekTimestamp: (seconds) => {
                        if (!videoRef.current) return;
                        videoRef.current.currentTime = seconds;
                        videoRef.current.play().catch(() => {});
                        videoRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
                      },
                    },
                  )}
                </div>
              ) : (
                <div className="text-center py-12 flex flex-col items-center gap-4">
                  <span className="relative flex h-10 w-10">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60"></span>
                    <span className="relative inline-flex rounded-full h-10 w-10 bg-emerald-500"></span>
                  </span>
                  <div className="text-emerald-500 font-medium tracking-wide">
                    AI is Transcribing Audio...
                  </div>
                  <div className="text-[var(--cv-text-muted)] text-sm">
                    This usually takes 10 to 30 seconds after a meeting ends.
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {showSetPwModal && (
        <div
          onClick={() => !locking && setShowSetPwModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Set Smart Locker Password"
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
                  <h2 className="cv-display text-lg font-bold">Set Smart Locker Password</h2>
                  <p className="text-xs text-[var(--cv-text-muted)]">
                    Create a password (at least 6 characters) before locking for the first time.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !locking && setShowSetPwModal(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSetPasswordAndLock} className="space-y-3">
              <div>
                <label className="block cv-mono text-[10px] uppercase tracking-wider text-[var(--cv-text-muted)] mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showNewLockPw ? "text" : "password"}
                    value={newLockPassword}
                    onChange={(e) => {
                      setNewLockPassword(e.target.value);
                      setSetPwError("");
                    }}
                    placeholder="At least 6 characters"
                    autoFocus
                    className="w-full bg-[var(--cv-input-bg)] border border-[var(--cv-border-strong)] rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-[var(--cv-text)] focus:outline-none focus:border-[var(--cv-accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewLockPw((prev) => !prev)}
                    aria-label={showNewLockPw ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] cursor-pointer"
                  >
                    {showNewLockPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block cv-mono text-[10px] uppercase tracking-wider text-[var(--cv-text-muted)] mb-1">
                  Confirm Password
                </label>
                <input
                  type={showNewLockPw ? "text" : "password"}
                  value={confirmLockPassword}
                  onChange={(e) => {
                    setConfirmLockPassword(e.target.value);
                    setSetPwError("");
                  }}
                  placeholder="Re-enter password"
                  className="w-full bg-[var(--cv-input-bg)] border border-[var(--cv-border-strong)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--cv-text)] focus:outline-none focus:border-[var(--cv-accent)]"
                />
              </div>

              {setPwError && (
                <p role="alert" className="text-xs font-medium text-red-500">
                  {setPwError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => !locking && setShowSetPwModal(false)}
                  className="px-4 py-2 rounded-full border border-[var(--cv-border)] text-xs font-medium text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={locking}
                  className="px-5 py-2 rounded-full bg-[var(--cv-accent)] hover:bg-[var(--cv-accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {locking ? "Locking..." : "Set Password & Lock"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
