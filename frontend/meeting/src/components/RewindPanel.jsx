import { useEffect, useRef, useState } from "react";
import {
  RotateCcw,
  RotateCw,
  X,
  Clock,
  Play,
  Pause,
  Maximize2,
  Minimize2,
  Radio,
} from "lucide-react";
import {
  attachRewindBuffer,
  bufferedSeekTime,
  verifyRewindPlayback,
  verifyRewindSeek,
} from "../features/rewindBuffer";

export default function RewindPanel({
  localStream,
  recorder,
  chunksRef,
  visible,
  onReplayPlayback,
  onClose,
  onCollapse,
  isExpanded,
  onToggleExpand,
}) {
  const liveRef = useRef(null);
  const replayRef = useRef(null);
  const pendingSeek = useRef(null);
  const [seeking, setSeeking] = useState(false);
  const [seekRejected, setSeekRejected] = useState(false);
  const [rewindEnabled, setRewindEnabled] = useState(false);
  const [isLive, setIsLive] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [timeline, setTimeline] = useState({ start: 0, end: 0 });
  const [position, setPosition] = useState(0);
  const [toast, setToast] = useState(null);

  const bufferStart = timeline.start * 1000;
  const streamDuration = Math.floor(timeline.end * 1000);
  const bufferLength = Math.max(0, streamDuration - bufferStart);
  const currentRelativeTime = isLive ? streamDuration : Math.max(bufferStart, position * 1000);
  const isRewinding = !isLive;
  const isStreaming = Boolean(localStream);

  useEffect(() => {
    const video = replayRef.current;
    return attachRewindBuffer(video, localStream, recorder, chunksRef, setTimeline, setToast);
  }, [localStream, recorder, chunksRef]);

  useEffect(() => {
    const video = liveRef.current;
    if (!video) return;
    video.srcObject = localStream;
    return () => {
      video.srcObject = null;
    };
  }, [localStream, isLive]);

  function jumpToLive() {
    pendingSeek.current?.controller.abort();
    pendingSeek.current = null;
    setSeeking(false);
    setSeekRejected(false);
    replayRef.current?.pause();
    setIsPlaying(false);
    setIsLive(true);
  }

  useEffect(() => {
    if (visible) return;
    const rafId = requestAnimationFrame(() => {
      pendingSeek.current?.controller.abort();
      pendingSeek.current = null;
      setSeeking(false);
      setSeekRejected(false);
      replayRef.current?.pause();
      setIsPlaying(false);
      setIsLive(true);
    });
    return () => cancelAnimationFrame(rafId);
  }, [visible]);

  useEffect(
    () => () => {
      const request = pendingSeek.current;
      pendingSeek.current = null;
      request?.controller.abort();
    },
    [],
  );

  useEffect(() => {
    if (replayRef.current) replayRef.current.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    if (isLive || !visible) return;
    const liveOutputs = Array.from(document.querySelectorAll("video[data-participant]"));
    const previousMute = liveOutputs.map((video) => video.muted);
    liveOutputs.forEach((video) => {
      video.muted = true;
    });
    return () => liveOutputs.forEach((video, index) => {
      video.muted = previousMute[index];
    });
  }, [isLive, visible]);

  // Prevent local microphone from capturing personal replay audio
  useEffect(() => {
    if (isLive || !isPlaying || !visible) return;
    onReplayPlayback(true);
    return () => onReplayPlayback(false);
  }, [isLive, isPlaying, visible, onReplayPlayback]);

  async function playReplay() {
    try {
      await replayRef.current.play();
    } catch (error) {
      if (error.name !== "AbortError") setToast("Playback could not start.");
    }
  }

  async function handleSeek(time) {
    if (streamDuration <= bufferStart) return;
    const target = bufferedSeekTime(replayRef.current.buffered, time / 1000);
    if (target === null) return;
    const resume = pendingSeek.current?.resume ?? (isLive || !replayRef.current.paused);
    pendingSeek.current?.controller.abort();
    const request = { controller: new AbortController(), resume };
    pendingSeek.current = request;
    setSeeking(true);
    setSeekRejected(false);
    setIsLive(false);
    setToast(null);
    try {
      const actual = await verifyRewindSeek(replayRef.current, target, {
        signal: request.controller.signal,
      });
      if (pendingSeek.current !== request) return;
      if (resume) {
        await verifyRewindPlayback(replayRef.current, actual, {
          signal: request.controller.signal,
        });
      }
      if (pendingSeek.current !== request) return;
      setPosition(replayRef.current.currentTime);
      if (Math.abs(actual - time / 1000) > 0.15) {
        setToast("Jumped to nearest buffered moment.");
      }
    } catch (error) {
      if (pendingSeek.current !== request) return;
      replayRef.current?.pause();
      setSeekRejected(true);
      setToast(error.message + " Try another position or return to live.");
    } finally {
      if (pendingSeek.current === request) {
        pendingSeek.current = null;
        setSeeking(false);
      }
    }
  }

  function togglePlay() {
    if (seeking || seekRejected) return;
    if (replayRef.current.paused) void playReplay();
    else replayRef.current.pause();
  }

  function toggleRewindEnabled() {
    if (rewindEnabled) jumpToLive();
    setRewindEnabled(!rewindEnabled);
  }

  const fmtTime = (ms) => {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  };

  const progressPercent =
    streamDuration > bufferStart
      ? Math.min(100, Math.max(0, ((currentRelativeTime - bufferStart) / (streamDuration - bufferStart)) * 100))
      : 0;

  return (
    <div
      className="flex flex-col h-full w-full overflow-hidden"
      style={{ background: "var(--cv-bg-elevated)", color: "var(--cv-text)" }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-4 sm:px-5 py-3 border-b shrink-0"
        style={{ background: "var(--cv-surface)", borderColor: "var(--cv-border)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
            style={{ background: "var(--cv-accent-soft)", color: "var(--cv-accent)" }}
          >
            <RotateCcw size={14} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="cv-display text-[13.5px] font-semibold">Live Rewind</span>
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold tracking-wider uppercase"
                style={{
                  background: isLive ? "rgba(239, 68, 68, 0.14)" : "var(--cv-accent-soft)",
                  color: isLive ? "var(--cv-danger)" : "var(--cv-accent)",
                }}
              >
                <span className={`w-1.5 h-1.5 rounded-full bg-current ${isRewinding ? "animate-pulse" : ""}`} />
                {isLive ? "LIVE" : "REWINDING"}
              </span>
            </div>
            <p className="text-[11px] truncate" style={{ color: "var(--cv-text-muted)" }}>
              Private personal DVR · {fmtTime(bufferLength)} buffered · No recording consent needed
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isLive && (
            <button
              type="button"
              onClick={jumpToLive}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-white text-[11px] font-bold cursor-pointer hover:opacity-90"
              style={{ background: "var(--cv-danger)" }}
            >
              <Radio size={12} />
              BACK TO LIVE
            </button>
          )}
          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              className="cv-icon-btn w-7 h-7"
              title={isExpanded ? "Dock side panel" : "Full-view player"}
              aria-label={isExpanded ? "Dock side panel" : "Full-view player"}
            >
              {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          )}
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              className="cv-icon-btn h-7 px-2.5 text-[11px] font-medium"
              title="Minimize Rewind"
            >
              Minimize
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rewind"
            title="Close rewind"
            className="cv-close-btn"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Primary Full-View Video Stage */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-3 sm:p-5 overflow-hidden">
        <div
          className={`relative w-full h-full max-h-full rounded-2xl overflow-hidden border bg-black shadow-2xl flex items-center justify-center ${
            isExpanded ? "max-w-5xl" : "max-w-full"
          }`}
          style={{ aspectRatio: "16/9", borderColor: "var(--cv-border-strong)" }}
        >
          <video
            ref={replayRef}
            aria-label="Rewind playback"
            style={{ display: isLive ? "none" : undefined }}
            playsInline
            onTimeUpdate={(event) => {
              if (!pendingSeek.current && !event.currentTarget.seeking) {
                setPosition(event.currentTarget.currentTime);
              }
            }}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={jumpToLive}
            className="w-full h-full object-contain bg-black"
          />

          {isLive && (
            <video
              ref={liveRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full object-contain bg-black"
            />
          )}

          <div
            className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-widest text-white shadow"
            style={{ background: isLive ? "var(--cv-danger)" : "var(--cv-accent)", color: isLive ? "#fff" : "var(--cv-accent-contrast)" }}
          >
            {isLive ? "LIVE FEED" : "REPLAY · DVR"}
          </div>

          {toast && (
            <div
              role="status"
              className="absolute top-3 right-3 text-[11px] px-3 py-1.5 rounded-full shadow-lg border backdrop-blur-md"
              style={{
                background: "var(--cv-surface)",
                borderColor: "var(--cv-border-strong)",
                color: "var(--cv-amber)",
              }}
            >
              {toast}
            </div>
          )}

          {!isStreaming && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/50">
              <Clock size={30} />
              <span className="text-xs">Waiting for local meeting stream...</span>
            </div>
          )}
        </div>
      </div>

      {/* Persistent Player Transport & Controls Dock */}
      <div
        className="shrink-0 border-t px-4 sm:px-6 py-3 space-y-2.5"
        style={{ background: "var(--cv-surface)", borderColor: "var(--cv-border)" }}
      >
        {isStreaming && rewindEnabled ? (
          <>
            {/* Scrub Timeline */}
            <div className="flex items-center gap-3">
              <span className="cv-mono text-[11px] tabular-nums w-10" style={{ color: "var(--cv-text)" }}>
                {fmtTime(currentRelativeTime)}
              </span>
              <div className="relative flex-1 h-5 flex items-center cursor-pointer group/slider">
                <input
                  type="range"
                  aria-label="Rewind position"
                  min={bufferStart}
                  max={streamDuration > 0 ? streamDuration : 100}
                  value={currentRelativeTime}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                />
                <div
                  className="w-full h-1.5 rounded-full"
                  style={{ background: "var(--cv-border-strong)" }}
                />
                <div
                  className="h-1.5 rounded-full absolute left-0 pointer-events-none"
                  style={{
                    width: `${progressPercent}%`,
                    background: isLive ? "var(--cv-danger)" : "var(--cv-accent)",
                  }}
                />
                <div
                  className="w-3.5 h-3.5 rounded-full absolute -ml-1.5 pointer-events-none shadow"
                  style={{
                    left: `${progressPercent}%`,
                    background: isLive ? "var(--cv-danger)" : "var(--cv-accent)",
                  }}
                />
              </div>
              <span className="cv-mono text-[11px] tabular-nums w-10 text-right" style={{ color: "var(--cv-text-muted)" }}>
                {fmtTime(streamDuration)}
              </span>
            </div>

            {/* Playback Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? "Pause rewind" : "Resume rewind"}
                  disabled={isLive || seeking || seekRejected}
                  className="w-8 h-8 rounded-full flex items-center justify-center border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{
                    background: "var(--cv-surface-muted)",
                    borderColor: "var(--cv-border-strong)",
                    color: "var(--cv-text)",
                  }}
                >
                  {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                </button>
                <button
                  type="button"
                  onClick={() => handleSeek(Math.max(bufferStart, currentRelativeTime - 10000))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-[11px] font-medium cursor-pointer"
                  style={{
                    background: "var(--cv-surface-muted)",
                    borderColor: "var(--cv-border)",
                    color: "var(--cv-text)",
                  }}
                  aria-label="Rewind 10 seconds"
                >
                  <RotateCcw size={13} /> -10s
                </button>
                {!isLive && (
                  <button
                    type="button"
                    onClick={() => handleSeek(Math.min(streamDuration, currentRelativeTime + 10000))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-[11px] font-medium cursor-pointer"
                    style={{
                      background: "var(--cv-surface-muted)",
                      borderColor: "var(--cv-border)",
                      color: "var(--cv-text)",
                    }}
                    aria-label="Forward 10 seconds"
                  >
                    +10s <RotateCw size={13} />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {!isLive && (
                  <select
                    aria-label="Playback speed"
                    value={speed}
                    onChange={(event) => setSpeed(Number(event.target.value))}
                    className="cv-input rounded-full text-xs px-2.5 py-1 cursor-pointer"
                  >
                    {[0.5, 1, 1.5, 2].map((rate) => (
                      <option key={rate} value={rate}>
                        {rate}×
                      </option>
                    ))}
                  </select>
                )}
                {!isLive && (
                  <button
                    type="button"
                    onClick={jumpToLive}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-white text-[11px] font-bold cursor-pointer hover:opacity-90"
                    style={{ background: "var(--cv-danger)" }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    BACK TO LIVE
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleRewindEnabled}
                  aria-label="Enable live rewind"
                  aria-pressed={rewindEnabled}
                  className="px-3 py-1 rounded-full text-[11px] font-semibold border cursor-pointer"
                  style={{
                    background: "var(--cv-accent-soft)",
                    borderColor: "var(--cv-border-strong)",
                    color: "var(--cv-accent)",
                  }}
                >
                  Buffer On
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold">Live Rewind Buffer</p>
              <p className="text-[11px]" style={{ color: "var(--cv-text-muted)" }}>
                Enable your private DVR timeline to pause, rewind, and catch up without interrupting peers.
              </p>
            </div>
            <button
              type="button"
              onClick={toggleRewindEnabled}
              aria-label="Enable live rewind"
              aria-pressed={rewindEnabled}
              className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer shrink-0"
              style={{
                background: "var(--cv-accent)",
                color: "var(--cv-accent-contrast)",
              }}
            >
              Enable Live Rewind
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
