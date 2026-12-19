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
  Sparkles,
  Maximize2,
  Minimize2,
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
  const sections = [];
  let current = { heading: null, items: [] };

  const pushCurrent = () => {
    if (current.heading || current.items.length > 0) {
      sections.push(current);
    }
  };

  lines.forEach((line, index) => {
    const trimmedLine = line.trim();
    if (!trimmedLine) return;

    if (trimmedLine.startsWith("## ")) {
      const headerText = trimmedLine.replace(/^##\s+/, "").trim();
      if (headerText.toLowerCase() === "summary") return;
      pushCurrent();
      current = { heading: headerText, items: [] };
      return;
    }

    if (trimmedLine.startsWith("**") && trimmedLine.endsWith("**") && trimmedLine.length > 4) {
      const boldText = trimmedLine.replace(/\*\*/g, "").trim();
      if (boldText.toLowerCase() === "summary") return;
      pushCurrent();
      current = { heading: boldText, items: [] };
      return;
    }

    if (trimmedLine.startsWith("- ") || trimmedLine.startsWith("• ")) {
      current.items.push({ type: "bullet", key: `li-${index}`, text: trimmedLine.substring(2) });
      return;
    }

    current.items.push({ type: "paragraph", key: `p-${index}`, text: trimmedLine });
  });
  pushCurrent();

  return (
    <div className="space-y-4">
      {sections.map((section, sIdx) => (
        <div
          key={`sec-${sIdx}`}
          className={
            section.heading
              ? "rounded-2xl bg-[var(--cv-surface-muted)]/70 border border-[var(--cv-border)] p-4 sm:p-5 space-y-2.5"
              : "space-y-2.5"
          }
        >
          {section.heading && (
            <h3 className="cv-display text-sm sm:text-[15px] font-semibold text-[var(--cv-text)] tracking-tight pb-2 border-b border-[var(--cv-border)]">
              {section.heading}
            </h3>
          )}
          <div className="space-y-2 text-[13.5px] sm:text-sm leading-relaxed text-[var(--cv-text-muted)]">
            {section.items.map((item) =>
              item.type === "bullet" ? (
                <div
                  key={item.key}
                  className="pl-4 relative before:content-[''] before:w-1.5 before:h-1.5 before:rounded-full before:absolute before:left-0 before:top-[0.6em] before:bg-[var(--cv-accent)]"
                >
                  {item.text}
                </div>
              ) : (
                <p key={item.key} className="leading-relaxed">
                  {item.text}
                </p>
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  );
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
  const [isPanelExpanded, setIsPanelExpanded] = useState(false);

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

  const isDark = theme === "dark";
  const dashboardUrl = `${LOGIN_APP_URL}/dashboard?theme=${encodeURIComponent(theme)}`;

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
      <div
        data-theme={theme}
        className="min-h-screen w-full bg-[var(--cv-bg)] px-4 py-6 sm:px-6 md:px-10 md:py-8 font-[Inter] text-[var(--cv-text)] flex items-center justify-center"
      >
        <div
          className="max-w-md w-full rounded-[24px] border border-[var(--cv-border-strong)] bg-[var(--cv-surface)] p-8 text-center space-y-4"
          style={{ boxShadow: "var(--cv-shadow)" }}
        >
          <a
            href={dashboardUrl}
            title="Go to ConnectVee Dashboard"
            aria-label="Go to ConnectVee Dashboard"
            className="inline-flex items-center mx-auto bg-[var(--cv-surface-muted)] hover:bg-[var(--cv-surface-hover)] border border-[var(--cv-border)] hover:border-[var(--cv-border-strong)] rounded-full px-3 py-1.5 transition-colors"
          >
            <ConnectVeeEmblem darkSurface={isDark} size={20} />
          </a>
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
      <div
        data-theme={theme}
        className="min-h-screen w-full bg-[var(--cv-bg)] px-4 py-6 sm:px-6 md:px-10 md:py-8 font-[Inter] text-[var(--cv-text)]"
      >
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="flex items-center justify-between gap-3">
            <button
              onClick={() => navigate("/locker")}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--cv-surface)] hover:bg-[var(--cv-surface-hover)] border border-[var(--cv-border-strong)] rounded-full text-xs font-semibold text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] transition-all cursor-pointer"
            >
              <ArrowLeft size={14} /> Back to Locker
            </button>
            <a
              href={dashboardUrl}
              title="Go to ConnectVee Dashboard"
              aria-label="Go to ConnectVee Dashboard"
              className="inline-flex items-center bg-[var(--cv-surface)] hover:bg-[var(--cv-surface-hover)] border border-[var(--cv-border)] hover:border-[var(--cv-border-strong)] rounded-full px-3 py-1.5 transition-colors"
            >
              <ConnectVeeEmblem darkSurface={isDark} size={20} />
            </a>
          </div>
          <div
            className="bg-[var(--cv-surface)] border border-red-500/25 text-red-500 p-8 rounded-[24px] text-center text-sm"
            style={{ boxShadow: "var(--cv-shadow)" }}
          >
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
    <div
      data-theme={theme}
      className="min-h-screen w-full bg-[var(--cv-bg)] overflow-y-auto font-[Inter] text-[var(--cv-text)] px-4 py-6 sm:px-6 md:px-10 md:py-8 transition-colors duration-250"
    >
      <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6">
        {/* Top Workspace Header matching Smart Meeting Locker */}
        <header
          className="rounded-[24px] border border-[var(--cv-border-strong)] bg-[var(--cv-surface)] px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          style={{ boxShadow: "var(--cv-shadow)" }}
        >
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate("/locker")}
              title="Back to Smart Meeting Locker"
              aria-label="Back to Smart Meeting Locker"
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-[var(--cv-surface-muted)] hover:bg-[var(--cv-surface-hover)] border border-[var(--cv-border)] transition-all text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] shrink-0 cursor-pointer"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="cv-display text-xl sm:text-2xl font-bold tracking-tight truncate">
                  {meeting.meeting_name}
                </h1>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[var(--cv-text-muted)] text-xs">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar size={12} />
                  <span>{formatDate(meeting.created_at)}</span>
                </span>
                <span className="cv-mono text-[10px] px-2.5 py-0.5 rounded-full border border-[var(--cv-border)] bg-[var(--cv-surface-muted)]">
                  {meeting.video_url ? "Recording available" : "Not saved"}
                </span>
                <span className="cv-mono text-[10px] px-2.5 py-0.5 rounded-full border border-[var(--cv-border)] bg-[var(--cv-surface-muted)]">
                  {meeting.transcript ? "Transcript available" : "No transcript"}
                </span>
                <span className="cv-mono text-[10px] px-2.5 py-0.5 rounded-full border border-[var(--cv-border)] bg-[var(--cv-surface-muted)]">
                  {meeting.summary ? "Summary available" : "Summary pending"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
            <div className="inline-flex items-center gap-2 h-9 bg-[var(--cv-surface-muted)] border border-[var(--cv-border-strong)] rounded-full pl-3 pr-2">
              <Languages size={14} style={{ color: "var(--cv-accent)" }} className="shrink-0" />
              <select
                aria-label="Language"
                value={selectedLanguage}
                onChange={(e) => handleLanguageChange(e.target.value)}
                disabled={translating}
                className="bg-transparent text-xs font-medium text-[var(--cv-text)] focus:outline-none cursor-pointer disabled:opacity-50 pr-1 max-w-[140px]"
              >
                {Object.entries(LANGUAGES).map(([code, name]) => (
                  <option
                    key={code}
                    value={code}
                    className="bg-[var(--cv-surface)] text-[var(--cv-text)]"
                  >
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleLockClick}
              title="Lock Smart Meeting Locker"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[var(--cv-surface-muted)] hover:bg-[var(--cv-surface-hover)] border border-[var(--cv-border-strong)] text-xs font-semibold text-[var(--cv-text)] cursor-pointer transition-colors"
            >
              <Lock size={13} style={{ color: "var(--cv-accent)" }} />
              <span>Lock</span>
            </button>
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
          </div>
        </header>

        {meeting.is_owner && <ShareControls key={id} meetingId={id} />}

        {/* Balanced 50/50 two-column layout: Video left, Summary / Transcript right */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 items-start">
          {/* Left: Balanced medium-sized recording player (kept mounted via hidden when expanded) */}
          {meeting.video_url && (
            <section
              aria-label="Recording playback"
              className={`${
                isPanelExpanded ? "hidden" : "block"
              } lg:sticky lg:top-6 w-full rounded-2xl border border-[var(--cv-border-strong)] bg-[var(--cv-surface)] overflow-hidden`}
              style={{ boxShadow: "var(--cv-shadow)" }}
            >
              <div className="px-4 py-2.5 flex items-center justify-between gap-2 bg-[var(--cv-surface-muted)] border-b border-[var(--cv-border)]">
                <div className="flex items-center gap-2">
                  <PlaySquare size={15} style={{ color: "var(--cv-accent)" }} />
                  <span className="cv-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--cv-text-muted)]">
                    Recording Playback
                  </span>
                </div>
              </div>
              <div className="bg-black w-full min-h-[240px] sm:min-h-[300px] lg:min-h-[360px] flex items-center justify-center">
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
                    className="block w-full h-auto max-h-[65vh] object-contain outline-none"
                  />
                ) : (
                  <div className="px-4 py-12 text-center text-xs text-slate-300">
                    {mediaError || "Preparing secure recording playback..."}
                  </div>
                )}
              </div>
              {mediaError && mediaUrl && (
                <div className="px-4 py-2 text-xs text-red-500 bg-red-500/10 border-t border-red-500/20">
                  {mediaError}
                </div>
              )}
            </section>
          )}

          {/* Right: Independently scrollable Summary & Transcript card with tabs & Full View toggle */}
          <div
            className={`${
              !meeting.video_url || isPanelExpanded ? "lg:col-span-2" : ""
            } bg-[var(--cv-surface)] border border-[var(--cv-border)] rounded-[24px] overflow-hidden flex flex-col min-h-[380px] lg:min-h-[412px] ${
              isPanelExpanded ? "lg:max-h-[calc(100vh-9.5rem)]" : "lg:max-h-[calc(100vh-11rem)]"
            }`}
            style={{ boxShadow: "var(--cv-shadow)" }}
          >
            {/* Tabs pinned at top of right panel */}
            <div className="px-5 py-3.5 border-b border-[var(--cv-border)] bg-[var(--cv-surface)] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="inline-flex rounded-xl bg-[var(--cv-surface-muted)] border border-[var(--cv-border-strong)] p-1">
                {[
                  { id: "summary", label: "AI Summary", icon: Sparkles },
                  { id: "transcript", label: "Full Transcript", icon: FileText },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleTabChange(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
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
              {meeting.video_url && (
                <button
                  type="button"
                  onClick={() => setIsPanelExpanded((prev) => !prev)}
                  title={isPanelExpanded ? "Return to split layout" : "Expand Summary & Transcript"}
                  aria-label={isPanelExpanded ? "Return to split layout" : "Expand Summary and Transcript to full view"}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-[var(--cv-surface-muted)] hover:bg-[var(--cv-surface-hover)] border border-[var(--cv-border-strong)] text-xs font-semibold text-[var(--cv-text)] cursor-pointer transition-colors"
                >
                  {isPanelExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                  <span>{isPanelExpanded ? "Split View" : "Full View"}</span>
                </button>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6">
          {translateError && (
            <div className="mb-5 px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-500 text-xs sm:text-sm flex items-center justify-between gap-3">
              <span>{translateError}</span>
              <button
                type="button"
                onClick={() => setTranslateError("")}
                aria-label="Dismiss error"
                className="p-0.5 hover:opacity-75 cursor-pointer shrink-0"
              >
                <X size={14} />
              </button>
            </div>
          )}
          {activeTab === "summary" && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-[var(--cv-border)]">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center border shrink-0"
                    style={{
                      background: "var(--cv-accent-soft)",
                      borderColor: "var(--cv-border)",
                      color: "var(--cv-accent)",
                    }}
                  >
                    <Sparkles size={16} />
                  </div>
                  <div>
                    <h2 className="cv-display text-base sm:text-lg font-bold tracking-tight leading-tight">
                      Executive Summary
                    </h2>
                    <p className="text-[11px] text-[var(--cv-text-muted)]">
                      Structured highlights generated from the session transcript
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {translating && (
                    <span
                      className="text-xs font-medium animate-pulse px-3 py-1 rounded-full"
                      style={{ background: "var(--cv-accent-soft)", color: "var(--cv-accent)" }}
                    >
                      Translating...
                    </span>
                  )}
                  {meeting.is_owner && (
                    <button
                      type="button"
                      onClick={handleRegenerateSummary}
                      disabled={regenerating}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[var(--cv-surface-muted)] border border-[var(--cv-border-strong)] text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)] disabled:opacity-50 cursor-pointer transition-colors"
                    >
                      <RefreshCw size={13} className={regenerating ? "animate-spin" : ""} />
                      {regenerating ? "Regenerating..." : "Regenerate Summary"}
                    </button>
                  )}
                  {displaySummary && (
                    <button
                      type="button"
                      onClick={() => downloadTextFile(`${meeting.meeting_name || "meeting"}-summary.md`, displaySummary)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[var(--cv-surface-muted)] border border-[var(--cv-border-strong)] text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)] cursor-pointer transition-colors"
                    >
                      <Download size={13} /> Export .md
                    </button>
                  )}
                </div>
              </div>

              {displaySummary ? (
                <div className="max-w-none">{formatSummaryText(displaySummary)}</div>
              ) : !meeting.transcript && pollCycles >= 2 ? (
                <div className="text-center py-10 space-y-2.5">
                  <p className="font-semibold text-sm text-[var(--cv-text)]">
                    Summary cannot be generated yet
                  </p>
                  <p className="text-xs text-[var(--cv-text-muted)] max-w-md mx-auto leading-relaxed">
                    No usable spoken or captioned transcript was recorded for this session.
                  </p>
                </div>
              ) : pollCycles >= 4 ? (
                <div className="text-center py-10 space-y-3">
                  <p className="font-semibold text-sm text-[var(--cv-text)]">
                    Summary generation is still pending
                  </p>
                  <p className="text-xs text-[var(--cv-text-muted)] max-w-md mx-auto leading-relaxed">
                    Use Retry Summary to generate the executive overview from the saved transcript.
                  </p>
                  {meeting.is_owner && (
                    <button
                      type="button"
                      onClick={handleRegenerateSummary}
                      disabled={regenerating}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer bg-[var(--cv-accent)] hover:bg-[var(--cv-accent-hover)] text-white transition-colors"
                    >
                      <RefreshCw size={13} className={regenerating ? "animate-spin" : ""} />
                      {regenerating ? "Generating..." : "Retry Summary"}
                    </button>
                  )}
                </div>
              ) : (
                <div className="text-center py-12 flex flex-col items-center gap-3.5">
                  <span className="relative flex h-9 w-9">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-50" style={{ background: "var(--cv-accent)" }}></span>
                    <span className="relative inline-flex rounded-full h-9 w-9" style={{ background: "var(--cv-accent)" }}></span>
                  </span>
                  <div className="font-semibold text-sm" style={{ color: "var(--cv-accent)" }}>
                    AI is Generating Summary...
                  </div>
                  <div className="text-[var(--cv-text-muted)] text-xs">
                    This usually takes 10 to 30 seconds after a meeting ends.
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "transcript" && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-[var(--cv-border)]">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center border shrink-0"
                    style={{
                      background: "var(--cv-accent-soft)",
                      borderColor: "var(--cv-border)",
                      color: "var(--cv-accent)",
                    }}
                  >
                    <FileText size={16} />
                  </div>
                  <div>
                    <h2 className="cv-display text-base sm:text-lg font-bold tracking-tight leading-tight">
                      Full Transcript
                    </h2>
                    <p className="text-[11px] text-[var(--cv-text-muted)]">
                      {meeting.video_url
                        ? "Click any timestamp to jump directly to that moment"
                        : "Timestamped record of the session"}
                    </p>
                  </div>
                </div>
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
                        className="bg-[var(--cv-input-bg)] border border-[var(--cv-border-strong)] rounded-full pl-8 pr-3 py-1.5 text-xs w-44 sm:w-52 text-[var(--cv-text)] placeholder:text-[var(--cv-text-subtle)] focus:outline-none focus:border-[var(--cv-accent)] transition-colors"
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
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[var(--cv-surface-muted)] border border-[var(--cv-border-strong)] text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)] cursor-pointer transition-colors"
                    >
                      <Download size={13} /> Export .txt
                    </button>
                  )}
                </div>
              </div>

              {displayTranscript ? (
                <div className="bg-[var(--cv-surface-muted)]/60 rounded-2xl p-4 sm:p-5 border border-[var(--cv-border)]">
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
