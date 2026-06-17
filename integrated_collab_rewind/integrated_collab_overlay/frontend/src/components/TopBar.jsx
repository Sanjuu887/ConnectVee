import { useState, useEffect, useMemo } from "react";
import {
  LayoutGrid,
  Accessibility,
  LayoutDashboard,
  RotateCcw,
  Sparkles,
  Captions,
  Copy,
  Check,
  Users,
} from "lucide-react";

export default function TopBar({
  isRecording,
  recordingSeconds,
  meetingName,
  activeFeature,
  setActiveFeature,
  roomId,
  copyMeetingLink,
  linkCopied,
  peerCount,
  connected,
  inclusiveMode,
  onToggleInclusive,
}) {
  // Get user initials from URL params (cross-origin) or localStorage
  const userInitials = useMemo(() => {
    try {
      // First check URL params (passed from auth app)
      const params = new URLSearchParams(window.location.search);
      const uinitials = params.get("uinitials");
      const uname = params.get("uname");
      const uemail = params.get("uemail");

      if (uinitials || uname) {
        // Persist to localStorage for this origin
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

      // Fallback: localStorage
      const stored = JSON.parse(
        localStorage.getItem("connectvee_user") || "{}",
      );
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

  const features = [
    { icon: Accessibility, label: "Inclusive Mode" },
    { icon: LayoutDashboard, label: "Collaboration" },
    { icon: RotateCcw, label: "Rewind" },
    { icon: Sparkles, label: "AI Assistant" },
    { icon: Captions, label: "Live Captions" },
  ];

  return (
    <header className="flex items-center justify-between h-[64px] px-6 bg-[#0A0A0A] border-b border-white/[0.04] shrink-0 z-20 relative">
      {/* Left — Logo + Timer */}
      <div className="flex items-center gap-6">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20">
            <LayoutGrid size={16} className="text-indigo-400" />
          </div>
          <span className="text-[15px] font-bold tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-white to-white/70">
            ConnectVee
          </span>
        </div>

        <div className="flex items-center gap-2.5 bg-white/[0.02] border border-white/[0.05] rounded-full px-4 py-[6px] shadow-inner">
          {isRecording ? (
            <>
              <span className="relative flex h-[8px] w-[8px]">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-60"></span>
                <span className="relative inline-flex rounded-full h-[8px] w-[8px] bg-red-500"></span>
              </span>
              <span className="text-[12px] font-bold tracking-[0.08em] text-red-400 font-mono tabular-nums">
                {fmt(recordingSeconds || 0)}
              </span>
              <span className="text-white/10 text-[11px] px-1">|</span>
            </>
          ) : (
            <span className="relative flex h-[8px] w-[8px]">
              <span className="relative inline-flex rounded-full h-[8px] w-[8px] bg-emerald-500"></span>
            </span>
          )}
          <span className="text-[12px] text-white/50 font-medium truncate max-w-[200px]">
            {meetingName || "Meeting"}
          </span>
        </div>
      </div>

      {/* Center — Feature Buttons */}
      <nav className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 bg-white/[0.02] border border-white/[0.04] p-1 rounded-xl">
        {features.map((f) => {
          const Icon = f.icon;
          const isActive = f.label === "Inclusive Mode" ? inclusiveMode : activeFeature === f.label;
          return (
            <button
              key={f.label}
              onClick={() => {
                if (f.label === "Inclusive Mode") {
                  if (onToggleInclusive) onToggleInclusive();
                } else {
                  setActiveFeature(isActive ? null : f.label);
                }
              }}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-[12px] font-semibold transition-all duration-300 cursor-pointer
                ${
                  isActive
                    ? "bg-indigo-500 text-white shadow-[0_4px_12px_rgba(99,102,241,0.3)]"
                    : "text-white/40 hover:text-white/90 hover:bg-white/[0.06]"
                }`}
            >
              <Icon size={15} strokeWidth={isActive ? 2 : 1.8} />
              <span className="hidden xl:inline tracking-wide">{f.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right — Space + User Avatar */}
      <div className="flex items-center gap-4">
        {/* --- Meeting Info & Invites --- */}
        {roomId && (
          <div className="flex items-center gap-1.5 bg-white/[0.02] border border-white/[0.05] rounded-full px-2.5 py-[6px] shadow-inner hidden md:flex">
            <button
              onClick={copyMeetingLink}
              className="group flex items-center gap-2 px-2.5 py-0.5 rounded-full hover:bg-emerald-500/10 transition-colors"
              title="Copy meeting code"
            >
              {linkCopied ? (
                <Check size={14} className="text-emerald-400" />
              ) : (
                <Copy
                  size={14}
                  className="text-white/40 group-hover:text-emerald-400 transition-colors"
                />
              )}
              <span className="text-[12px] font-mono font-medium text-emerald-100/60 group-hover:text-emerald-300">
                {roomId}
              </span>
            </button>
            <span className="w-px h-3 bg-white/[0.1] mx-1"></span>
            <div className="flex items-center gap-1.5 px-2">
              <Users size={14} className="text-indigo-400/60" />
              <span className="text-[12px] text-white/60 font-semibold tabular-nums">
                {peerCount + 1}
              </span>
            </div>
            {connected && (
              <>
                <span className="w-px h-3 bg-white/[0.1] mx-1"></span>
                <span
                  className="w-[6px] h-[6px] rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)] animate-pulse mx-2"
                  title="Connected"
                />
              </>
            )}
          </div>
        )}

        <div className="w-[36px] h-[36px] rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-[12px] font-bold tracking-wide cursor-pointer ring-2 ring-transparent hover:ring-indigo-500/50 transition-all shadow-lg shadow-purple-500/20">
          {userInitials}
        </div>
      </div>
    </header>
  );
}
