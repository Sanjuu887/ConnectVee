import { useEffect, useMemo, useRef, useState } from "react";
import {
  Copy,
  Check,
  Users,
  Sun,
  Moon,
  MoreHorizontal,
  FolderLock,
  Radio,
  Wifi,
  WifiOff,
  Clock,
  Accessibility,
  Sparkles,
  LayoutDashboard,
  ShieldCheck,
  ChevronDown,
  RotateCcw,
} from "lucide-react";
import { useTheme } from "../features/theme.jsx";
import { ConnectVeeEmblem } from "./ConnectVeeLoader";

export default function TopBar({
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
        const userData = {
          displayName: uname || "",
          email: uemail || "",
          initials: uinitials || "",
        };
        localStorage.setItem("connectvee_user", JSON.stringify(userData));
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

  const fmt = (s) => {
    const h = String(Math.floor(s / 3600)).padStart(2, "0");
    const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const sec = String(s % 60).padStart(2, "0");
    return `${h}:${m}:${sec}`;
  };

  const toggleIntel = (feature) => {
    onSelectFeature?.(feature);
  };

  const votes = recordingConsent?.votes || {};
  const voteEntries = Object.entries(votes);
  const consentedCount = voteEntries.filter(([, vote]) => vote === true).length;
  const myVote = peerId ? votes[peerId] : undefined;

  return (
    <header
      className="flex items-center justify-between gap-2 sm:gap-3 h-[58px] px-3 sm:px-5 border-b shrink-0 z-[60] relative backdrop-blur-xl transition-colors"
      style={{
        background: "var(--cv-glass)",
        borderColor: "var(--cv-border)",
        color: "var(--cv-text)",
      }}
    >
      {/* Left — ConnectVee Emblem, Meeting Title, Invite, LIVE/Recording & Compact Consent, Duration, Participants */}
      <div className="flex items-center gap-2 min-w-0">
        <ConnectVeeEmblem darkSurface={isDark} size={23} showWordmark={false} />

        <h1 className="cv-display text-[13.5px] sm:text-[15px] font-semibold truncate max-w-[96px] sm:max-w-[170px]">
          {meetingName || "ConnectVee Meeting"}
        </h1>

        {roomId && (
          <button
            type="button"
            onClick={copyMeetingLink}
            title="Copy invite link"
            className="hidden xl:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-[11px] cursor-pointer transition-all duration-150 hover:border-[var(--cv-border-strong)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50"
            style={{
              background: "var(--cv-surface-muted)",
              borderColor: linkCopied ? "var(--cv-emerald)" : "var(--cv-border)",
              color: linkCopied ? "var(--cv-emerald)" : "var(--cv-text-muted)",
            }}
          >
            <code className="cv-mono">{roomId}</code>
            {linkCopied ? <Check size={11} /> : <Copy size={11} />}
            <span>{linkCopied ? "Copied" : "Copy Invite"}</span>
          </button>
        )}

        {/* Live / Recording Indicator */}
        {isRecording || recordingActive ? (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-[10.5px] font-semibold shrink-0"
            style={{
              background: "rgba(239, 68, 68, 0.14)",
              borderColor: "rgba(239, 68, 68, 0.3)",
              color: "var(--cv-danger)",
            }}
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-current opacity-65" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-current" />
            </span>
            <span className="cv-mono tabular-nums">REC {fmt(recordingSeconds)}</span>
          </span>
        ) : (
          <span
            role="status"
            className="hidden sm:inline-flex items-center gap-1 h-7 px-2.5 rounded-full border cv-mono text-[10px] font-semibold shrink-0"
            style={{
              background: connected ? "var(--cv-accent-soft)" : "rgba(217, 119, 6, 0.14)",
              borderColor: connected ? "var(--cv-border-strong)" : "rgba(217, 119, 6, 0.3)",
              color: connected ? "var(--cv-accent)" : "var(--cv-amber)",
            }}
          >
            <Radio size={10} />
            <span>{connected ? "LIVE" : "CONNECTING"}</span>
          </span>
        )}

        {/* Compact Recording Consent Control */}
        <div ref={consentRef} className="relative shrink-0">
          {recordingConsent && connected ? (
            <>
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
                className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-[11px] font-medium cursor-pointer transition-all duration-150 hover:border-[var(--cv-border-strong)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50"
                style={{
                  background:
                    myVote === true
                      ? "rgba(16, 185, 129, 0.12)"
                      : myVote === false
                        ? "rgba(239, 68, 68, 0.1)"
                        : "var(--cv-surface-muted)",
                  borderColor:
                    myVote === true
                      ? "rgba(16, 185, 129, 0.32)"
                      : myVote === false
                        ? "rgba(239, 68, 68, 0.28)"
                        : "var(--cv-border)",
                  color:
                    myVote === true
                      ? "var(--cv-emerald)"
                      : myVote === false
                        ? "var(--cv-danger)"
                        : "var(--cv-text-muted)",
                }}
              >
                <ShieldCheck size={12} className="shrink-0" />
                <span className="hidden md:inline whitespace-nowrap">
                  {myVote === true ? "Consented" : myVote === false ? "Declined" : "Consent"}
                </span>
                <span className="cv-mono text-[10px] opacity-85 tabular-nums">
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
                  className="cv-modal-enter absolute left-0 top-full mt-2 w-72 rounded-2xl border p-3.5 z-[70] shadow-2xl space-y-3"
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
                      {consentedCount}/{voteEntries.length} consented
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-xl bg-[var(--cv-surface-muted)] border border-[var(--cv-border)]">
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
                      className="h-8 px-2.5 rounded-xl text-[11px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 hover:bg-emerald-500/25 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all duration-150 active:scale-[0.97]"
                    >
                      Consent to recording
                    </button>
                    <button
                      type="button"
                      onClick={() => onRecordingVote?.(false)}
                      className="h-8 px-2.5 rounded-xl text-[11px] font-medium bg-[var(--cv-surface-muted)] text-[var(--cv-text)] border border-[var(--cv-border)] hover:bg-[var(--cv-surface-hover)] cursor-pointer transition-all duration-150 active:scale-[0.97]"
                    >
                      {myVote === true ? "Withdraw consent" : "Decline recording"}
                    </button>
                  </div>

                  <div className="space-y-1.5 pt-1 border-t border-[var(--cv-border)]">
                    <div className="text-[10.5px] font-medium text-[var(--cv-text-muted)]">
                      Participant consent
                    </div>
                    <ul className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
                      {voteEntries.map(([id, vote]) => (
                        <li
                          key={id}
                          className="text-[11px] text-[var(--cv-text)] flex items-center justify-between gap-2 py-0.5"
                        >
                          <span className="truncate">{id === peerId ? "You" : participantNames[id] || id}</span>
                          <span
                            className="font-semibold shrink-0"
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
                      Participant-wise consent · Non-consenting media excluded
                    </p>
                  </div>
                </section>
              )}
            </>
          ) : (
            <span
              className="hidden lg:inline-flex items-center gap-1 h-7 px-2.5 rounded-full border text-[10.5px]"
              style={{
                background: "var(--cv-surface-muted)",
                borderColor: "var(--cv-border)",
                color: "var(--cv-text-muted)",
              }}
              title="Waiting for room recording status"
            >
              <ShieldCheck size={11} />
              <span>Rec sync</span>
            </span>
          )}
        </div>

        <div
          className="hidden lg:inline-flex items-center gap-1 h-7 px-2.5 rounded-full border cv-mono text-[10.5px] tabular-nums"
          style={{
            background: "var(--cv-surface-muted)",
            borderColor: "var(--cv-border)",
            color: "var(--cv-text-muted)",
          }}
          title="Meeting duration"
        >
          <Clock size={11} />
          <span>{fmt(meetingSeconds)}</span>
        </div>

        <div
          className="hidden sm:inline-flex items-center gap-1 h-7 px-2.5 rounded-full border cv-mono text-[10.5px]"
          style={{
            background: "var(--cv-surface-muted)",
            borderColor: "var(--cv-border)",
            color: "var(--cv-text)",
          }}
          title="Participants in meeting"
        >
          <Users size={11} style={{ color: "var(--cv-accent)" }} />
          <span>{(peerCount || 0) + 1}</span>
        </div>

        {(() => {
          const level = !connected
            ? "offline"
            : networkQuality?.level || "good";
          const color =
            level === "good"
              ? "var(--cv-emerald)"
              : level === "fair"
                ? "var(--cv-amber)"
                : level === "poor"
                  ? "var(--cv-danger)"
                  : "var(--cv-amber)";
          const label = !connected
            ? reconnecting
              ? "Reconnecting…"
              : "Connecting…"
            : level === "good"
              ? "Good"
              : level === "fair"
                ? "Fair"
                : "Poor";
          const metrics = [];
          if (typeof networkQuality?.rttMs === "number") metrics.push(`RTT ${networkQuality.rttMs}ms`);
          if (typeof networkQuality?.jitterMs === "number") metrics.push(`Jitter ${networkQuality.jitterMs}ms`);
          if (typeof networkQuality?.packetLossPct === "number") metrics.push(`Loss ${networkQuality.packetLossPct}%`);
          const title = metrics.length > 0 ? `Network: ${label} (${metrics.join(" · ")})` : `Network: ${label}`;
          return (
            <div
              role="status"
              aria-label={title}
              className="hidden sm:inline-flex items-center gap-1 h-7 px-2 rounded-full border cv-mono text-[10px] font-medium shrink-0"
              style={{
                background: "var(--cv-surface-muted)",
                borderColor: level === "poor" ? "rgba(239, 68, 68, 0.35)" : "var(--cv-border)",
                color,
              }}
              title={title}
            >
              {connected ? <Wifi size={11} className={level === "poor" ? "animate-pulse" : ""} /> : <WifiOff size={11} className="animate-pulse" />}
              <span className="hidden xl:inline">{label}</span>
            </div>
          );
        })()}
      </div>

      {/* Upper-Right — Prominent ConnectVee Intelligence Group + Theme & More */}
      <div className="flex items-center gap-2 shrink-0">
        <nav
          aria-label="ConnectVee Intelligence"
          className="flex items-center gap-1.5 px-2 py-1 rounded-full border shadow-xs"
          style={{
            background: isDark ? "rgba(56, 189, 248, 0.16)" : "rgba(255, 255, 255, 0.72)",
            borderColor: "var(--cv-border-strong)",
          }}
        >
          <IntelligenceButton
            icon={Accessibility}
            label="Inclusive Mode"
            active={Boolean(inclusiveMode || inclusiveActive)}
            onClick={onToggleInclusive}
          />
          <IntelligenceButton
            icon={Sparkles}
            label="AI Assistant"
            active={Boolean(openPanels.assistant || activeFeature === "AI Assistant")}
            onClick={() => toggleIntel("AI Assistant")}
          />
          <IntelligenceButton
            icon={LayoutDashboard}
            label="Collaboration"
            active={Boolean(openPanels.collaboration || activeFeature === "Collaboration")}
            onClick={() => toggleIntel("Collaboration")}
          />
          <IntelligenceButton
            icon={RotateCcw}
            label="Rewind"
            active={Boolean(rewindOpen || openPanels.rewind || activeFeature === "Rewind")}
            onClick={() => toggleIntel("Rewind")}
          />
        </nav>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${isDark ? "light" : "dark"} theme`}
          title={`Switch to ${isDark ? "light" : "dark"} theme`}
          className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer transition-all duration-150 hover:bg-[var(--cv-surface-hover)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50"
          style={{
            background: "var(--cv-surface)",
            borderColor: "var(--cv-border-strong)",
            color: "var(--cv-text)",
          }}
        >
          {isDark ? <Sun size={14} style={{ color: "var(--cv-accent)" }} /> : <Moon size={14} />}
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
            className="inline-flex items-center gap-1 h-8 pl-2 pr-1 rounded-full border cursor-pointer transition-all duration-150 hover:bg-[var(--cv-surface-hover)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50"
            style={{
              background: "var(--cv-surface)",
              borderColor: "var(--cv-border-strong)",
              color: "var(--cv-text)",
            }}
          >
            <MoreHorizontal size={14} />
            <span
              className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold"
              style={{
                background: "var(--cv-accent)",
                color: "var(--cv-accent-contrast)",
              }}
            >
              {userInitials}
            </span>
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Meeting options"
              className="cv-modal-enter absolute right-0 top-full mt-2 w-60 rounded-2xl border p-2 z-[70] space-y-1 shadow-2xl"
              style={{
                background: "var(--cv-surface)",
                borderColor: "var(--cv-border-strong)",
                boxShadow: "var(--cv-shadow)",
              }}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  copyMeetingLink?.();
                  setMenuOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-left cursor-pointer hover:bg-[var(--cv-surface-hover)] transition-colors"
                style={{ background: "var(--cv-surface-muted)", color: "var(--cv-text)" }}
              >
                {linkCopied ? (
                  <Check size={14} style={{ color: "var(--cv-emerald)" }} />
                ) : (
                  <Copy size={14} style={{ color: "var(--cv-accent)" }} />
                )}
                <span>{linkCopied ? "Invite Link Copied" : "Copy Invite Link"}</span>
              </button>

              {onOpenSettings && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-left cursor-pointer hover:bg-[var(--cv-surface-hover)] transition-colors"
                  style={{ color: "var(--cv-text)" }}
                >
                  <span>Meeting Settings</span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenLockerOptions?.();
                }}
                className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium cursor-pointer hover:bg-[var(--cv-surface-hover)] transition-colors text-left"
                style={{ color: "var(--cv-text)" }}
              >
                <span className="inline-flex items-center gap-2.5">
                  <FolderLock size={14} style={{ color: "var(--cv-accent)" }} />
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
}

function IntelligenceButton({ icon, label, active, onClick }) {
  const IconComp = icon;
  const style = active
    ? {
        background: "var(--cv-accent)",
        color: "var(--cv-accent-contrast)",
        borderColor: "transparent",
        boxShadow: "0 2px 10px var(--cv-accent-soft)",
      }
    : {
        background: "var(--cv-surface-hover)",
        color: "var(--cv-accent)",
        borderColor: "var(--cv-border-strong)",
      };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={Boolean(active)}
      aria-label={label}
      title={label}
      className="inline-flex items-center gap-1.5 h-7 px-2.5 sm:px-3 rounded-full border text-[11.5px] font-semibold transition-all duration-150 cursor-pointer hover:border-[var(--cv-accent)] hover:brightness-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50"
      style={style}
    >
      <IconComp size={13.5} strokeWidth={2} className="shrink-0" />
      <span className="hidden md:inline whitespace-nowrap">{label}</span>
    </button>
  );
}
