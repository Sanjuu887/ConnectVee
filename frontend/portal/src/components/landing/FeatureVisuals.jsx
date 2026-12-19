import { useEffect, useRef, useState } from "react";
import { useTheme } from "../../context/ThemeContext";
import {
  LuCaptions,
  LuLock,
  LuMic,
  LuPause,
  LuPlay,
  LuRotateCcw,
  LuSparkles,
  LuUsers,
  LuFileText,
  LuShieldCheck,
} from "react-icons/lu";

const SIGN_CLIPS = [
  { id: "hello", label: "Hello", src: "/media/signs/hello.mp4" },
  { id: "morning", label: "Morning", src: "/media/signs/morning.mp4" },
  { id: "good", label: "Good", src: "/media/signs/good.mp4" },
  { id: "help", label: "Help", src: "/media/signs/help.mp4" },
  { id: "meet", label: "Meet", src: "/media/signs/meet.mp4" },
];

/* ==========================================================================
   01 — INCLUSIVE COMMUNICATION
   ========================================================================== */
export function InclusiveVisual({ variant = "studio" }) {
  const isCompact = variant === "showcase";
  const { isDark } = useTheme();
  const [showLiveClip, setShowLiveClip] = useState(false);
  const [clip, setClip] = useState(SIGN_CLIPS[0]);
  const [stagePlaying, setStagePlaying] = useState(true);
  const [videoError, setVideoError] = useState(false);
  const stageVideoRef = useRef(null);
  const vocabVideoRef = useRef(null);

  useEffect(() => {
    const video = showLiveClip ? vocabVideoRef.current : stageVideoRef.current;
    if (!video || videoError) return;
    if (showLiveClip || stagePlaying) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [clip.src, showLiveClip, stagePlaying, videoError]);

  const handleSelectClip = (nextClip) => {
    setVideoError(false);
    setClip(nextClip);
    setStagePlaying(true);
  };

  const toggleStagePlayback = () => {
    const video = stageVideoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().then(() => setStagePlaying(true)).catch(() => setStagePlaying(false));
    } else {
      video.pause();
      setStagePlaying(false);
    }
  };

  return (
    <div
      className={
        isCompact
          ? "relative h-full w-full rounded-2xl overflow-hidden bg-[#060b12] border border-white/10 flex flex-col justify-between"
          : `rounded-[26px] border p-4 sm:p-5 space-y-3.5 transition-colors ${
              isDark
                ? "border-[#7dd3fc]/20 bg-[#080d14] text-white shadow-[0_24px_58px_-22px_rgba(0,0,0,0.88)]"
                : "border-white/95 bg-white/85 backdrop-blur-xl shadow-[0_24px_54px_-22px_rgba(10,15,20,0.16)]"
            }`
      }
    >
      {!isCompact && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 pb-3 border-b ${
            isDark ? "border-white/10" : "border-[#0a0f14]/10"
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#38bdf8]" />
            <span
              className={`cv-mono text-[10.5px] tracking-[0.08em] uppercase ${
                isDark ? "text-white/90" : "text-[#0a0f14]/80"
              }`}
            >
              Speech ↔ Sign Translation Core
            </span>
          </div>
          <div
            className={`inline-flex rounded-full p-0.5 border ${
              isDark ? "bg-white/[0.06] border-white/10" : "bg-[#e8edf2] border-[#0a0f14]/8"
            }`}
          >
            <button
              type="button"
              onClick={() => setShowLiveClip(false)}
              className={`px-3 py-1 rounded-full cv-mono text-[10px] uppercase cursor-pointer transition-all ${
                !showLiveClip
                  ? isDark
                    ? "bg-[#38bdf8] text-[#04070b] font-semibold"
                    : "bg-[#0a0f14] text-white"
                  : isDark
                    ? "text-[#94a3b8]"
                    : "text-[#5a6572]"
              }`}
            >
              3D Avatar Stage
            </button>
            <button
              type="button"
              onClick={() => setShowLiveClip(true)}
              className={`px-3 py-1 rounded-full cv-mono text-[10px] uppercase cursor-pointer transition-all ${
                showLiveClip
                  ? isDark
                    ? "bg-[#38bdf8] text-[#04070b] font-semibold"
                    : "bg-[#0a0f14] text-white"
                  : isDark
                    ? "text-[#94a3b8]"
                    : "text-[#5a6572]"
              }`}
            >
              Sign Vocabulary
            </button>
          </div>
        </div>
      )}

      {!isCompact && showLiveClip ? (
        <div className="space-y-3">
          <div className="relative rounded-2xl overflow-hidden border border-[#0a0f14]/10 bg-[#060b12]">
            {videoError ? (
              <img
                src="/media/studio-avatar.jpg"
                alt={`Sign preview for ${clip.label}`}
                className="w-full aspect-[16/10] object-cover object-center"
              />
            ) : (
              <video
                ref={vocabVideoRef}
                key={clip.src}
                src={clip.src}
                poster="/media/studio-avatar.jpg"
                autoPlay
                controls
                muted
                loop
                playsInline
                preload="auto"
                onError={() => setVideoError(true)}
                className="w-full aspect-[16/10] object-contain bg-[#060b12]"
              />
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`cv-mono text-[10px] uppercase tracking-[0.08em] ${
                isDark ? "text-[#94a3b8]" : "text-[#5a6572]"
              }`}
            >
              Active Gloss:{" "}
              <strong className={isDark ? "text-white" : "text-[#0a0f14]"}>{clip.label}</strong>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SIGN_CLIPS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectClip(c)}
                  className={`px-2.5 py-1 rounded-full cv-mono text-[10px] uppercase cursor-pointer transition-colors ${
                    clip.id === c.id
                      ? "bg-[#6ce5ff] text-[#0a0f14] font-semibold"
                      : isDark
                        ? "bg-white/[0.08] text-[#cbd5e1] hover:text-white"
                        : "bg-[#e8edf2] text-[#5a6572] hover:text-[#0a0f14]"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`relative overflow-hidden bg-[#060b12] ${
            isCompact ? "h-full w-full" : "rounded-2xl border border-[#0a0f14]/12 aspect-[16/10]"
          }`}
        >
          {videoError ? (
            <img
              src="/media/studio-avatar.jpg"
              alt={`3D sign-language avatar performing ${clip.label}`}
              className="w-full h-full object-cover object-center"
            />
          ) : (
            <video
              ref={stageVideoRef}
              key={clip.src}
              src={clip.src}
              poster="/media/studio-avatar.jpg"
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              onPlay={() => setStagePlaying(true)}
              onPause={() => setStagePlaying(false)}
              onError={() => setVideoError(true)}
              aria-label={`Sign-language avatar animation for ${clip.label}`}
              className="w-full h-full object-contain object-center bg-[#060b12]"
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#04070b] via-[#04070b]/15 to-transparent"
          />

          {/* Top Bidirectional Pipeline Indicators */}
          <div className="absolute top-3 inset-x-3 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#04070b]/80 backdrop-blur-md border border-[#7dd3fc]/30 cv-mono text-[9.5px] uppercase tracking-[0.08em] text-[#7dd3fc]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#6ce5ff]" />
              Speech → Sign Avatar
            </span>
            <div className="inline-flex items-center gap-1.5">
              {!isCompact && !videoError && (
                <button
                  type="button"
                  onClick={toggleStagePlayback}
                  aria-label={stagePlaying ? "Pause sign animation" : "Play sign animation"}
                  className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#04070b]/80 backdrop-blur-md border border-white/20 text-white hover:border-[#6ce5ff] hover:text-[#6ce5ff] cursor-pointer transition-colors"
                >
                  {stagePlaying ? <LuPause className="w-3 h-3" /> : <LuPlay className="w-3 h-3" />}
                </button>
              )}
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#04070b]/80 backdrop-blur-md border border-white/15 cv-mono text-[9.5px] uppercase tracking-[0.08em] text-white/90">
                <LuMic className="w-3 h-3 text-[#6ce5ff]" />
                Sign → Speech
              </span>
            </div>
          </div>

          {/* Bottom Live Captions & Sign Gloss Bar */}
          <div className="absolute inset-x-3 bottom-3 rounded-xl bg-[#04070b]/88 backdrop-blur-md border border-white/12 px-3.5 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 cv-mono text-[9.5px] uppercase tracking-[0.08em] text-[#38bdf8]">
                <LuCaptions className="w-3.5 h-3.5" />
                Live Captions
              </span>
              <span className="cv-mono text-[9px] uppercase tracking-[0.08em] text-white/60">
                GLOSS: {clip.label.toUpperCase()}
              </span>
            </div>
            <p className="text-[12px] leading-snug text-white/95">
              &ldquo;Welcome everyone — let&apos;s walk through today&apos;s design review together.&rdquo;
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   02 — AI MEETING ASSISTANCE
   ========================================================================== */
export function AssistantVisual({ variant = "studio" }) {
  const isCompact = variant === "showcase";
  const { isDark } = useTheme();

  return (
    <div
      className={
        isCompact
          ? "h-full w-full rounded-2xl bg-[#060b12] border border-white/10 p-4 flex flex-col justify-between text-white overflow-hidden"
          : `rounded-[26px] border bg-[#080d14] text-white p-5 sm:p-6 space-y-4 ${
              isDark
                ? "border-[#7dd3fc]/20 shadow-[0_24px_58px_-22px_rgba(0,0,0,0.88)]"
                : "border-white/95 shadow-[0_24px_54px_-22px_rgba(10,15,20,0.28)]"
            }`
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-[#38bdf8]/15 border border-[#7dd3fc]/35 flex items-center justify-center text-[#7dd3fc]">
            <LuSparkles className="w-3.5 h-3.5" />
          </span>
          <span className="cv-mono text-[10.5px] tracking-[0.08em] uppercase text-white/90">
            AI Meeting Assistant
          </span>
        </div>
        <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/10 cv-mono text-[9px] uppercase tracking-[0.08em] text-[#7dd3fc]">
          Private View
        </span>
      </div>

      {/* Summary + Highlights */}
      <div className={`grid ${isCompact ? "gap-2.5" : "sm:grid-cols-2 gap-3"}`}>
        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5">
          <div className="cv-mono text-[9.5px] uppercase tracking-[0.1em] text-[#38bdf8]">
            Recent Discussion Summary
          </div>
          <p className="text-[11.5px] leading-[1.5] text-[#cbd5e1]">
            Team confirmed Q4 accessibility rollout and assigned caption latency benchmarks to Maya.
          </p>
        </div>

        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5">
          <div className="cv-mono text-[9.5px] uppercase tracking-[0.1em] text-[#7dd3fc]">
            Highlights &amp; Reminders
          </div>
          <ul className="space-y-1 text-[11px] text-[#cbd5e1] list-none p-0 m-0">
            <li className="flex items-center gap-1.5">
              <span className="w-1 h-1 rounded-full bg-[#6ce5ff] shrink-0" />
              <span>Speaker: Maya — Finalize sign lexicon</span>
            </li>
            {!isCompact && (
              <li className="flex items-center gap-1.5">
                <span className="w-1 h-1 rounded-full bg-[#6ce5ff] shrink-0" />
                <span>Personal Reminder: Share deck after call</span>
              </li>
            )}
          </ul>
        </div>
      </div>

      {/* Minimal Grounded Q&A Chat */}
      <div className="space-y-2 pt-1">
        <div className="flex justify-end">
          <div className="rounded-2xl rounded-br-sm bg-[#38bdf8]/18 border border-[#7dd3fc]/30 px-3 py-1.5 text-[11px] text-white">
            What did Liam clarify about access control?
          </div>
        </div>
        <div className="rounded-2xl rounded-bl-sm bg-white/[0.05] border border-white/10 px-3.5 py-2 text-[11.5px] leading-relaxed text-[#cbd5e1]">
          <span className="cv-mono text-[9px] uppercase tracking-[0.08em] text-[#38bdf8] block mb-0.5">
            Grounded in room transcript · 14:22
          </span>
          Hosts control document editor vs. viewer roles directly per active room session.
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   03 — LIVE COLLABORATION
   ========================================================================== */
export function CollaborationVisual({ variant = "studio" }) {
  const isCompact = variant === "showcase";
  const { isDark } = useTheme();
  const [surface, setSurface] = useState("docs");
  const [role, setRole] = useState("editor");

  return (
    <div
      className={
        isCompact
          ? "h-full w-full rounded-2xl bg-[#060b12] border border-white/10 p-4 flex flex-col justify-between text-white overflow-hidden"
          : `rounded-[26px] border bg-[#080d14] text-white p-5 sm:p-6 space-y-4 ${
              isDark
                ? "border-[#7dd3fc]/20 shadow-[0_24px_58px_-22px_rgba(0,0,0,0.88)]"
                : "border-white/95 shadow-[0_24px_54px_-22px_rgba(10,15,20,0.28)]"
            }`
      }
    >
      {/* Top Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <LuFileText className="w-3.5 h-3.5 text-[#38bdf8]" />
          <span className="cv-mono text-[10.5px] tracking-[0.08em] uppercase text-white/90">
            Shared Workspace
          </span>
        </div>

        {!isCompact ? (
          <div className="inline-flex rounded-full bg-white/[0.06] p-0.5 border border-white/10">
            {[
              { id: "docs", label: "Docs" },
              { id: "slides", label: "Slides" },
              { id: "board", label: "Board" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSurface(t.id)}
                className={`px-2.5 py-0.5 rounded-full cv-mono text-[9.5px] uppercase cursor-pointer transition-colors ${
                  surface === t.id ? "bg-[#38bdf8] text-[#04070b] font-semibold" : "text-[#94a3b8]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-400/15 border border-emerald-400/30 cv-mono text-[9px] uppercase text-emerald-300">
            Real-Time Sync
          </span>
        )}
      </div>

      {/* Shared Document Sheet with Multiple Participant Cursors */}
      <div className="relative rounded-xl bg-white/[0.035] border border-white/10 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="cv-display text-[13px] font-medium text-white">
            {surface === "docs" && "Product Accessibility Spec.docx"}
            {surface === "slides" && "Launch Keynote · Slide 04"}
            {surface === "board" && "Session Architecture Board"}
          </span>
          <span className="inline-flex items-center gap-1 cv-mono text-[9px] text-[#7dd3fc]">
            <LuUsers className="w-3 h-3" />
            3 Active
          </span>
        </div>

        {/* Simulated Document Lines + Live Cursors */}
        <div className="space-y-2 py-1.5 border-y border-white/8">
          <div className="flex items-center gap-2">
            <div className="h-2 w-3/5 rounded-full bg-white/18" />
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#38bdf8] text-[#04070b] cv-mono text-[8.5px] font-semibold">
              Maya · Host
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-2 w-4/5 rounded-full bg-white/12" />
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-400/90 text-[#04070b] cv-mono text-[8.5px] font-semibold">
              Liam · Editor
            </span>
          </div>
          <div className="h-2 w-2/3 rounded-full bg-[#38bdf8]/28" />
        </div>

        {/* Viewer / Editor Role Matrix */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {["editor", "viewer"].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => !isCompact && setRole(r)}
                className={`px-2.5 py-0.5 rounded-full cv-mono text-[9px] uppercase border transition-colors ${
                  isCompact ? "cursor-default" : "cursor-pointer"
                } ${
                  role === r
                    ? "bg-[#38bdf8]/20 border-[#7dd3fc]/50 text-[#7dd3fc]"
                    : "bg-transparent border-white/12 text-[#94a3b8]"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <span className="inline-flex items-center gap-1 cv-mono text-[9px] uppercase text-[#94a3b8]">
            <LuLock className="w-3 h-3 text-[#38bdf8]" />
            Host Controlled
          </span>
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   04 — MEETING REWIND
   ========================================================================== */
export function RewindVisual({ variant = "studio" }) {
  const isCompact = variant === "showcase";
  const { isDark } = useTheme();
  const [offset, setOffset] = useState(-64);
  const [paused, setPaused] = useState(false);
  const isLive = offset >= -4;

  const progressPct = Math.round(((180 + offset) / 180) * 100);

  return (
    <div
      className={
        isCompact
          ? "relative h-full w-full rounded-2xl overflow-hidden bg-[#060b12] border border-white/10"
          : `rounded-[26px] border bg-[#080d14] p-4 sm:p-5 space-y-3.5 ${
              isDark
                ? "border-[#7dd3fc]/20 shadow-[0_24px_58px_-22px_rgba(0,0,0,0.88)]"
                : "border-white/95 shadow-[0_24px_54px_-22px_rgba(10,15,20,0.28)]"
            }`
      }
    >
      <div
        className={`relative overflow-hidden bg-[#060b12] ${
          isCompact ? "h-full w-full" : "rounded-2xl border border-white/10 aspect-[16/10]"
        }`}
      >
        <img
          src="/media/studio-rewind-frame.jpg"
          alt="ConnectVee Meeting Rewind video playback stage"
          loading="lazy"
          className="w-full h-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#04070b] via-transparent to-[#04070b]/45"
        />

        {/* Top Live vs Replay Status */}
        <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
          <span className="px-2.5 py-1 rounded-full bg-[#04070b]/80 backdrop-blur-md border border-white/15 cv-mono text-[9.5px] uppercase tracking-[0.08em] text-white/85">
            Personal Timeline · 1.0x
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#04070b]/85 backdrop-blur-md border border-[#7dd3fc]/35 cv-mono text-[9.5px] uppercase tracking-[0.08em] text-white">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isLive ? "bg-emerald-400" : "bg-[#38bdf8]"
              }`}
            />
            {isLive ? "LIVE" : `REPLAY ${offset}s`}
          </span>
        </div>

        {/* Overlay Timeline for Compact Showcase Mode */}
        {isCompact && (
          <div className="absolute inset-x-3 bottom-3 rounded-xl bg-[#04070b]/90 backdrop-blur-md border border-[#7dd3fc]/25 p-3 space-y-2">
            <div className="flex items-center justify-between cv-mono text-[9.5px] uppercase">
              <span className="text-[#7dd3fc]">SEEK · -01:04</span>
              <span className="text-emerald-300">RETURN TO LIVE ●</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] to-[#7dd3fc]"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Interactive Rewind Controls in Capabilities Section */}
      {!isCompact && (
        <div className="rounded-2xl bg-[#04070b] border border-white/10 text-white px-4 py-3 flex flex-col sm:flex-row items-center gap-3">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? "Resume replay" : "Pause replay"}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/18 flex items-center justify-center text-[#6ce5ff] cursor-pointer shrink-0 transition-colors"
          >
            {paused ? <LuPlay className="w-3.5 h-3.5" /> : <LuPause className="w-3.5 h-3.5" />}
          </button>

          <input
            type="range"
            min={-180}
            max={0}
            value={offset}
            onChange={(e) => setOffset(Number(e.target.value))}
            aria-label="Scrub personal meeting rewind timeline"
            className="w-full accent-[#6ce5ff] cursor-pointer"
          />

          <button
            type="button"
            onClick={() => {
              setOffset(0);
              setPaused(false);
            }}
            className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#6ce5ff] text-[#04070b] cv-mono text-[10px] font-semibold uppercase cursor-pointer hover:bg-[#8fddff] transition-colors"
          >
            <LuRotateCcw className="w-3 h-3" />
            Return to Live
          </button>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   05 — SMART MEETING LOCKER
   ========================================================================== */
export function LockerVisual({ variant = "studio" }) {
  const isCompact = variant === "showcase";
  const { isDark } = useTheme();

  return (
    <div
      className={
        isCompact
          ? "h-full w-full rounded-2xl bg-[#060b12] border border-white/10 p-4 flex flex-col justify-between text-white overflow-hidden"
          : `rounded-[26px] border bg-[#080d14] text-white p-5 sm:p-6 space-y-4 ${
              isDark
                ? "border-[#7dd3fc]/20 shadow-[0_24px_58px_-22px_rgba(0,0,0,0.88)]"
                : "border-white/95 shadow-[0_24px_54px_-22px_rgba(10,15,20,0.28)]"
            }`
      }
    >
      {/* Top Vault Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <LuShieldCheck className="w-4 h-4 text-[#38bdf8]" />
          <span className="cv-mono text-[10.5px] tracking-[0.08em] uppercase text-white/90">
            Smart Meeting Locker
          </span>
        </div>
        <span className="px-2.5 py-0.5 rounded-full bg-[#38bdf8]/15 border border-[#7dd3fc]/30 cv-mono text-[9px] uppercase text-[#7dd3fc]">
          Owner Vault
        </span>
      </div>

      {/* Organized Transcript + AI Summary Split */}
      <div className={`grid ${isCompact ? "gap-2.5" : "sm:grid-cols-2 gap-3"}`}>
        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="cv-mono text-[9.5px] uppercase tracking-[0.08em] text-[#38bdf8]">
              Transcript Preview
            </span>
            <span className="cv-mono text-[9px] text-[#94a3b8]">.TXT / .MD</span>
          </div>
          <div className="space-y-1.5 text-[11px] leading-snug text-[#cbd5e1]">
            <div>
              <span className="cv-mono text-[9.5px] text-[#7dd3fc] mr-1.5">04:12</span>
              <span>Maya: Inclusive captions synced across all rooms.</span>
            </div>
            {!isCompact && (
              <div>
                <span className="cv-mono text-[9.5px] text-[#7dd3fc] mr-1.5">04:38</span>
                <span>Liam: Recording archived with UID sharing enabled.</span>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5">
          <div className="cv-mono text-[9.5px] uppercase tracking-[0.08em] text-[#7dd3fc]">
            AI Summary Preview
          </div>
          <p className="text-[11.5px] leading-[1.5] text-[#cbd5e1]">
            Design architecture approved. Saved clip, transcript, and summary indexed in personal locker.
          </p>
        </div>
      </div>

      {/* Bottom Controlled Sharing Footer */}
      <div className="rounded-xl bg-white/[0.03] border border-white/10 px-3.5 py-2 flex items-center justify-between gap-2">
        <span className="cv-mono text-[9.5px] uppercase tracking-[0.06em] text-[#94a3b8]">
          Controlled UID Sharing · Read-Only
        </span>
        <span className="cv-mono text-[9.5px] uppercase text-[#6ce5ff]">Revocable Anytime</span>
      </div>
    </div>
  );
}
