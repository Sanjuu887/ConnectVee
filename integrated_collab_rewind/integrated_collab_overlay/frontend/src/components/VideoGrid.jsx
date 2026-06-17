import {
  useRef,
  useEffect,
  useState,
  useCallback,
  useLayoutEffect,
} from "react";
import { Play, MicOff, VideoOff } from "lucide-react";

const GAP = 12;
const PADDING = 20;
const ASPECT = 9 / 16; // height / width

function calcLayout(containerW, containerH, count) {
  if (count === 0) {
    const w = containerW - PADDING * 2;
    return { cols: 1, tileW: w, tileH: w * ASPECT };
  }

  const innerW = containerW - PADDING * 2;
  const innerH = containerH - PADDING * 2;

  let bestCols = 1;
  let bestArea = 0;

  // Try every column count, pick the one that maximises tile area
  // while still fitting entirely within the container
  for (let c = 1; c <= count; c++) {
    const r = Math.ceil(count / c);

    // Width-constrained tile size
    const twW = (innerW - GAP * (c - 1)) / c;
    const thW = twW * ASPECT;
    if (thW * r + GAP * (r - 1) <= innerH) {
      const area = twW * thW;
      if (area > bestArea) {
        bestArea = area;
        bestCols = c;
      }
    }

    // Height-constrained tile size
    const thH = (innerH - GAP * (r - 1)) / r;
    const twH = thH / ASPECT;
    if (twH * c + GAP * (c - 1) <= innerW) {
      const area = twH * thH;
      if (area > bestArea) {
        bestArea = area;
        bestCols = c;
      }
    }
  }

  const bestRows = Math.ceil(count / bestCols);

  // Calculate final tile size (try both constraints, pick the one that fits)
  let tileW, tileH;
  const twByW = (innerW - GAP * (bestCols - 1)) / bestCols;
  const thByW = twByW * ASPECT;
  if (thByW * bestRows + GAP * (bestRows - 1) <= innerH + 1) {
    tileW = twByW;
    tileH = thByW;
  } else {
    const thByH = (innerH - GAP * (bestRows - 1)) / bestRows;
    tileW = thByH / ASPECT;
    tileH = thByH;
  }

  return { cols: bestCols, tileW: Math.floor(tileW), tileH: Math.floor(tileH) };
}

export default function VideoGrid({
  participants,
  showSidebar,
  hostVideoRef,
  isCameraOn,
  isHostMuted,
  participantEmojis = {},
}) {
  const containerRef = useRef(null);
  const [layout, setLayout] = useState({ cols: 1, tileW: 480, tileH: 270 });

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width > 0 && height > 0) {
        setLayout(calcLayout(width, height, participants.length));
      }
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [participants.length, showSidebar]);

  const { cols, tileW, tileH } = layout;

  return (
    <section
      ref={containerRef}
      className="flex-1 flex items-center justify-center overflow-hidden min-h-0 w-full"
      style={{ padding: PADDING }}
    >
      <div
        className="grid"
        style={{
          gridTemplateColumns: `repeat(${cols}, ${tileW}px)`,
          gap: GAP,
        }}
      >
        {participants.map((p) => (
          <div
            key={p.id}
            className="rounded-xl overflow-hidden relative shadow-lg"
            style={{ width: tileW, height: tileH }}
          >
            <VideoTile
              participant={p}
              videoRef={p.isLocal ? hostVideoRef : null}
              isCameraOn={p.isLocal ? isCameraOn : p.isCameraOn}
              isMuted={p.isLocal ? isHostMuted : p.isMuted}
              reactionEmoji={participantEmojis[p.id]?.emoji}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

function VideoTile({
  participant,
  videoRef,
  isCameraOn,
  isMuted,
  reactionEmoji,
}) {
  const { label, isHost, isLocal, initials, stream, inclusiveMode } = participant;
  const remoteVideoRef = useRef(null);
  // For remote peers, track whether we actually have live video playing
  const [hasLiveVideo, setHasLiveVideo] = useState(false);

  // 1. Maintain hasLiveVideo state based on stream track native events
  useEffect(() => {
    if (isLocal || !stream) {
      if (!isLocal) setHasLiveVideo(false);
      return;
    }

    let muteTimer = null;
    const trackCleanups = [];

    const checkActive = () => {
      const vTracks = stream.getVideoTracks();
      return (
        vTracks.length > 0 &&
        vTracks.some((t) => t.enabled && t.readyState === "live" && !t.muted)
      );
    };

    // Subscribe to mute/unmute/ended on a single track
    const subscribeTrack = (track) => {
      const onUnmute = () => {
        clearTimeout(muteTimer);
        setHasLiveVideo(true);
      };
      const onMute = () => {
        // Debounce: transient mutes during renegotiation resolve within ~200ms
        clearTimeout(muteTimer);
        muteTimer = setTimeout(() => setHasLiveVideo(checkActive()), 300);
      };
      const onEnded = () => setHasLiveVideo(checkActive());

      track.addEventListener("unmute", onUnmute);
      track.addEventListener("mute", onMute);
      track.addEventListener("ended", onEnded);
      trackCleanups.push(() => {
        track.removeEventListener("unmute", onUnmute);
        track.removeEventListener("mute", onMute);
        track.removeEventListener("ended", onEnded);
      });
    };

    // Initial check
    setHasLiveVideo(checkActive());

    // Periodically recheck in case we missed an unmute event (WebRTC quirk)
    const recheckInterval = setInterval(() => {
      const active = checkActive();
      setHasLiveVideo((prev) => (prev !== active ? active : prev));
    }, 1000);

    // Subscribe to existing video tracks
    stream.getVideoTracks().forEach(subscribeTrack);

    // When a new track is added, subscribe to it and recheck
    const handleAddTrack = (e) => {
      if (e.track.kind === "video") {
        subscribeTrack(e.track);
      }
      clearTimeout(muteTimer);
      setHasLiveVideo(checkActive());
    };
    const handleRemoveTrack = () => {
      setHasLiveVideo(checkActive());
    };

    stream.addEventListener("addtrack", handleAddTrack);
    stream.addEventListener("removetrack", handleRemoveTrack);

    return () => {
      clearTimeout(muteTimer);
      clearInterval(recheckInterval);
      stream.removeEventListener("addtrack", handleAddTrack);
      stream.removeEventListener("removetrack", handleRemoveTrack);
      trackCleanups.forEach((fn) => fn());
    };
  }, [stream, isLocal]);

  // For local user: rely on signaling toggle.
  // For remote user: show video when signaling says camera is on AND we have a
  // stream. The isCameraOn flag (from media-update messages) is authoritative
  // for the user's intent — when they toggle camera off, we show the avatar
  // immediately, even if the receiver track still reports "live" briefly.
  const showVideo = isLocal ? isCameraOn : isCameraOn && !!stream;

  // Debug: log what drives the display decision
  useEffect(() => {
    if (!isLocal) {
      const trackInfo = stream
        ? stream
            .getTracks()
            .map(
              (t) =>
                `${t.kind}:${t.readyState}:enabled=${t.enabled}:muted=${t.muted}`,
            )
            .join(", ")
        : "no stream";
      console.log(
        `[VideoTile] Remote "${label}": isCameraOn=${isCameraOn} hasLiveVideo=${hasLiveVideo} showVideo=${showVideo} stream=${!!stream} tracks=[${trackInfo}]`,
      );
    }
  }, [isLocal, isCameraOn, hasLiveVideo, showVideo, stream, label]);

  // 2. Always keep remote stream attached so the video element can render
  //    frames as soon as the WebRTC track unmutes. Disconnecting srcObject
  //    prevents recovery and causes the permanent-black-tile bug.
  //    Re-assign srcObject when hasLiveVideo changes so Chrome rescans tracks.
  useEffect(() => {
    if (isLocal || !remoteVideoRef.current) return;

    const videoEl = remoteVideoRef.current;
    if (stream) {
      // Always (re-)assign so Chrome picks up newly unmuted tracks
      videoEl.srcObject = stream;

      const startPlayback = async () => {
        try {
          await videoEl.play();
        } catch (err) {
          // Some browser/context combinations block autoplay for unmuted media.
          // Fallback to muted playback so remote video frames still render.
          if (err.name === "NotAllowedError") {
            videoEl.muted = true;
            await videoEl.play().catch((retryErr) => {
              if (retryErr.name !== "AbortError") console.error(retryErr);
            });
          } else if (err.name !== "AbortError") {
            console.error(err);
          }
        }
      };

      startPlayback();
    } else {
      videoEl.srcObject = null;
    }
  }, [stream, isLocal, hasLiveVideo]);

  const bgClasses = isLocal
    ? "bg-gradient-to-br from-[#162016] via-[#111811] to-[#0d120d]"
    : "bg-[#1e1e1e]";

  return (
    <div
      className={`relative w-full h-full rounded-xl overflow-hidden group transition-all duration-300
        ${
          isHost
            ? "ring-[1.5px] ring-emerald-400/50 shadow-[0_0_15px_rgba(52,211,153,0.08)]"
            : "ring-1 ring-white/[0.05] hover:ring-white/[0.1]"
        }
      `}
    >
      {/* Role Badge */}
      <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5">
        <span
          className={`px-2 py-0.5 rounded text-[9px] font-bold tracking-[0.08em] uppercase backdrop-blur-md border select-none ${
            inclusiveMode
              ? "bg-indigo-500/25 text-indigo-300 border-indigo-500/40"
              : "bg-white/[0.04] text-white/50 border-white/[0.08]"
          }`}
        >
          {inclusiveMode ? "Inclusive" : "Normal"}
        </span>
      </div>
      {/* Feed */}
      <div
        className={`w-full h-full flex items-center justify-center ${bgClasses} relative`}
      >
        {/* Noise overlay */}
        <div className="absolute inset-0 opacity-[0.015] bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMDAiIGhlaWdodD0iMzAwIj48ZmlsdGVyIGlkPSJhIiB4PSIwIiB5PSIwIj48ZmVUdXJidWxlbmNlIGJhc2VGcmVxdWVuY3k9Ii43NSIgc3RpdGNoVGlsZXM9InN0aXRjaCIgdHlwZT0iZnJhY3RhbE5vaXNlIi8+PGZlQ29sb3JNYXRyaXggdHlwZT0ic2F0dXJhdGUiIHZhbHVlcz0iMCIvPjwvZmlsdGVyPjxyZWN0IHdpZHRoPSIzMDAiIGhlaWdodD0iMzAwIiBmaWx0ZXI9InVybCgjYSkiIG9wYWNpdHk9IjAuMDUiLz48L3N2Zz4=')]" />

        {/* Local user video */}
        {isLocal && (
          <video
            ref={videoRef}
            data-participant={participant.id}
            autoPlay
            playsInline
            muted
            className={`absolute inset-0 w-full h-full object-cover transform scale-x-[-1] transition-opacity duration-300 ${
              showVideo ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          />
        )}

        {/* Remote user video */}
        {!isLocal && (
          <video
            ref={remoteVideoRef}
            data-participant={participant.id}
            autoPlay
            playsInline
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
              showVideo ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          />
        )}

        {/* Fallback — show initials when no video */}
        {!showVideo && (
          <div className="w-[68px] h-[68px] rounded-full bg-[#2a2a2a] border border-white/[0.08] flex items-center justify-center shadow-inner z-10">
            <span className="text-[22px] font-semibold text-white/50 tracking-widest select-none">
              {initials}
            </span>
          </div>
        )}
      </div>

      {/* Bottom gradient */}
      <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/60 via-black/20 to-transparent pointer-events-none" />

      {/* Name tag */}
      <div className="absolute bottom-3 left-3.5 flex items-center gap-2">
        <span
          className={`w-[6px] h-[6px] rounded-full shrink-0 ${
            isHost
              ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]"
              : "bg-amber-400/80 shadow-[0_0_6px_rgba(251,191,36,0.3)]"
          }`}
        />
        <span className="text-[9.5px] font-semibold tracking-[0.14em] text-white/80 uppercase select-none flex items-center gap-1.5">
          <span>{label}</span>
          <span className="text-[8.5px] font-normal opacity-60 lowercase normal-case">
            ({inclusiveMode ? "inclusive" : "normal"})
          </span>
        </span>
      </div>

      {/* Status indicators */}
      {(isLocal ? true : true) && ( // Always process rendering the indicators; condition is below
        <div className="absolute top-3 right-3 flex items-center gap-1.5 z-20">
          {isMuted && (
            <div className="w-7 h-7 rounded-full bg-red-500/20 border border-red-500/30 flex items-center justify-center backdrop-blur-sm">
              <MicOff size={13} className="text-red-400" />
            </div>
          )}
          {!showVideo && (
            <div className="w-7 h-7 rounded-full bg-red-500/20 border border-red-500/30 flex items-center justify-center backdrop-blur-sm">
              <VideoOff size={13} className="text-red-400" />
            </div>
          )}
        </div>
      )}

      {/* Reaction emoji badge */}
      {reactionEmoji && (
        <div className="absolute bottom-3 right-3 z-30 animate-bounce">
          <div className="w-10 h-10 rounded-full bg-black/50 backdrop-blur-sm border border-white/10 flex items-center justify-center text-[22px] shadow-lg">
            {reactionEmoji}
          </div>
        </div>
      )}

      {/* Hover glow */}
      <div className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none ring-1 ring-inset ring-white/[0.08]" />
    </div>
  );
}
