import { useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  ShieldCheck,
  Video as VideoIcon,
  ArrowRight,
  ArrowLeft,
  Sun,
  Moon,
  Accessibility,
  Monitor,
  Copy,
  Check,
  AlertTriangle,
} from "lucide-react";
import { ConnectVeeEmblem } from "./ConnectVeeLoader";
import { useTheme } from "../features/theme.jsx";

function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CV";
  const first = parts[0]?.[0] || "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase() || "CV";
}

function getPermissionLabel(allowed, mediaAvailable) {
  if (!mediaAvailable) return { text: "Unavailable", tone: "amber" };
  if (allowed === true) return { text: "Granted", tone: "emerald" };
  if (allowed === false) return { text: "Denied", tone: "danger" };
  return { text: "Pending", tone: "muted" };
}

/**
 * Shared Pre-Join Studio UI used by both Host Setup / Admitted Pre-Join (`MeetingUI`)
 * and Participant Lobby (`MeetingLobby`). Preserves exact labels and existing handlers.
 */
export default function PreJoinStudio({
  roleLabel = "Host Setup",
  meetingName = "Meeting",
  roomId = "",
  hostName = "",
  isHost = false,
  displayName = "",
  onDisplayNameChange,
  nameError = "",
  inclusiveMode = false,
  onSelectMode,
  modeSelected = true,
  previewRef,
  previewStream = null,
  cameraAllowed = null,
  micAllowed = null,
  enableCamera = true,
  enableMic = true,
  onToggleCamera,
  onToggleMic,
  onRequestPermissions,
  permissionLoading = false,
  insecureContext = false,
  mediaAvailable = true,
  audioDevices = [],
  videoDevices = [],
  selectedAudioId = "",
  selectedVideoId = "",
  onSelectAudioDevice,
  onSelectVideoDevice,
  primaryButtonLabel = "Start Meeting",
  primaryDisabled = false,
  onPrimaryAction,
  secondaryRetryLabel = "",
  onRetryPermissions,
  onGoBack,
  backLabel = "Dashboard",
  recordingPreference = null,
  onSelectRecordingPreference = null,
}) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const [copiedId, setCopiedId] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const audioCtxRef = useRef(null);

  const initials = getInitials(displayName || hostName || "User");
  const camBadge = getPermissionLabel(cameraAllowed, mediaAvailable);
  const micBadge = getPermissionLabel(micAllowed, mediaAvailable);

  // Real microphone audio activity indicator when mic is enabled and stream has audio track
  const activeMicLevel = micAllowed && enableMic ? micLevel : 0;

  useEffect(() => {
    const audioTrack = previewStream?.getAudioTracks?.()[0];
    if (!micAllowed || !enableMic || !audioTrack || audioTrack.readyState !== "live") {
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    let rafId = 0;
    let ctx;
    let src;
    try {
      ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      src = ctx.createMediaStreamSource(new MediaStream([audioTrack]));
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const sample = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = data.length ? sum / data.length : 0;
        setMicLevel(Math.min(100, Math.round((avg / 90) * 100)));
        rafId = requestAnimationFrame(sample);
      };
      rafId = requestAnimationFrame(sample);
    } catch {
      rafId = requestAnimationFrame(() => setMicLevel(0));
    }

    return () => {
      cancelAnimationFrame(rafId);
      try { src?.disconnect(); } catch { /* ignore */ }
      try { ctx?.close(); } catch { /* ignore */ }
      audioCtxRef.current = null;
    };
  }, [previewStream, micAllowed, enableMic]);

  const handleCopyRoomId = () => {
    if (!roomId || !navigator.clipboard?.writeText) return;
    navigator.clipboard.writeText(roomId).then(() => {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    }).catch(() => {});
  };

  return (
    <div
      data-theme={theme}
      className="min-h-screen w-full flex flex-col transition-colors duration-250"
      style={{
        background: isDark
          ? "radial-gradient(80% 55% at 50% 0%, rgba(56,189,248,0.09) 0%, #04070B 70%)"
          : "radial-gradient(80% 55% at 50% 0%, rgba(108,229,255,0.16) 0%, #E8EDF2 72%)",
        color: "var(--cv-text)",
      }}
    >
      {/* Compact Studio Header */}
      <header
        className="w-full h-16 px-4 sm:px-8 border-b flex items-center justify-between gap-4 backdrop-blur-xl shrink-0"
        style={{
          background: "var(--cv-glass)",
          borderColor: "var(--cv-border)",
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          {onGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer transition-colors hover:opacity-90"
              style={{
                background: "var(--cv-surface)",
                borderColor: "var(--cv-border-strong)",
                color: "var(--cv-text-muted)",
              }}
            >
              <ArrowLeft size={14} />
              <span className="hidden sm:inline">{backLabel}</span>
            </button>
          )}
          <div className="hidden sm:block h-4 w-px" style={{ background: "var(--cv-border-strong)" }} />
          <ConnectVeeEmblem darkSurface={isDark} size={26} />
        </div>

        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {roomId && (
            <button
              type="button"
              onClick={handleCopyRoomId}
              title="Copy Room Code"
              className="hidden md:inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs cursor-pointer transition-colors"
              style={{
                background: "var(--cv-surface)",
                borderColor: "var(--cv-border)",
                color: "var(--cv-text-muted)",
              }}
            >
              <span className="truncate max-w-[160px] font-medium" style={{ color: "var(--cv-text)" }}>
                {meetingName}
              </span>
              <span style={{ opacity: 0.35 }}>·</span>
              <code className="cv-mono text-[11px]" style={{ color: "var(--cv-accent)" }}>
                {roomId}
              </code>
              {copiedId ? <Check size={12} style={{ color: "var(--cv-emerald)" }} /> : <Copy size={12} />}
            </button>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${isDark ? "light" : "dark"} theme`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer transition-colors"
            style={{
              background: "var(--cv-surface)",
              borderColor: "var(--cv-border-strong)",
              color: "var(--cv-text)",
            }}
          >
            {isDark ? <Sun size={14} style={{ color: "var(--cv-accent)" }} /> : <Moon size={14} />}
            <span>{isDark ? "Light" : "Dark"}</span>
          </button>
        </div>
      </header>

      {/* Main Two-Column Pre-Join Stage */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 flex items-center">
        <div
          className="w-full rounded-[28px] border p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start backdrop-blur-xl"
          style={{
            background: "var(--cv-surface)",
            borderColor: "var(--cv-border-strong)",
            boxShadow: "var(--cv-shadow)",
          }}
        >
          {/* LEFT COLUMN — Camera Preview Studio & Device Controls */}
          <div className="lg:col-span-7 space-y-4">
            <div
              className="w-full aspect-video rounded-[22px] overflow-hidden border relative flex items-center justify-center transition-all"
              style={{
                background: isDark ? "#050911" : "#101824",
                borderColor:
                  cameraAllowed && enableCamera
                    ? "var(--cv-accent)"
                    : "var(--cv-border-strong)",
                boxShadow:
                  cameraAllowed && enableCamera
                    ? isDark
                      ? "0 0 36px rgba(56,189,248,0.16)"
                      : "0 12px 32px rgba(2,132,199,0.16)"
                    : undefined,
              }}
            >
              <video
                ref={previewRef}
                autoPlay
                playsInline
                muted
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  transform: "scaleX(-1)",
                  display: cameraAllowed && enableCamera ? "block" : "none",
                }}
              />

              {!(cameraAllowed && enableCamera) && (
                <div className="flex flex-col items-center justify-center gap-3 text-center px-6 py-4">
                  <div
                    className="w-20 h-20 rounded-full border-2 flex items-center justify-center text-2xl font-bold tracking-tight"
                    style={{
                      background: "rgba(56, 189, 248, 0.14)",
                      borderColor: "rgba(56, 189, 248, 0.35)",
                      color: "#7DD3FC",
                    }}
                  >
                    {cameraAllowed === false ? (
                      <CameraOff size={28} strokeWidth={1.6} />
                    ) : (
                      initials
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-white">
                      {cameraAllowed === false
                        ? "Camera access denied"
                        : !enableCamera && cameraAllowed
                          ? "Camera is turned off"
                          : "Ready for camera preview"}
                    </p>
                    <p className="text-xs text-slate-400 max-w-xs">
                      {cameraAllowed === false
                        ? "Enable camera permissions in your browser settings or join with audio only."
                        : !enableCamera && cameraAllowed
                          ? "Your initials will appear to participants until you turn video back on."
                          : "Grant browser access below to test your video and microphone."}
                    </p>
                  </div>
                </div>
              )}

              {/* Live Status Overlay */}
              <div className="absolute top-3.5 left-3.5 flex items-center gap-2">
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#04070B]/75 backdrop-blur-md border border-white/15 text-white">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{
                      background:
                        cameraAllowed && enableCamera ? "#34D399" : "#94A3B8",
                    }}
                  />
                  <span className="cv-mono text-[10px] font-semibold tracking-wider uppercase">
                    {cameraAllowed && enableCamera ? "Preview Live" : "Camera Standby"}
                  </span>
                </div>
              </div>

              {/* Audio Activity Pill */}
              {micAllowed && (
                <div className="absolute bottom-3.5 left-3.5 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#04070B]/75 backdrop-blur-md border border-white/15 text-white">
                  {enableMic ? (
                    <Mic size={13} className="text-cyan-400" />
                  ) : (
                    <MicOff size={13} className="text-rose-400" />
                  )}
                  <div className="w-16 h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-75"
                      style={{
                        width: enableMic ? `${Math.max(8, activeMicLevel)}%` : "0%",
                        background: "#38BDF8",
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Camera & Mic Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onToggleCamera}
                disabled={cameraAllowed === null || cameraAllowed === false}
                className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                style={
                  cameraAllowed === false
                    ? { background: "rgba(239, 68, 68, 0.08)", borderColor: "rgba(239, 68, 68, 0.25)" }
                    : cameraAllowed && enableCamera
                      ? { background: "var(--cv-accent-soft)", borderColor: "var(--cv-accent)" }
                      : { background: "var(--cv-surface-muted)", borderColor: "var(--cv-border)" }
                }
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                    style={
                      cameraAllowed === false
                        ? { background: "rgba(239, 68, 68, 0.14)", color: "var(--cv-danger)" }
                        : cameraAllowed && enableCamera
                          ? { background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }
                          : { background: "var(--cv-surface)", color: "var(--cv-text-muted)" }
                    }
                  >
                    {enableCamera && cameraAllowed !== false ? <Camera size={17} /> : <CameraOff size={17} />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">Camera</div>
                    <div
                      className="text-[11px]"
                      style={{
                        color:
                          cameraAllowed === false
                            ? "var(--cv-danger)"
                            : cameraAllowed && enableCamera
                              ? "var(--cv-accent)"
                              : "var(--cv-text-muted)",
                      }}
                    >
                      {cameraAllowed === null
                        ? "Pending permission"
                        : !cameraAllowed
                          ? "Permission denied"
                          : enableCamera
                            ? "Active"
                            : "Turned off"}
                    </div>
                  </div>
                </div>
                <span
                  className="cv-mono text-[10px] uppercase px-2 py-0.5 rounded-full border shrink-0"
                  style={{
                    borderColor: "var(--cv-border)",
                    color:
                      camBadge.tone === "emerald"
                        ? "var(--cv-emerald)"
                        : camBadge.tone === "danger"
                          ? "var(--cv-danger)"
                          : camBadge.tone === "amber"
                            ? "var(--cv-amber)"
                            : "var(--cv-text-muted)",
                  }}
                >
                  {camBadge.text}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleMic}
                disabled={micAllowed === null || micAllowed === false}
                className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                style={
                  micAllowed === false
                    ? { background: "rgba(239, 68, 68, 0.08)", borderColor: "rgba(239, 68, 68, 0.25)" }
                    : micAllowed && enableMic
                      ? { background: "var(--cv-accent-soft)", borderColor: "var(--cv-accent)" }
                      : { background: "var(--cv-surface-muted)", borderColor: "var(--cv-border)" }
                }
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                    style={
                      micAllowed === false
                        ? { background: "rgba(239, 68, 68, 0.14)", color: "var(--cv-danger)" }
                        : micAllowed && enableMic
                          ? { background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }
                          : { background: "var(--cv-surface)", color: "var(--cv-text-muted)" }
                    }
                  >
                    {enableMic && micAllowed !== false ? <Mic size={17} /> : <MicOff size={17} />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">Microphone</div>
                    <div
                      className="text-[11px]"
                      style={{
                        color:
                          micAllowed === false
                            ? "var(--cv-danger)"
                            : micAllowed && enableMic
                              ? "var(--cv-accent)"
                              : "var(--cv-text-muted)",
                      }}
                    >
                      {micAllowed === null
                        ? "Pending permission"
                        : !micAllowed
                          ? "Permission denied"
                          : enableMic
                            ? "Active"
                            : "Muted"}
                    </div>
                  </div>
                </div>
                <span
                  className="cv-mono text-[10px] uppercase px-2 py-0.5 rounded-full border shrink-0"
                  style={{
                    borderColor: "var(--cv-border)",
                    color:
                      micBadge.tone === "emerald"
                        ? "var(--cv-emerald)"
                        : micBadge.tone === "danger"
                          ? "var(--cv-danger)"
                          : micBadge.tone === "amber"
                            ? "var(--cv-amber)"
                            : "var(--cv-text-muted)",
                  }}
                >
                  {micBadge.text}
                </span>
              </button>
            </div>

            {/* Optional Device Selectors when enumerated */}
            {(audioDevices.length > 0 || videoDevices.length > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {videoDevices.length > 0 && (
                  <label className="block space-y-1">
                    <span className="cv-mono text-[10px] uppercase tracking-wider" style={{ color: "var(--cv-text-subtle)" }}>
                      Camera Source
                    </span>
                    <select
                      value={selectedVideoId}
                      onChange={(e) => onSelectVideoDevice?.(e.target.value)}
                      className="cv-input w-full rounded-xl px-3 py-2 text-xs"
                    >
                      {videoDevices.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `Camera ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {audioDevices.length > 0 && (
                  <label className="block space-y-1">
                    <span className="cv-mono text-[10px] uppercase tracking-wider" style={{ color: "var(--cv-text-subtle)" }}>
                      Microphone Source
                    </span>
                    <select
                      value={selectedAudioId}
                      onChange={(e) => onSelectAudioDevice?.(e.target.value)}
                      className="cv-input w-full rounded-xl px-3 py-2 text-xs"
                    >
                      {audioDevices.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `Microphone ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}

            {insecureContext && (
              <div
                className="rounded-2xl border p-3.5 text-xs flex items-start gap-2.5"
                style={{
                  background: "rgba(217, 119, 6, 0.1)",
                  borderColor: "rgba(217, 119, 6, 0.3)",
                }}
              >
                <AlertTriangle size={16} className="shrink-0 mt-0.5" style={{ color: "var(--cv-amber)" }} />
                <div className="space-y-0.5">
                  <p className="font-semibold" style={{ color: "var(--cv-amber)" }}>
                    Camera &amp; Microphone Unavailable on Non-HTTPS Origin
                  </p>
                  <p className="leading-relaxed" style={{ color: "var(--cv-text-muted)" }}>
                    Browsers require HTTPS or localhost for media devices. You can still continue without devices.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN — Meeting Info, Identity, Communication Mode & Action */}
          <div className="lg:col-span-5 flex flex-col justify-between space-y-5">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full cv-mono text-[10px] uppercase tracking-wider font-semibold"
                  style={{
                    background: "var(--cv-accent-soft)",
                    color: "var(--cv-accent)",
                    border: "1px solid var(--cv-border-strong)",
                  }}
                >
                  <VideoIcon size={12} />
                  {roleLabel}
                </span>
                {roomId && (
                  <code
                    className="cv-mono text-[11px] px-2.5 py-1 rounded-full border"
                    style={{
                      background: "var(--cv-surface-muted)",
                      borderColor: "var(--cv-border)",
                      color: "var(--cv-text-muted)",
                    }}
                  >
                    {roomId}
                  </code>
                )}
              </div>

              <h1 className="cv-display text-2xl sm:text-[28px] font-semibold tracking-tight leading-tight">
                {isHost ? meetingName : `Join "${meetingName}"`}
              </h1>

              {hostName && (
                <p className="text-xs" style={{ color: "var(--cv-text-muted)" }}>
                  Hosted by <strong style={{ color: "var(--cv-text)" }}>{hostName}</strong>
                </p>
              )}
              <p className="text-xs leading-relaxed" style={{ color: "var(--cv-text-muted)" }}>
                {isHost
                  ? "Confirm your display name, devices, and communication mode before starting the session."
                  : "Set up your camera, display name, and communication mode before entering."}
              </p>
            </div>

            {/* Display Name */}
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="prejoin-display-name"
                  className="block cv-mono text-[10px] uppercase tracking-wider font-semibold mb-1.5"
                  style={{ color: "var(--cv-text-muted)" }}
                >
                  Display Name {isHost ? "(Host)" : "(Participant)"}
                </label>
                <input
                  id="prejoin-display-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => onDisplayNameChange?.(e.target.value)}
                  placeholder="Enter your name for this meeting"
                  maxLength={40}
                  className="cv-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                  style={nameError ? { borderColor: "var(--cv-danger)" } : undefined}
                />
                {nameError && (
                  <p className="mt-1.5 text-xs" style={{ color: "var(--cv-danger)" }}>
                    {nameError}
                  </p>
                )}
              </div>

              {/* Communication Mode Cards */}
              <div>
                <span
                  className="block cv-mono text-[10px] uppercase tracking-wider font-semibold mb-2"
                  style={{ color: "var(--cv-text-muted)" }}
                >
                  Communication Mode
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectMode?.(false)}
                    className="p-3.5 rounded-2xl border text-left transition-all cursor-pointer space-y-2"
                    style={
                      modeSelected && !inclusiveMode
                        ? { borderColor: "var(--cv-accent)", background: "var(--cv-accent-soft)" }
                        : { borderColor: "var(--cv-border)", background: "var(--cv-surface-muted)" }
                    }
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="w-8 h-8 rounded-xl flex items-center justify-center"
                        style={
                          modeSelected && !inclusiveMode
                            ? { background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }
                            : { background: "var(--cv-surface)", color: "var(--cv-text-muted)" }
                        }
                      >
                        <Monitor size={15} />
                      </span>
                      {modeSelected && !inclusiveMode && (
                        <span className="cv-mono text-[9.5px] uppercase font-semibold" style={{ color: "var(--cv-accent)" }}>
                          Active
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold">Normal Mode</div>
                      <div className="text-[11px] leading-snug mt-0.5" style={{ color: "var(--cv-text-muted)" }}>
                        Standard video and audio communication.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectMode?.(true)}
                    className="p-3.5 rounded-2xl border text-left transition-all cursor-pointer space-y-2"
                    style={
                      modeSelected && inclusiveMode
                        ? { borderColor: "var(--cv-accent)", background: "var(--cv-accent-soft)" }
                        : { borderColor: "var(--cv-border)", background: "var(--cv-surface-muted)" }
                    }
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="w-8 h-8 rounded-xl flex items-center justify-center"
                        style={
                          modeSelected && inclusiveMode
                            ? { background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }
                            : { background: "var(--cv-surface)", color: "var(--cv-text-muted)" }
                        }
                      >
                        <Accessibility size={15} />
                      </span>
                      {modeSelected && inclusiveMode && (
                        <span className="cv-mono text-[9.5px] uppercase font-semibold" style={{ color: "var(--cv-accent)" }}>
                          Active
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold">Inclusive Mode</div>
                      <div className="text-[11px] leading-snug mt-0.5" style={{ color: "var(--cv-text-muted)" }}>
                        Speech-to-sign and sign-to-speech communication.
                      </div>
                    </div>
                  </button>
                </div>

                {modeSelected && inclusiveMode && (
                  <div
                    className="mt-2.5 rounded-xl border px-3.5 py-2.5 text-[11px] leading-relaxed"
                    style={{
                      background: "var(--cv-accent-soft)",
                      borderColor: "var(--cv-border-strong)",
                      color: "var(--cv-text)",
                    }}
                  >
                    Enables live 3D sign-language avatar translation for spoken words plus webcam Sign-to-Speech synthesis for your session only.
                  </div>
                )}
              </div>

              {onSelectRecordingPreference && (
                <div>
                  <span
                    className="block cv-mono text-[10px] uppercase tracking-wider font-semibold mb-2"
                    style={{ color: "var(--cv-text-muted)" }}
                  >
                    Recording Preference
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectRecordingPreference(recordingPreference === true ? null : true)}
                      className="px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer"
                      style={
                        recordingPreference === true
                          ? { borderColor: "#10B981", background: "rgba(16, 185, 129, 0.12)" }
                          : { borderColor: "var(--cv-border)", background: "var(--cv-surface-muted)" }
                      }
                    >
                      <div className="text-xs font-semibold">Allow recording</div>
                      <div className="text-[10.5px] mt-0.5" style={{ color: "var(--cv-text-muted)" }}>
                        Include my audio &amp; video
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectRecordingPreference(recordingPreference === false ? null : false)}
                      className="px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer"
                      style={
                        recordingPreference === false
                          ? { borderColor: "#F59E0B", background: "rgba(245, 158, 11, 0.12)" }
                          : { borderColor: "var(--cv-border)", background: "var(--cv-surface-muted)" }
                      }
                    >
                      <div className="text-xs font-semibold">Decline recording</div>
                      <div className="text-[10.5px] mt-0.5" style={{ color: "var(--cv-text-muted)" }}>
                        Strictly exclude my media
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Primary CTA */}
            <div className="space-y-2.5 pt-2">
              {onRequestPermissions ? (
                <button
                  type="button"
                  onClick={onRequestPermissions}
                  disabled={permissionLoading}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60 transition-opacity hover:opacity-95"
                  style={{
                    background: "var(--cv-accent)",
                    color: "var(--cv-accent-contrast)",
                  }}
                >
                  <ShieldCheck size={17} />
                  <span>{permissionLoading ? "Requesting Access..." : "Allow Camera & Microphone"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onPrimaryAction}
                  disabled={primaryDisabled}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-opacity hover:opacity-95"
                  style={{
                    background: "var(--cv-accent)",
                    color: "var(--cv-accent-contrast)",
                  }}
                >
                  <span>{primaryButtonLabel}</span>
                  <ArrowRight size={17} />
                </button>
              )}

              {secondaryRetryLabel && onRetryPermissions && (
                <button
                  type="button"
                  onClick={onRetryPermissions}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full border text-xs font-semibold cursor-pointer transition-colors"
                  style={{
                    background: "var(--cv-surface-muted)",
                    borderColor: "var(--cv-border-strong)",
                    color: "var(--cv-text)",
                  }}
                >
                  <ShieldCheck size={15} /> {secondaryRetryLabel}
                </button>
              )}

              {onGoBack && (
                <button
                  type="button"
                  onClick={onGoBack}
                  className="w-full py-2 text-xs font-medium cursor-pointer hover:opacity-80"
                  style={{ color: "var(--cv-text-muted)" }}
                >
                  Go Back
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
