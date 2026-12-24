import { memo, useState, useRef, useEffect } from "react";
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

const BottomBar = memo(function BottomBar({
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
    const onPointerDown = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setShowEmojiPicker(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setShowEmojiPicker(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showEmojiPicker]);

  return (
    <footer
      aria-label="Meeting controls"
      className="w-full h-[68px] shrink-0 px-3 sm:px-5 border-t flex items-center justify-between gap-2 z-40"
      style={{
        background: "var(--cv-bg-elevated)",
        borderColor: "var(--cv-border)",
      }}
    >
      {/* Left spacer on desktop for balanced center alignment */}
      <div className="hidden lg:flex items-center gap-2 min-w-[140px]">
        <span
          className="inline-flex items-center gap-1.5 text-[11px] font-medium"
          style={{ color: isMuted ? "var(--cv-danger)" : "var(--cv-text-muted)" }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ background: isMuted ? "var(--cv-danger)" : "var(--cv-emerald)" }}
          />
          {isMuted ? "Mic muted" : "Mic live"}
        </span>
      </div>

      {/* Center: Primary & Meeting Controls */}
      <div className="flex flex-1 lg:flex-initial items-center justify-center gap-1.5 sm:gap-2 overflow-visible min-w-0">
        <ControlButton
          icon={isMuted ? MicOff : Mic}
          label={isMuted ? "Unmute" : "Mute"}
          active={isMuted}
          danger={isMuted}
          onClick={onToggleMute}
        />
        <ControlButton
          icon={isVideoOff ? VideoOff : Video}
          label={isVideoOff ? "Start video" : "Stop video"}
          active={isVideoOff}
          danger={isVideoOff}
          onClick={onToggleVideo}
        />
        {onToggleScreenShare && (
          <ControlButton
            icon={MonitorUp}
            label={isScreenSharing ? "Stop share" : "Share screen"}
            active={isScreenSharing}
            onClick={onToggleScreenShare}
            hideLabelMobile
          />
        )}

        <span aria-hidden="true" className="hidden sm:block h-5 w-px mx-0.5 bg-[var(--cv-border-strong)] shrink-0" />

        <ControlButton
          icon={Captions}
          label="Captions"
          active={showCaptions}
          onClick={onToggleCaptions}
          hideLabelMobile
        />
        <div className="relative">
          <ControlButton
            icon={Users}
            label="People"
            active={showSidebar}
            onClick={onToggleSidebar}
            hideLabelMobile
          />
          {pendingJoinCount > 0 && (
            <span
              className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 text-[10px] font-bold rounded-full flex items-center justify-center"
              style={{ background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }}
            >
              {pendingJoinCount}
            </span>
          )}
        </div>
        <div className="relative">
          <ControlButton
            icon={MessageSquare}
            label="Chat"
            active={showChat}
            onClick={onToggleChat}
            hideLabelMobile
          />
          {unreadChat > 0 && (
            <span
              className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 text-white text-[10px] font-bold rounded-full flex items-center justify-center"
              style={{ background: "var(--cv-danger)" }}
            >
              {unreadChat > 9 ? "9+" : unreadChat}
            </span>
          )}
        </div>

        <div className="relative" ref={pickerRef}>
          <ControlButton
            icon={Smile}
            label="React"
            active={showEmojiPicker}
            onClick={() => setShowEmojiPicker((v) => !v)}
            hideLabelMobile
          />
          {showEmojiPicker && (
            <div
              className="cv-modal-enter absolute bottom-[calc(100%+10px)] left-1/2 -translate-x-1/2 border rounded-xl p-1.5 z-50"
              style={{
                background: "var(--cv-surface)",
                borderColor: "var(--cv-border-strong)",
                boxShadow: "var(--cv-shadow)",
              }}
            >
              <div className="flex gap-1">
                {REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      onReaction(emoji);
                      setShowEmojiPicker(false);
                    }}
                    className="w-8 h-8 text-base rounded-lg hover:bg-[var(--cv-surface-hover)] cursor-pointer flex items-center justify-center"
                    aria-label={`React with ${emoji}`}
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
          title="Meeting settings"
          aria-label="Settings"
          className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-lg border cursor-pointer hover:bg-[var(--cv-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50 shrink-0"
          style={{
            background: "var(--cv-surface)",
            borderColor: "var(--cv-border)",
            color: "var(--cv-text-muted)",
          }}
        >
          <Settings size={16} strokeWidth={1.9} />
        </button>
      </div>

      {/* Right: Separated Leave Action */}
      <div className="flex items-center justify-end lg:min-w-[140px] shrink-0">
        <button
          type="button"
          onClick={onLeave}
          aria-label="Leave meeting"
          title="Leave meeting"
          className="inline-flex items-center justify-center gap-1.5 h-10 px-3 sm:px-4 rounded-lg text-xs font-semibold text-white cursor-pointer hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/60"
          style={{ background: "var(--cv-danger)" }}
        >
          <LogOut size={15} strokeWidth={2} />
          <span className="hidden sm:inline">Leave</span>
        </button>
      </div>
    </footer>
  );
});

function ControlButton({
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
        }
      : {
          background: "var(--cv-surface)",
          color: "var(--cv-text)",
          borderColor: "var(--cv-border)",
        };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={Boolean(active)}
      aria-label={label}
      title={label}
      className="inline-flex items-center justify-center gap-1.5 h-10 px-2.5 sm:px-3 rounded-lg border text-xs font-medium cursor-pointer hover:bg-[var(--cv-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cv-accent)]/50 shrink-0"
      style={style}
    >
      <ButtonIcon size={16} strokeWidth={1.9} className="shrink-0" />
      <span className={hideLabelMobile ? "hidden xl:inline whitespace-nowrap" : "hidden md:inline whitespace-nowrap"}>
        {label}
      </span>
    </button>
  );
}

export default BottomBar;
