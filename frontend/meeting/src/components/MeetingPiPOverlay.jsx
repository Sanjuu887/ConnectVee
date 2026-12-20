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
  const showVideo = isLocal ? isCameraOn : Boolean(stream && participant.isCameraOn !== false);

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
    <div className="relative rounded-xl overflow-hidden bg-[var(--cv-stage-bg,#121821)] border border-white/10 w-full aspect-video shadow-inner">
      {showVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-[var(--cv-stage-bg,#141a24)]">
          <div className="w-10 h-10 rounded-full bg-white/10 border border-white/15 flex items-center justify-center">
            <span className="text-xs font-semibold text-white/80 tracking-wider select-none">
              {initials}
            </span>
          </div>
        </div>
      )}

      {/* Subtle bottom scrim for readable label contrast */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/65 via-black/25 to-transparent"
        aria-hidden="true"
      />

      {/* name tag */}
      <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1.5 rounded-full bg-black/50 backdrop-blur-sm border border-white/10 px-2 py-0.5 max-w-[calc(100%-0.75rem)]">
        <span
          className={`w-[6px] h-[6px] rounded-full shrink-0 ${
            isHost ? "bg-emerald-400" : "bg-amber-400"
          }`}
        />
        <span className="text-[9px] font-semibold tracking-[0.08em] text-white/90 uppercase select-none truncate max-w-[110px]">
          {label}
        </span>
      </div>

      {/* status icons */}
      <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
        {isMuted && (
          <div className="w-5 h-5 rounded-full bg-black/55 backdrop-blur-sm border border-red-400/40 flex items-center justify-center">
            <MicOff size={10} className="text-red-400" />
          </div>
        )}
        {!showVideo && (
          <div className="w-5 h-5 rounded-full bg-black/55 backdrop-blur-sm border border-red-400/40 flex items-center justify-center">
            <VideoOff size={10} className="text-red-400" />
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
        className="rounded-2xl overflow-hidden border border-[var(--cv-border-strong)] text-[var(--cv-text)]"
        style={{
          width: minimized ? 224 : 264,
          background: "var(--cv-surface)",
          boxShadow: "var(--cv-shadow)",
          backdropFilter: "blur(18px)",
          WebkitBackdropFilter: "blur(18px)",
        }}
      >
        {/* ── drag handle / header ── */}
        <div
          className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-[var(--cv-border)] cursor-grab active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-red-500/12 border border-red-500/25 px-2 py-0.5 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
              <span className="cv-mono text-[9.5px] font-bold text-red-500 tracking-wider uppercase">
                Live
              </span>
            </div>
            {duration !== undefined && (
              <span className="cv-mono text-[10.5px] text-[var(--cv-text-muted)] tabular-nums truncate">
                {fmt(duration)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex items-center gap-1 rounded-full bg-[var(--cv-surface-muted)] border border-[var(--cv-border)] px-1.5 py-0.5 text-[var(--cv-text-muted)]">
              <Users size={10} />
              <span className="text-[10px] font-medium tabular-nums">{count}</span>
            </div>
            <GripHorizontal size={13} className="text-[var(--cv-text-subtle)]" />
            <button
              onClick={() => setMinimized((v) => !v)}
              className="w-5 h-5 rounded-md flex items-center justify-center text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)] transition-colors text-[10px] font-bold cursor-pointer"
              title={minimized ? "Expand" : "Minimise"}
              aria-label={minimized ? "Expand video overlay" : "Minimize video overlay"}
            >
              {minimized ? "▲" : "▼"}
            </button>
          </div>
        </div>

        {/* ── single pinned video ── */}
        {!minimized && pinned && (
          <div className="p-2.5 pb-2">
            <MiniTile
              key={pinned.id}
              participant={pinned}
              localStream={pinned.isLocal ? localStream : null}
              isCameraOn={pinned.isLocal ? isCameraOn : pinned.isCameraOn !== false}
              isMuted={pinned.isLocal ? isMuted : pinned.isMuted}
            />
            {/* navigation arrows + participant name */}
            {count > 1 && (
              <div className="flex items-center justify-between gap-2 mt-2 px-0.5">
                <button
                  onClick={prevParticipant}
                  className="w-6 h-6 rounded-full border border-[var(--cv-border)] bg-[var(--cv-surface-muted)] flex items-center justify-center text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)] transition-colors text-[10px] font-bold cursor-pointer shrink-0"
                  title="Previous"
                  aria-label="Previous participant"
                >
                  ◀
                </button>
                <span className="text-[10px] font-medium text-[var(--cv-text-muted)] tracking-wide truncate max-w-[148px] tabular-nums">
                  {pinned.label} · {safeIdx + 1}/{count}
                </span>
                <button
                  onClick={nextParticipant}
                  className="w-6 h-6 rounded-full border border-[var(--cv-border)] bg-[var(--cv-surface-muted)] flex items-center justify-center text-[var(--cv-text-muted)] hover:text-[var(--cv-text)] hover:bg-[var(--cv-surface-hover)] transition-colors text-[10px] font-bold cursor-pointer shrink-0"
                  title="Next"
                  aria-label="Next participant"
                >
                  ▶
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── controls ── */}
        <div className="flex items-center justify-center gap-2.5 px-3 py-2.5 border-t border-[var(--cv-border)] bg-[var(--cv-surface-muted)]/40">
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
