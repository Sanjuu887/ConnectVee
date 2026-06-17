import { useState, useRef, useEffect } from "react";
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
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
  onToggleMute,
  onToggleVideo,
  showSidebar,
  onToggleSidebar,
  showChat,
  onToggleChat,
  onReaction,
  onLeave,
  onOpenSettings,
  unreadChat,
}) {
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const pickerRef = useRef(null);

  // Close picker on outside click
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

  const centerBtns = [
    {
      id: "participants",
      icon: Users,
      label: "Participants",
      active: showSidebar,
      onClick: onToggleSidebar,
    },
    {
      id: "chat",
      icon: MessageSquare,
      label: "Chat",
      active: showChat,
      onClick: onToggleChat,
      badge: unreadChat > 0 ? unreadChat : null,
    },
    {
      id: "reactions",
      icon: Smile,
      label: "Reactions",
      onClick: () => setShowEmojiPicker((v) => !v),
      active: showEmojiPicker,
    },
  ];

  return (
    <div className="w-full bg-[#0A0A0A] pb-4 pt-2 shrink-0 flex justify-center mt-[-10px] z-50">
      <footer className="flex items-center justify-between h-[72px] px-6 bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] rounded-3xl shrink-0 w-[95%] max-w-[900px] shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
        {/* Left — Mute + Video */}
        <div className="flex items-center gap-2">
          <ControlButton
            icon={isMuted ? MicOff : Mic}
            label={isMuted ? "Unmute" : "Mute"}
            active={isMuted}
            danger={isMuted}
            onClick={onToggleMute}
          />
          <ControlButton
            icon={isVideoOff ? VideoOff : Video}
            label={isVideoOff ? "Start Video" : "Stop Video"}
            active={isVideoOff}
            danger={isVideoOff}
            onClick={onToggleVideo}
          />
        </div>

        {/* Center */}
        <div className="flex items-center gap-2 relative">
          {centerBtns.map((b) => (
            <div key={b.id} className="relative group">
              <ControlButton
                icon={b.icon}
                label={b.label}
                active={b.active}
                onClick={b.onClick}
                center
              />
              {b.badge && (
                <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center shadow-[0_0_12px_rgba(239,68,68,0.5)]">
                  {b.badge > 9 ? "9+" : b.badge}
                </span>
              )}
            </div>
          ))}

          {/* Emoji Picker Popup */}
          {showEmojiPicker && (
            <div
              ref={pickerRef}
              className="absolute bottom-[calc(100%+16px)] left-1/2 -translate-x-1/2 bg-[#1A1A1A]/95 backdrop-blur-xl border border-white/[0.08] rounded-2xl p-4 shadow-[0_16px_40px_rgba(0,0,0,0.5)] z-50 animate-in fade-in slide-in-from-bottom-3 duration-300"
            >
              <div className="flex gap-2">
                {REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    onClick={() => {
                      onReaction(emoji);
                      setShowEmojiPicker(false);
                    }}
                    className="w-11 h-11 text-[24px] rounded-xl hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer flex items-center justify-center hover:-translate-y-1"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right — Leave & Settings */}
        <div className="flex items-center gap-4">
          <button
            onClick={onOpenSettings}
            className="flex items-center justify-center p-3 rounded-xl bg-white/[0.03] border border-white/[0.05] hover:bg-white/[0.08] text-white/50 hover:text-white transition-all cursor-pointer"
            title="Settings"
          >
            <Settings size={20} strokeWidth={1.5} />
          </button>
          <button
            onClick={onLeave}
            className="flex items-center gap-2 px-6 py-3 text-[12px] font-bold tracking-[0.15em] rounded-xl bg-gradient-to-r from-red-600 to-red-500 text-white hover:opacity-90 active:scale-95 transition-all cursor-pointer shadow-[0_0_20px_rgba(220,38,38,0.3)]"
          >
            LEAVE
          </button>
        </div>
      </footer>
    </div>
  );
}

function ControlButton({ icon: Icon, label, active, danger, center, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-1.5 w-[68px] h-[52px] rounded-xl transition-all duration-300 cursor-pointer
        ${
          danger
            ? "bg-red-500/10 text-red-500 hover:bg-red-500/20"
            : active
              ? center
                ? "bg-indigo-500/15 text-indigo-400 border border-indigo-500/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
                : "bg-white/[0.1] text-white"
              : "text-white/40 hover:text-white/80 hover:bg-white/[0.05]"
        }`}
    >
      <Icon size={19} strokeWidth={1.6} />
      <span className="text-[9px] font-medium tracking-[0.06em] leading-none">
        {label}
      </span>
    </button>
  );
}
