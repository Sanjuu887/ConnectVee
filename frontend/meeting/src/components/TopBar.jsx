import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Copy,
  Check,
  Users,
  Sun,
  Moon,
  MoreHorizontal,
  FolderLock,
  Wifi,
  WifiOff,
  Accessibility,
  Sparkles,
  LayoutDashboard,
  ShieldCheck,
  ChevronDown,
  RotateCcw,
  Settings,
} from "lucide-react";
import { useTheme } from "../features/theme.jsx";
import { ConnectVeeEmblem } from "./ConnectVeeLoader";

function formatDuration(s) {
  const h = String(Math.floor(s / 3600)).padStart(2, "0");
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const sec = String(s % 60).padStart(2, "0");
  return s >= 3600 ? `${h}:${m}:${sec}` : `${m}:${sec}`;
}

const TopBar = memo(function TopBar({
  isRecording,
  recordingActive = false,
  recordingConsent = null,
  peerId = null,
  participantNames = {},
  onRecordingVote,
  meetingSeconds = 0,
  recordingSeconds = 0,
  meetingName,
  roomId,
  copyMeetingLink,
  linkCopied,
  peerCount,
  connected,
  reconnecting = false,
  networkQuality = null,
  inclusiveMode = false,
  inclusiveActive = false,
  onToggleInclusive,
  activeFeature = null,
  openPanels = {},
  rewindOpen = false,
  onSelectFeature,
  themeOverride,
  onToggleThemeOverride,
  onOpenSettings,
  onOpenLockerOptions,
  openLockerAfterMeeting = false,
}) {
  const ctxTheme = useTheme();
  const theme = themeOverride ?? ctxTheme.theme;
  const toggleTheme = onToggleThemeOverride ?? ctxTheme.toggleTheme;
  const isDark = theme === "dark";
  const [menuOpen, setMenuOpen] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const menuRef = useRef(null);
  const consentRef = useRef(null);

  useEffect(() => {
    if (!menuOpen && !consentOpen) return;
    const onPointerDown = (e) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
      if (consentOpen && consentRef.current && !consentRef.current.contains(e.target)) {
        setConsentOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setConsentOpen(false);
      }
    };
    const onBlur = () => {
      setMenuOpen(false);
      setConsentOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onBlur);
    };
  }, [menuOpen, consentOpen]);

  const userInitials = useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const uinitials = params.get("uinitials");
      const uname = params.get("uname");
      const uemail = params.get("uemail");

      if (uinitials || uname) {
        localStorage.setItem(
          "connectvee_user",
          JSON.stringify({
            displayName: uname || "",
            email: uemail || "",
            initials: uinitials || "",
          }),
        );
        if (uinitials) return uinitials;
        const parts = (uname || "").trim().split(/\s+/);
        const f = parts[0]?.[0] || "";
        const l = parts.length > 1 ? parts[parts.length - 1][0] : "";
        return (f + l).toUpperCase() || "U";
      }

      const stored = JSON.parse(localStorage.getItem("connectvee_user") || "{}");
      if (stored.initials) return stored.initials;
      const name = stored.displayName || "";
      const parts = name.trim().split(/\s+/);
      const f = parts[0]?.[0] || "";
      const l = parts.length > 1 ? parts[parts.length - 1][0] : "";
      return (f + l).toUpperCase() || "U";
    } catch {
      return "U";
    }
  }, []);

  const votes = recordingConsent?.votes || {};
  const voteEntries = Object.entries(votes);
  const consentedCount = voteEntries.filter(([, vote]) => vote === true).length;
  const myVote = peerId ? votes[peerId] : undefined;

  const netLevel = !connected ? "offline" : networkQuality?.level || "good";
  const netColor =
    netLevel === "good"
      ? "var(--cv-emerald)"
      : netLevel === "fair" || !connected
        ? "var(--cv-amber)"
        : "var(--cv-danger)";
  const netLabel = !connected
    ? reconnecting
      ? "Reconnecting"
      : "Connecting"
    : netLevel === "offline"
      ? "Disconnected"
      : netLevel === "good"
        ? "Good"
        : netLevel === "fair"
          ? "Fair"
          : "Poor";
  const netMetrics = [];
  if (typeof networkQuality?.rttMs === "number") netMetrics.push(`RTT ${networkQuality.rttMs}ms`);
  if (typeof networkQuality?.jitterMs === "number") netMetrics.push(`Jitter ${networkQuality.jitterMs}ms`);
  if (typeof networkQuality?.packetLossPct === "number") netMetrics.push(`Loss ${networkQuality.packetLossPct}%`);
  const netTitle = netMetrics.length > 0 ? `Network: ${netLabel} (${netMetrics.join(" · ")})` : `Network: ${netLabel}`;

  const toolItems = [
    {
      key: "inclusive",
      icon: Accessibility,
      label: "Inclusive Mode",
      shortLabel: "Inclusive",
      active: Boolean(inclusiveMode || inclusiveActive),
      onClick: onToggleInclusive,
    },
    {
      key: "assistant",
      icon: Sparkles,
      label: "AI Assistant",
      shortLabel: "AI",
      active: Boolean(openPanels.assistant || activeFeature === "AI Assistant"),
      onClick: () => onSelectFeature?.("AI Assistant"),
    },
    {
      key: "collaboration",
      icon: LayoutDashboard,
      label: "Collaboration",
      shortLabel: "Collab",
      active: Boolean(openPanels.collaboration || activeFeature === "Collaboration"),
      onClick: () => onSelectFeature?.("Collaboration"),
    },
    {
      key: "rewind",
      icon: RotateCcw,
      label: "ReLive Rewind",
      shortLabel: "Rewind",
      active: Boolean(rewindOpen || openPanels.rewind || activeFeature === "Rewind"),
      onClick: () => onSelectFeature?.("Rewind"),
    },
  ];

  return (
    <header
      className="flex items-center justify-between gap-3 h-14 px-3.5 sm:px-5 border-b shrink-0 z-[60] relative"
      style={{
        background: "var(--cv-bg-elevated)",
        borderColor: "var(--cv-border)",
        color: "var(--cv-text)",
      }}
    >
      {/* Left: Brand, Title, Quiet Metadata */}
      <div className="flex items-center gap-2.5 min-w-0">
        <ConnectVeeEmblem darkSurface={isDark} size={22} showWordmark={false} />

        <div className="flex items-center gap-2 min-w-0">
          <h1 className="cv-display text-sm sm:text-[15px] font-semibold tracking-tight truncate max-w-[120px] sm:max-w-[210px]">
            {meetingName || "ConnectVee Meeting"}
          </h1>

          {roomId && (
            <button
              type="button"
              onClick={copyMeetingLink}
              title={linkCopied ? "Invite link copied" : `Copy invite link (${roomId})`}
              className="hidden xl:inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-[11px] cursor-pointer hover:bg-[var(--cv-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50"
              style={{
                color: linkCopied ? "var(--cv-emerald)" : "var(--cv-text-muted)",
              }}
            >
              <code className="cv-mono">{roomId}</code>
              {linkCopied ? <Check size={12} /> : <Copy size={12} />}
            </button>
          )}
        </div>

        <span aria-hidden="true" className="hidden md:block h-4 w-px bg-[var(--cv-border-strong)] shrink-0" />

        {/* Quiet Call Metadata: Duration · Count · Connection */}
        <div className="hidden md:flex items-center gap-3 text-[11.5px] text-[var(--cv-text-muted)] shrink-0">
          <span className="cv-mono tabular-nums" title="Meeting duration">
            {formatDuration(meetingSeconds)}
          </span>
          <span className="inline-flex items-center gap-1 tabular-nums" title="Participants in meeting">
            <Users size={12} />
            {(peerCount || 0) + 1}
          </span>
          <span
            role="status"
            aria-label={netTitle}
            title={netTitle}
            className="inline-flex items-center gap-1"
            style={{ color: netColor }}
          >
            {connected ? <Wifi size={12} /> : <WifiOff size={12} />}
            <span className="hidden 2xl:inline text-[11px] font-medium">{netLabel}</span>
          </span>
        </div>

        {/* Recording Badge (only when recording) */}
        {(isRecording || recordingActive) && (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-[11px] font-semibold shrink-0"
            style={{
              background: "rgba(239, 68, 68, 0.14)",
              color: "var(--cv-danger)",
            }}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
            <span className="cv-mono tabular-nums">REC {formatDuration(recordingSeconds)}</span>
          </span>
        )}

        {/* Compact Recording Consent Control */}
        {recordingConsent && connected && (
          <div ref={consentRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setConsentOpen((v) => !v);
              }}
              aria-expanded={consentOpen}
              aria-haspopup="dialog"
              aria-label="Recording consent"
              title="Recording consent & participant status"
              className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md border text-[11px] font-medium cursor-pointer hover:bg-[var(--cv-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50"
              style={{
                borderColor:
                  myVote === true
                    ? "rgba(16, 185, 129, 0.35)"
                    : myVote === false
                      ? "rgba(239, 68, 68, 0.35)"
                      : "var(--cv-border-strong)",
                color:
                  myVote === true
                    ? "var(--cv-emerald)"
                    : myVote === false
                      ? "var(--cv-danger)"
                      : "var(--cv-text-muted)",
              }}
            >
              <ShieldCheck size={12} className="shrink-0" />
              <span className="hidden lg:inline">
                {myVote === true ? "Consented" : myVote === false ? "Declined" : "Consent"}
              </span>
              <span className="cv-mono text-[10px] tabular-nums opacity-85">
                {consentedCount}/{voteEntries.length}
              </span>
              <ChevronDown
                size={11}
                className={`transition-transform duration-150 ${consentOpen ? "rotate-180" : ""}`}
              />
            </button>

            {consentOpen && (
              <section
                aria-label="Recording consent"
                className="cv-modal-enter absolute left-0 top-full mt-2 w-72 rounded-xl border p-3.5 z-[70] space-y-3"
                style={{
                  background: "var(--cv-surface)",
                  borderColor: "var(--cv-border-strong)",
                  boxShadow: "var(--cv-shadow)",
                  color: "var(--cv-text)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full ${recordingActive ? "bg-red-500 animate-pulse" : "bg-current opacity-40"}`}
                    />
                    <span className="text-xs font-semibold">
                      {recordingActive ? "Recording enabled" : "Recording off"}
                    </span>
                  </div>
                  <span className="cv-mono text-[10.5px] text-[var(--cv-text-muted)] tabular-nums">
                    {consentedCount}/{voteEntries.length}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-lg bg-[var(--cv-surface-muted)]">
                  <span className="text-[var(--cv-text-muted)]">Your consent</span>
                  <strong
                    className="font-semibold"
                    style={{
                      color:
                        myVote === true
                          ? "var(--cv-emerald)"
                          : myVote === false
                            ? "var(--cv-danger)"
                            : "var(--cv-text)",
                    }}
                  >
                    {myVote === true ? "Granted" : myVote === false ? "Declined" : "Pending"}
                  </strong>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onRecordingVote?.(true)}
                    disabled={myVote === true}
                    className="h-8 px-2.5 rounded-lg text-[11px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 hover:bg-emerald-500/25 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    Consent to recording
                  </button>
                  <button
                    type="button"
                    onClick={() => onRecordingVote?.(false)}
                    className="h-8 px-2.5 rounded-lg text-[11px] font-medium bg-[var(--cv-surface-muted)] text-[var(--cv-text)] border border-[var(--cv-border)] hover:bg-[var(--cv-surface-hover)] cursor-pointer"
                  >
                    {myVote === true ? "Withdraw consent" : "Decline recording"}
                  </button>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-[var(--cv-border)]">
                  <div className="text-[10.5px] font-medium text-[var(--cv-text-muted)]">
                    Participant consent
                  </div>
                  <ul className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
                    {voteEntries.map(([id, vote]) => (
                      <li key={id} className="text-[11px] flex items-center justify-between gap-2 py-0.5">
                        <span className="truncate">{id === peerId ? "You" : participantNames[id] || id}</span>
                        <span
                          className="font-medium shrink-0"
                          style={{
                            color:
                              vote === true
                                ? "var(--cv-emerald)"
                                : vote === false
                                  ? "var(--cv-danger)"
                                  : "var(--cv-text-muted)",
                          }}
                        >
                          {vote === true ? "Granted" : vote === false ? "Declined" : "Pending"}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[10px] text-[var(--cv-text-subtle)] leading-snug pt-0.5">
                    Non-consenting participants are excluded from saved recordings.
                  </p>
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Right: Feature Tools (grouped cleanly, overflow on mobile) + Theme + Profile/Menu */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <nav
          aria-label="Meeting tools"
          className="hidden sm:flex items-center p-0.5 rounded-lg border"
          style={{
            background: "var(--cv-surface)",
            borderColor: "var(--cv-border)",
          }}
        >
          {toolItems.map((item) => {
            const IconComp = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                aria-pressed={item.active}
                aria-label={item.label}
                title={item.label}
                className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11.5px] font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50"
                style={
                  item.active
                    ? {
                        background: "var(--cv-accent)",
                        color: "var(--cv-accent-contrast)",
                      }
                    : {
                        color: "var(--cv-text-muted)",
                      }
                }
              >
                <IconComp size={13.5} strokeWidth={1.9} className="shrink-0" />
                <span className="hidden lg:inline whitespace-nowrap">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${isDark ? "light" : "dark"} theme`}
          title={`Switch to ${isDark ? "light" : "dark"} theme`}
          className="w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer hover:bg-[var(--cv-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50"
          style={{
            borderColor: "var(--cv-border)",
            color: "var(--cv-text-muted)",
          }}
        >
          {isDark ? <Sun size={14} /> : <Moon size={14} />}
        </button>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setConsentOpen(false);
              setMenuOpen((v) => !v);
            }}
            aria-label="More meeting options"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="inline-flex items-center gap-1.5 h-8 pl-2 pr-1.5 rounded-lg border cursor-pointer hover:bg-[var(--cv-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50"
            style={{
              borderColor: "var(--cv-border)",
              color: "var(--cv-text-muted)",
            }}
          >
            <MoreHorizontal size={15} />
            <span
              className="w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-semibold"
              style={{
                background: "var(--cv-accent-soft)",
                color: "var(--cv-accent)",
              }}
            >
              {userInitials}
            </span>
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Meeting options"
              className="cv-modal-enter absolute right-0 top-full mt-2 w-60 rounded-xl border p-1.5 z-[70] space-y-0.5"
              style={{
                background: "var(--cv-surface)",
                borderColor: "var(--cv-border-strong)",
                boxShadow: "var(--cv-shadow)",
              }}
            >
              {/* Mobile-only overflow tools */}
              <div className="sm:hidden pb-1 mb-1 border-b border-[var(--cv-border)] space-y-0.5">
                {toolItems.map((item) => {
                  const IconComp = item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        item.onClick?.();
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-left cursor-pointer hover:bg-[var(--cv-surface-hover)]"
                      style={{ color: item.active ? "var(--cv-accent)" : "var(--cv-text)" }}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <IconComp size={14} />
                        <span>{item.label}</span>
                      </span>
                      {item.active && (
                        <span className="text-[10px] font-semibold uppercase">Active</span>
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  copyMeetingLink?.();
                  setMenuOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-left cursor-pointer hover:bg-[var(--cv-surface-hover)]"
                style={{ color: "var(--cv-text)" }}
              >
                {linkCopied ? (
                  <Check size={14} style={{ color: "var(--cv-emerald)" }} />
                ) : (
                  <Copy size={14} className="text-[var(--cv-text-muted)]" />
                )}
                <span>{linkCopied ? "Invite link copied" : "Copy invite link"}</span>
              </button>

              {onOpenSettings && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-left cursor-pointer hover:bg-[var(--cv-surface-hover)]"
                  style={{ color: "var(--cv-text)" }}
                >
                  <Settings size={14} className="text-[var(--cv-text-muted)]" />
                  <span>Meeting settings</span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenLockerOptions?.();
                }}
                className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer hover:bg-[var(--cv-surface-hover)] text-left"
                style={{ color: "var(--cv-text)" }}
              >
                <span className="inline-flex items-center gap-2.5">
                  <FolderLock size={14} className="text-[var(--cv-text-muted)]" />
                  <span>Smart Meeting Locker</span>
                </span>
                {openLockerAfterMeeting && (
                  <span className="cv-mono text-[9px] uppercase px-1.5 py-0.5 rounded bg-[var(--cv-accent-soft)] text-[var(--cv-accent)]">
                    Queued
                  </span>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
});

export default TopBar;
