// RewindPanel.jsx
// Integrated Live Rewind (DVR) panel for the meeting interface.
// Captures local video frames into a rolling buffer and lets the participant
// replay the last N seconds of their own stream — without affecting others.
// Server-side DVR buffer (rewind-server) uses dynamic URL from networkConfig.

import { useEffect, useRef, useState, useCallback } from "react";
import {
  RotateCcw,
  Radio,
  X,
  Clock,
  Play,
  Pause,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { REWIND_SERVER_URL } from "../config/networkConfig";

const REWIND_BUFFER_MAX = 300; // ~30 seconds at 10 fps

export default function RewindPanel({
  localStream,
  onClose,
  isExpanded,
  onToggleExpand,
}) {
  // ── State ──────────────────────────────────────────────────────────────────
  const [rewindEnabled, setRewindEnabled] = useState(false);
  const [isRewinding, setIsRewinding] = useState(false);
  const [isLive, setIsLive] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [streamDuration, setStreamDuration] = useState(0);
  const [currentRelativeTime, setCurrentRelativeTime] = useState(0);
  const [toast, setToast] = useState(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [serverConnected, setServerConnected] = useState(false);
  const [serverStatus, setServerStatus] = useState(
    "Connecting to rewind server…",
  );

  // ── Refs ────────────────────────────────────────────────────────────────────
  const canvasRef = useRef(null);
  const videoElemRef = useRef(null);
  const captureCanvasRef = useRef(null);
  const captureCtxRef = useRef(null);
  const rewindFrameRing = useRef([]);
  const rewindTsRing = useRef([]);
  const rewindPlaybackId = useRef(null);
  const captureIntervalRef = useRef(null);
  const streamStartTimeRef = useRef(null);
  const isLiveRef = useRef(true);
  const wsRef = useRef(null);
  const toastTimerRef = useRef(null);

  // ── Sync live ref with state ────────────────────────────────────────────────
  useEffect(() => {
    isLiveRef.current = isLive;
  }, [isLive]);

  // ── WebSocket connection to rewind-server (port 9000) ───────────────────────
  useEffect(() => {
    let ws;
    let retryTimer = null;

    const connect = () => {
      try {
        ws = new WebSocket(REWIND_SERVER_URL);
        wsRef.current = ws;

        ws.onopen = () => {
          setServerConnected(true);
          setServerStatus("Rewind server connected");
          // Register as a host so the server buffers our frames too
          ws.send(JSON.stringify({ type: "host-join" }));
        };

        ws.onmessage = (evt) => {
          try {
            const data = JSON.parse(evt.data);
            if (data.type === "host-joined") {
              setServerStatus(`Server session: ${data.hostId}`);
            } else if (data.type === "dvr-buffer-init") {
              // Server has an existing buffer (e.g. joining mid-session)
              if (data.streamStartTime) {
                streamStartTimeRef.current = data.streamStartTime;
              }
            } else if (data.type === "error") {
              setServerStatus(`Server: ${data.message}`);
            }
          } catch (_) {}
        };

        ws.onerror = () => {
          setServerConnected(false);
          setServerStatus(
            "Rewind server unavailable — using local buffer only",
          );
        };

        ws.onclose = () => {
          setServerConnected(false);
          setServerStatus("Rewind server disconnected");
          // Retry after 5 s
          retryTimer = setTimeout(connect, 5000);
        };
      } catch (_) {
        setServerStatus("Could not reach rewind server — local buffer active");
      }
    };

    connect();

    return () => {
      if (retryTimer) clearTimeout(retryTimer);
      if (ws && ws.readyState !== WebSocket.CLOSED) ws.close();
    };
  }, []);

  // ── Canvas display helper ──────────────────────────────────────────────────
  const displayFrame = useCallback((frameData) => {
    const canvas = canvasRef.current;
    if (!canvas || !frameData) return;
    const ctx = canvas.getContext("2d");
    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const imgAspect = img.width / img.height;
      const canvasAspect = canvas.width / canvas.height;
      let dw, dh, dx, dy;
      if (imgAspect > canvasAspect) {
        dw = canvas.width;
        dh = canvas.width / imgAspect;
        dx = 0;
        dy = (canvas.height - dh) / 2;
      } else {
        dh = canvas.height;
        dw = canvas.height * imgAspect;
        dx = (canvas.width - dw) / 2;
        dy = 0;
      }
      ctx.drawImage(img, dx, dy, dw, dh);
    };
    img.src = frameData;
  }, []);

  // ── Push frame into rolling buffer ────────────────────────────────────────
  const pushToBuffer = useCallback((frameData, timestamp) => {
    rewindFrameRing.current.push(frameData);
    rewindTsRing.current.push(timestamp);
    if (rewindFrameRing.current.length > REWIND_BUFFER_MAX) {
      rewindFrameRing.current.shift();
      rewindTsRing.current.shift();
    }
    // Also send to server DVR buffer
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({ type: "video-frame", frame: frameData, timestamp }),
      );
    }
  }, []);

  // ── Find closest frame index by timestamp ─────────────────────────────────
  const findFrameIdx = useCallback((targetTs) => {
    const tsr = rewindTsRing.current;
    if (tsr.length === 0) return -1;
    let best = 0;
    let bestDiff = Math.abs(tsr[0] - targetTs);
    for (let i = 1; i < tsr.length; i++) {
      const d = Math.abs(tsr[i] - targetTs);
      if (d < bestDiff) {
        bestDiff = d;
        best = i;
      }
    }
    return best;
  }, []);

  // ── Set up frame capture from the local stream ────────────────────────────
  useEffect(() => {
    if (!localStream) return;

    // Create hidden capture canvas + video element
    const captureCanvas = document.createElement("canvas");
    captureCanvas.width = 640;
    captureCanvas.height = 360;
    captureCanvasRef.current = captureCanvas;
    captureCtxRef.current = captureCanvas.getContext("2d");

    const video = document.createElement("video");
    video.srcObject = localStream;
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    videoElemRef.current = video;
    video.play().catch(() => {});

    streamStartTimeRef.current = Date.now();
    setIsStreaming(true);

    // Size the display canvas
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = 640;
      canvas.height = 360;
    }

    const capture = () => {
      const track = localStream.getVideoTracks?.()[0];
      if (!track || track.readyState !== "live") return;
      const settings = track.getSettings?.() || {};
      const w = settings.width || video.videoWidth || 640;
      const h = settings.height || video.videoHeight || 360;
      captureCanvas.width = w;
      captureCanvas.height = h;
      captureCtxRef.current.drawImage(video, 0, 0, w, h);
      const frameData = captureCanvas.toDataURL("image/jpeg", 0.5);
      const ts = Date.now();
      pushToBuffer(frameData, ts);

      // While live, render directly to panel canvas and update clock
      if (isLiveRef.current) {
        displayFrame(frameData);
        const elapsed = ts - (streamStartTimeRef.current || ts);
        setStreamDuration(elapsed);
        setCurrentRelativeTime(elapsed);
      }
    };

    captureIntervalRef.current = setInterval(capture, 100); // 10 fps

    return () => {
      clearInterval(captureIntervalRef.current);
      video.srcObject = null;
    };
  }, [localStream, pushToBuffer, displayFrame]);

  // ── Toast helper ────────────────────────────────────────────────────────────
  const showToast = useCallback((msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  // ── Cancel any active rewind playback ────────────────────────────────────
  const cancelRewind = useCallback(() => {
    if (rewindPlaybackId.current) {
      clearInterval(rewindPlaybackId.current);
      rewindPlaybackId.current = null;
    }
    setIsRewinding(false);
  }, []);

  // ── Jump back to live ────────────────────────────────────────────────────
  const jumpToLive = useCallback(() => {
    cancelRewind();
    setIsLive(true);
    isLiveRef.current = true;
    setIsPlaying(true);
  }, [cancelRewind]);

  // ── Play / Pause ─────────────────────────────────────────────────────────
  const togglePlay = useCallback(() => {
    if (isLiveRef.current) return; // Cannot pause live

    if (isPlaying) {
      cancelRewind();
      setIsPlaying(false);
    } else {
      // Resume playing from the current relative time
      setIsPlaying(true);
      const targetTs = (streamStartTimeRef.current || 0) + currentRelativeTime;
      const idx = findFrameIdx(targetTs);
      if (idx !== -1) {
        startPlaybackFromIdx(idx);
      }
    }
  }, [isPlaying, cancelRewind, currentRelativeTime, findFrameIdx]);

  const startPlaybackFromIdx = useCallback(
    (startIdx) => {
      cancelRewind();
      setIsLive(false);
      isLiveRef.current = false;
      setIsRewinding(true);
      setIsPlaying(true);

      let playIdx = startIdx;

      displayFrame(rewindFrameRing.current[playIdx]);
      setCurrentRelativeTime(
        rewindTsRing.current[playIdx] - (streamStartTimeRef.current || 0),
      );

      rewindPlaybackId.current = setInterval(() => {
        playIdx++;
        if (playIdx >= rewindFrameRing.current.length) {
          // Caught back up to live
          jumpToLive();
          return;
        }
        displayFrame(rewindFrameRing.current[playIdx]);
        setCurrentRelativeTime(
          rewindTsRing.current[playIdx] - (streamStartTimeRef.current || 0),
        );
      }, 100); // 10 fps playback
    },
    [cancelRewind, displayFrame, jumpToLive],
  );

  // ── Handle Seek ──────────────────────────────────────────────────────────
  const handleSeek = useCallback(
    (time) => {
      if (rewindFrameRing.current.length === 0) {
        showToast("No buffered content yet");
        return;
      }

      const maxTime = streamDuration;
      // If seeking to the very end, jump to live
      if (time >= maxTime - 1000) {
        jumpToLive();
        return;
      }

      const targetTs = (streamStartTimeRef.current || 0) + time;
      let idx = findFrameIdx(targetTs);

      if (idx === -1) idx = 0; // If exact frame not found, pick the oldest available

      if (isPlaying) {
        startPlaybackFromIdx(idx);
      } else {
        cancelRewind();
        setIsLive(false);
        isLiveRef.current = false;
        displayFrame(rewindFrameRing.current[idx]);
        setCurrentRelativeTime(
          rewindTsRing.current[idx] - (streamStartTimeRef.current || 0),
        );
      }
    },
    [
      findFrameIdx,
      startPlaybackFromIdx,
      isPlaying,
      jumpToLive,
      cancelRewind,
      displayFrame,
      showToast,
      streamDuration,
    ],
  );

  // ── Toggle rewind enabled/disabled ────────────────────────────────────────
  const toggleRewindEnabled = useCallback(() => {
    setRewindEnabled((prev) => {
      const next = !prev;
      if (!next) {
        cancelRewind();
        setIsLive(true);
        isLiveRef.current = true;
      }
      return next;
    });
  }, [cancelRewind]);

  // ── Cleanup on unmount ────────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      cancelRewind();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [cancelRewind]);

  // ── Format milliseconds → m:ss ────────────────────────────────────────────
  const fmtTime = (ms) => {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, "0")}`;
  };

  const progressPercent =
    streamDuration > 0
      ? Math.min((currentRelativeTime / streamDuration) * 100, 100)
      : isLive
        ? 100
        : 0;

  // ════════════════════════════════════════════════════════════════════════════
  // Render
  // ════════════════════════════════════════════════════════════════════════════
  return (
    <div className="flex flex-col h-full w-full overflow-y-auto">
      {/* ── Header ── */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.04] shrink-0">
        <div className="flex items-center gap-2.5">
          <RotateCcw size={16} className="text-indigo-400" />
          <span className="text-[14px] tracking-wide font-medium text-white/90">
            Live Rewind
          </span>
          {isRewinding && !isLive && (
            <span className="flex items-center gap-1.5 text-[9px] font-bold tracking-widest text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 rounded-full ml-1">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
              DVR
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onToggleExpand && (
            <button
              onClick={onToggleExpand}
              className="text-white/30 hover:text-white transition-colors cursor-pointer p-1.5 rounded hover:bg-white/10"
              title={isExpanded ? "Collapse panel" : "Expand to main screen"}
            >
              {isExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
          )}
          <button
            onClick={onClose}
            className="text-white/30 hover:text-white transition-colors cursor-pointer p-1.5 rounded hover:bg-white/10"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* ── Video Player ── */}
      <div
        className={`flex flex-col ${isExpanded ? "flex-1 items-center justify-center p-4" : "mx-4 mt-5 mb-2"}`}
      >
        <div
          className={`relative rounded-xl overflow-hidden bg-black/50 border border-white/[0.05] shadow-2xl shrink-0 group ${
            isExpanded ? "w-full max-w-4xl h-auto" : "w-full"
          }`}
          style={{ aspectRatio: "16/9" }}
        >
          <canvas
            ref={canvasRef}
            className="w-full h-full object-contain block backdrop-blur-sm bg-black"
          />

          {/* Live / DVR badge */}
          <div
            className={`absolute top-4 left-4 px-2.5 py-1 rounded-md text-[10px] font-bold tracking-widest select-none shadow-sm transition-all duration-300
              ${isLive ? "bg-red-500/90 text-white" : "bg-white/10 text-white backdrop-blur-md border border-white/10"}`}
          >
            {isLive ? "LIVE" : "DVR"}
          </div>

          {/* Toast message */}
          {toast && (
            <div className="absolute top-4 right-4 bg-[#1e1e1e]/95 text-amber-400 border border-amber-500/30 text-[11px] px-3 py-1.5 rounded-lg whitespace-nowrap z-10 shadow-lg">
              ⚠ {toast}
            </div>
          )}

          {/* No stream placeholder */}
          {!isStreaming && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/25">
              <Clock size={32} />
              <span className="text-[13px]">No local stream available</span>
            </div>
          )}

          {/* Modern YouTube-style Controls Overlay */}
          {isStreaming && rewindEnabled && (
            <div className="absolute bottom-0 left-0 right-0 px-4 pb-3 pt-16 bg-gradient-to-t from-black/90 via-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300">
              {/* Seekbar */}
              <div className="relative group/slider cursor-pointer w-full h-[12px] flex items-center mb-2">
                <input
                  type="range"
                  min={0}
                  max={streamDuration > 0 ? streamDuration : 100}
                  value={currentRelativeTime}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                />

                {/* Background Track */}
                <div className="w-full h-[4px] group-hover/slider:h-[6px] bg-white/20 rounded-full transition-all duration-200 absolute" />

                {/* Progress Fill */}
                <div
                  className={`h-[4px] group-hover/slider:h-[6px] rounded-full transition-all duration-100 absolute pointer-events-none ${isLive ? "bg-red-500" : "bg-indigo-500"}`}
                  style={{ width: `${progressPercent}%` }}
                />

                {/* Thumb Head */}
                <div
                  className={`w-3 h-3 rounded-full absolute -ml-1.5 opacity-0 group-hover/slider:opacity-100 transition-all pointer-events-none shadow-[0_0_8px_rgba(0,0,0,0.5)] ${isLive ? "bg-red-500" : "bg-indigo-500"}`}
                  style={{
                    left: `${progressPercent}%`,
                    top: "50%",
                    transform: "translateY(-50%) scale(1.2)",
                  }}
                />
              </div>

              {/* Player Controls */}
              <div className="flex items-center justify-between mt-1">
                <div className="flex items-center gap-4">
                  <button
                    onClick={togglePlay}
                    disabled={isLive}
                    className={`text-white transition-colors p-1.5 rounded-full ${isLive ? "opacity-50 cursor-not-allowed" : "hover:bg-white/20 cursor-pointer"}`}
                  >
                    {isPlaying ? (
                      <Pause size={18} fill="currentColor" />
                    ) : (
                      <Play size={18} fill="currentColor" />
                    )}
                  </button>

                  <button
                    onClick={() =>
                      handleSeek(Math.max(0, currentRelativeTime - 10000))
                    }
                    className="text-white hover:text-indigo-300 transition-colors p-1.5 rounded-full hover:bg-white/20 cursor-pointer"
                    title="Rewind 10s"
                  >
                    <RotateCcw size={16} />
                  </button>

                  <div className="flex items-center gap-1.5 text-[12px] font-mono font-medium tracking-wide">
                    <span className="text-white">
                      {fmtTime(currentRelativeTime)}
                    </span>
                    <span className="text-white/40">/</span>
                    <span className="text-white/60">
                      {fmtTime(streamDuration)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {!isLive && (
                    <button
                      onClick={jumpToLive}
                      className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500/10 border border-red-500/20 text-red-500 text-[11px] font-bold hover:bg-red-500/20 transition-all cursor-pointer"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                      BACK TO LIVE
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Settings Controls ── */}
      <div
        className={`flex flex-col gap-5 px-4 py-4 ${isExpanded ? "max-w-4xl mx-auto w-full" : ""}`}
      >
        {/* Enable / disable toggle */}
        <div className="flex items-center justify-between bg-white/[0.02] border border-white/[0.04] rounded-xl px-4 py-3 hover:bg-white/[0.03] transition-colors">
          <div className="flex items-center gap-3">
            <div
              className={`p-1.5 rounded-lg ${rewindEnabled ? "bg-indigo-500/10" : "bg-white/5"}`}
            >
              <RotateCcw
                size={14}
                className={rewindEnabled ? "text-indigo-400" : "text-white/30"}
              />
            </div>
            <div>
              <p className="text-[13px] font-medium text-white/90 leading-tight">
                Live Rewind
              </p>
              <p className="text-[10px] text-white/40 leading-tight mt-1">
                Personal catch-up (invisible to others)
              </p>
            </div>
          </div>
          <button
            onClick={toggleRewindEnabled}
            className={`relative w-[36px] h-[20px] rounded-full transition-colors duration-300 cursor-pointer shrink-0
              ${rewindEnabled ? "bg-indigo-500" : "bg-white/10"}`}
          >
            <span
              className={`absolute top-[2px] left-[2px] w-[16px] h-[16px] bg-white rounded-full shadow-sm transition-transform duration-300
                ${rewindEnabled ? "translate-x-[16px]" : "translate-x-0"}`}
            />
          </button>
        </div>

        {/* Inactive description */}
        {!rewindEnabled && (
          <p className="text-[12px] text-white/30 text-center leading-relaxed px-4 py-6 italic">
            Never miss a moment. Enable Live Rewind to buffer your stream and
            scrub back in time instantly.
          </p>
        )}

        {/* Server status */}
        <div
          className={`flex items-center justify-center gap-2 px-4 py-2 mt-auto rounded-lg text-[10px] font-medium tracking-wide
            ${serverConnected ? "text-emerald-500/70" : "text-white/20"}`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0
              ${serverConnected ? "bg-emerald-500/50" : "bg-white/10"}`}
          />
          <span>{serverStatus}</span>
        </div>
      </div>
    </div>
  );
}
