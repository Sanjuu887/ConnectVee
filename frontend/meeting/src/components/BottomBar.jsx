import { useState, useRef, useEffect } from "react";
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  Captions,
  Users,
  MessageSquare,
  Smile,
  LogOut,
  Settings,
} from "lucide-react";

const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "🎉", "👏", "🔥", "💯"];

export default function BottomBar({
  isMuted,
  isVideoOff,
  isScreenSharing = false,
  onToggleMute,
  onToggleVideo,
  onToggleScreenShare,
  showCaptions = false,
  onToggleCaptions,
  showSidebar,
  onToggleSidebar,
  showChat,
  onToggleChat,
  onReaction,
  onLeave,
  onOpenSettings,
  unreadChat = 0,
  pendingJoinCount = 0,
}) {
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const pickerRef = useRef(null);

  useEffect(() => {
    if (!showEmojiPicker) return;
    const handler = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setShowEmojiPicker(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showEmojiPicker]);

  return (
    <div className="w-full pb-3.5 pt-2 shrink-0 flex justify-center z-40 px-3 sm:px-5">
      <footer
        aria-label="Meeting controls"
        className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2 border rounded-full backdrop-blur-xl max-w-full"
        style={{
          background: "var(--cv-glass)",
          borderColor: "var(--cv-border-strong)",
          boxShadow: "var(--cv-shadow)",
        }}
      >
        {/* GROUP 1 — ESSENTIAL CONTROLS */}
        <div className="flex items-center gap-1 sm:gap-1.5">
          <ToolbarButton
            icon={isMuted ? MicOff : Mic}
            label={isMuted ? "Unmute" : "Mute"}
            active={isMuted}
            danger={isMuted}
            onClick={onToggleMute}
          />
          <ToolbarButton
            icon={isVideoOff ? VideoOff : Video}
            label={isVideoOff ? "Camera On" : "Stop Video"}
            active={isVideoOff}
            danger={isVideoOff}
            onClick={onToggleVideo}
          />
          {onToggleScreenShare && (
            <ToolbarButton
              icon={MonitorUp}
              label={isScreenSharing ? "Stop Share" : "Share"}
              active={isScreenSharing}
              onClick={onToggleScreenShare}
            />
          )}
        </div>

        <span
          aria-hidden="true"
          className="hidden sm:block h-5 w-px shrink-0"
          style={{ background: "var(--cv-border-strong)" }}
        />

        {/* GROUP 2 — MEETING TOOLS */}
        <div className="flex items-center gap-1 sm:gap-1.5 relative">
          <ToolbarButton
            icon={Captions}
            label="Live Captions"
            active={showCaptions}
            onClick={onToggleCaptions}
            hideLabelMobile
          />
          <div className="relative">
            <ToolbarButton
              icon={Users}
              label="People"
              active={showSidebar}
              onClick={onToggleSidebar}
              hideLabelMobile
            />
            {pendingJoinCount > 0 && (
              <span
                className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 text-[10px] font-bold rounded-full flex items-center justify-center shadow"
                style={{ background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }}
              >
                {pendingJoinCount}
              </span>
            )}
          </div>
          <div className="relative">
            <ToolbarButton
              icon={MessageSquare}
              label="Chat"
              active={showChat}
              onClick={onToggleChat}
              hideLabelMobile
            />
            {unreadChat > 0 && (
              <span
                className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 text-white text-[10px] font-bold rounded-full flex items-center justify-center shadow"
                style={{ background: "var(--cv-danger)" }}
              >
                {unreadChat > 9 ? "9+" : unreadChat}
              </span>
            )}
          </div>
          <div className="relative" ref={pickerRef}>
            <ToolbarButton
              icon={Smile}
              label="React"
              active={showEmojiPicker}
              onClick={() => setShowEmojiPicker((v) => !v)}
              hideLabelMobile
            />
            {showEmojiPicker && (
              <div
                className="absolute bottom-[calc(100%+12px)] left-1/2 -translate-x-1/2 border rounded-2xl p-2 shadow-2xl z-50"
                style={{
                  background: "var(--cv-surface)",
                  borderColor: "var(--cv-border-strong)",
                }}
              >
                <div className="flex gap-1.5">
                  {REACTION_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        onReaction(emoji);
                        setShowEmojiPicker(false);
                      }}
                      className="w-9 h-9 text-lg rounded-xl transition-transform hover:scale-110 active:scale-95 cursor-pointer flex items-center justify-center"
                      style={{ background: "var(--cv-surface-muted)" }}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center justify-center w-9 h-9 rounded-full border transition-all duration-150 cursor-pointer hover:bg-[var(--cv-surface-hover)] hover:border-[var(--cv-accent)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50"
            style={{
              background: "var(--cv-surface)",
              borderColor: "var(--cv-border-strong)",
              color: "var(--cv-text)",
            }}
            title="Meeting Settings"
            aria-label="Settings"
          >
            <Settings size={15} />
          </button>
        </div>

        <span
          aria-hidden="true"
          className="hidden sm:block h-5 w-px shrink-0"
          style={{ background: "var(--cv-border-strong)" }}
        />

        {/* LEAVE */}
        <button
          type="button"
          onClick={onLeave}
          className="flex items-center gap-1.5 h-9 px-4 text-xs font-semibold rounded-full text-white hover:brightness-110 active:scale-95 transition-all duration-150 cursor-pointer shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/60"
          style={{ background: "var(--cv-danger)" }}
        >
          <LogOut size={14} />
          <span>Leave</span>
        </button>
      </footer>
    </div>
  );
}

function ToolbarButton({
  icon,
  label,
  active,
  danger,
  hideLabelMobile = false,
  onClick,
}) {
  const ButtonIcon = icon;
  const style = danger
    ? {
        background: "rgba(239, 68, 68, 0.16)",
        color: "var(--cv-danger)",
        borderColor: "rgba(239, 68, 68, 0.35)",
      }
    : active
      ? {
          background: "var(--cv-accent)",
          color: "var(--cv-accent-contrast)",
          borderColor: "transparent",
          boxShadow: "0 2px 10px var(--cv-accent-soft)",
        }
      : {
          background: "var(--cv-surface)",
          color: "var(--cv-text)",
          borderColor: "var(--cv-border-strong)",
        };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={Boolean(active)}
      aria-label={label}
      title={label}
      className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-full border text-[11.5px] font-medium transition-all duration-150 cursor-pointer hover:bg-[var(--cv-surface-hover)] hover:border-[var(--cv-accent)] hover:brightness-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50"
      style={style}
    >
      <ButtonIcon size={15} strokeWidth={1.9} className="shrink-0" />
      <span className={hideLabelMobile ? "hidden lg:inline whitespace-nowrap" : "hidden sm:inline whitespace-nowrap"}>
        {label}
      </span>
    </button>
  );
}
