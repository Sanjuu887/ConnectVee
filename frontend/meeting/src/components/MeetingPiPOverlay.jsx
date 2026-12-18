import { useRef, useEffect, useState, useCallback } from "react";
import {
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  LogOut,
  GripHorizontal,
  Users,
} from "lucide-react";

/* ─── Mini video tile ───────────────────────────────────────────────────── */
function MiniTile({ participant, localStream, isCameraOn, isMuted }) {
  const { label, isLocal, initials, isHost, stream } = participant;
  const videoRef = useRef(null);

  // Which stream to attach: local uses the passed localStream, remote uses peer stream
  const attachStream = isLocal ? localStream : stream;
  const showVideo = isLocal ? isCameraOn : !participant.isVideoOff;

  useEffect(() => {
    if (!showVideo) return;
    const vid = videoRef.current;
    if (!vid || !attachStream) return;
    if (vid.srcObject !== attachStream) {
      vid.srcObject = attachStream;
      vid.play().catch(() => {});
    }
  }, [attachStream, showVideo]);

  return (
    <div className="relative rounded-lg overflow-hidden bg-[#1a1a1a] w-full aspect-video">
      {showVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-[#1c1c1c]">
          <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center">
            <span className="text-[11px] font-semibold text-white/60 tracking-wider select-none">
              {initials}
            </span>
          </div>
        </div>
      )}

      {/* name tag */}
      <div className="absolute bottom-1 left-1.5 flex items-center gap-1">
        <span
          className={`w-[5px] h-[5px] rounded-full shrink-0 ${
            isHost ? "bg-emerald-400" : "bg-amber-400/80"
          }`}
        />
        <span className="text-[8px] font-semibold tracking-[0.12em] text-white/70 uppercase select-none truncate max-w-[70px]">
          {label}
        </span>
      </div>

      {/* status icons */}
      <div className="absolute top-1 right-1 flex gap-1">
        {isMuted && (
          <div className="w-4 h-4 rounded-full bg-red-500/30 flex items-center justify-center">
            <MicOff size={9} className="text-red-400" />
          </div>
        )}
        {!showVideo && (
          <div className="w-4 h-4 rounded-full bg-red-500/30 flex items-center justify-center">
            <VideoOff size={9} className="text-red-400" />
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── PiP Overlay ───────────────────────────────────────────────────────── */
export default function MeetingPiPOverlay({
  participants,
  localStream,
  isCameraOn,
  isMuted,
  onToggleMute,
  onToggleCamera,
  onLeave,
  duration,
}) {
  /* drag state */
  const overlayRef = useRef(null);
  const dragState = useRef(null); // { startX, startY, origLeft, origTop }

  /* default position: bottom-right */
  const [pos, setPos] = useState({
    right: 24,
    bottom: 90,
    left: null,
    top: null,
  });
  const [minimized, setMinimized] = useState(false);

  /* -------- dragging -------- */
  const onPointerMove = useCallback((e) => {
    if (!dragState.current) return;
    const dx = e.clientX - dragState.current.startX;
    const dy = e.clientY - dragState.current.startY;
    const el = overlayRef.current;
    if (!el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const { offsetWidth: w, offsetHeight: h } = el;
    const newLeft = Math.max(
      0,
      Math.min(vw - w, dragState.current.origLeft + dx),
    );
    const newTop = Math.max(
      0,
      Math.min(vh - h, dragState.current.origTop + dy),
    );
    setPos({ left: newLeft, top: newTop, right: null, bottom: null });
  }, []);

  const onPointerUp = useCallback(() => {
    dragState.current = null;
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
    
    const dragOverlay = document.getElementById("pip-drag-overlay");
    if (dragOverlay) dragOverlay.remove();
  }, [onPointerMove]);

  const onPointerDown = useCallback((e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = overlayRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragState.current = {
      startX: e.clientX,
      startY: e.clientY,
      origLeft: rect.left,
      origTop: rect.top,
    };
    
    // Add global event listeners
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);

    // Create an invisible shield overlay so the iframe doesn't swallow mouse events
    let dragOverlay = document.getElementById("pip-drag-overlay");
    if (!dragOverlay) {
      dragOverlay = document.createElement("div");
      dragOverlay.id = "pip-drag-overlay";
      dragOverlay.style.position = "fixed";
      dragOverlay.style.inset = "0";
      dragOverlay.style.zIndex = "99998"; // Right below the PiP (9999)
      dragOverlay.style.cursor = "grabbing";
      document.body.appendChild(dragOverlay);
    }
  }, [onPointerMove, onPointerUp]);

  // Cleanup effect in case of unmount during drag
  useEffect(() => {
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      const dragOverlay = document.getElementById("pip-drag-overlay");
      if (dragOverlay) dragOverlay.remove();
    };
  }, [onPointerMove, onPointerUp]);

  /* format duration */
  const fmt = (s) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
      : `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  };

  const posStyle = {
    position: "fixed",
    zIndex: 9999,
    ...(pos.left !== null
      ? { left: pos.left, top: pos.top }
      : { right: pos.right, bottom: pos.bottom }),
  };

  /* pinned view: show one participant at a time */
  const count = participants.length;
  const [pinnedIdx, setPinnedIdx] = useState(0);

  // Keep pinnedIdx in range when participants change
  const safeIdx = count > 0 ? pinnedIdx % count : 0;
  const pinned = participants[safeIdx];

  const prevParticipant = () => setPinnedIdx((i) => (i - 1 + count) % count);
  const nextParticipant = () => setPinnedIdx((i) => (i + 1) % count);

  return (
    <div ref={overlayRef} style={posStyle} className="select-none">
      {/* Card */}
      <div
        className="rounded-2xl overflow-hidden shadow-2xl border border-[var(--cv-border-strong)] text-[var(--cv-text)]"
        style={{
          width: minimized ? 220 : 260,
          background: "var(--cv-surface)",
          backdropFilter: "blur(18px)",
          WebkitBackdropFilter: "blur(18px)",
        }}
      >
        {/* ── drag handle / header ── */}
        <div
          className="flex items-center justify-between px-3 py-2 cursor-grab active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        >
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span className="text-[10px] font-bold text-[var(--cv-text)] tracking-widest uppercase">
                Live
              </span>
            </div>
            {duration !== undefined && (
              <span className="text-[10px] text-[var(--cv-text-muted)] tabular-nums">
                {fmt(duration)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <div className="flex items-center gap-0.5 text-[var(--cv-text-muted)]">
              <Users size={9} />
              <span className="text-[9px]">{count}</span>
            </div>
            <GripHorizontal size={13} className="text-[var(--cv-text-subtle)] ml-1" />
            <button
              onClick={() => setMinimized((v) => !v)}
              className="ml-1 w-5 h-5 rounded flex items-center justify-center text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)] transition-all text-xs font-bold cursor-pointer"
              title={minimized ? "Expand" : "Minimise"}
            >
              {minimized ? "▲" : "▼"}
            </button>
          </div>
        </div>

        {/* ── single pinned video ── */}
        {!minimized && pinned && (
          <div className="px-2 pb-1">
            <MiniTile
              key={pinned.id}
              participant={pinned}
              localStream={pinned.isLocal ? localStream : null}
              isCameraOn={pinned.isLocal ? isCameraOn : !pinned.isVideoOff}
              isMuted={pinned.isLocal ? isMuted : pinned.isMuted}
            />
            {/* navigation arrows + participant name */}
            {count > 1 && (
              <div className="flex items-center justify-between mt-1">
                <button
                  onClick={prevParticipant}
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)] transition-all text-xs font-bold cursor-pointer"
                  title="Previous"
                >
                  ◀
                </button>
                <span className="text-[9px] text-[var(--cv-text-muted)] tracking-wider uppercase truncate max-w-[140px]">
                  {pinned.label} ({safeIdx + 1}/{count})
                </span>
                <button
                  onClick={nextParticipant}
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)] transition-all text-xs font-bold cursor-pointer"
                  title="Next"
                >
                  ▶
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── controls ── */}
        <div className="flex items-center justify-center gap-2 px-3 py-2.5">
          {/* Mute */}
          <button
            onClick={onToggleMute}
            title={isMuted ? "Unmute" : "Mute"}
            className={`flex items-center justify-center w-8 h-8 rounded-full transition-all cursor-pointer ${
              isMuted
                ? "bg-red-500/20 border border-red-500/40 text-red-500 hover:bg-red-500/30"
                : "bg-[var(--cv-surface-muted)] border border-[var(--cv-border)] text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)]"
            }`}
          >
            {isMuted ? <MicOff size={14} /> : <Mic size={14} />}
          </button>

          {/* Camera */}
          <button
            onClick={onToggleCamera}
            title={isCameraOn ? "Stop camera" : "Start camera"}
            className={`flex items-center justify-center w-8 h-8 rounded-full transition-all cursor-pointer ${
              !isCameraOn
                ? "bg-red-500/20 border border-red-500/40 text-red-500 hover:bg-red-500/30"
                : "bg-[var(--cv-surface-muted)] border border-[var(--cv-border)] text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)]"
            }`}
          >
            {isCameraOn ? <VideoIcon size={14} /> : <VideoOff size={14} />}
          </button>

          {/* Leave */}
          <button
            onClick={onLeave}
            title="Leave meeting"
            className="flex items-center justify-center w-8 h-8 rounded-full bg-red-600 hover:bg-red-500 text-white transition-all cursor-pointer"
          >
            <LogOut size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
