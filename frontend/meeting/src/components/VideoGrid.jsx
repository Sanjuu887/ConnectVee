import { useEffect, useMemo, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  VideoOff,
  Volume2,
  Pin,
  PinOff,
  MonitorUp,
  Accessibility,
  Crown,
} from "lucide-react";
import { isRemoteVideoLive } from "../hooks/webrtcHelpers";

function useRemoteVideoActive(isLocal, stream, trackVersion = 0, videoRef = null) {
  const [hasLiveVideo, setHasLiveVideo] = useState(false);

  useEffect(() => {
    if (isLocal || !stream) {
      return undefined;
    }

    let muteTimer = null;
    const trackCleanups = [];

    const checkActive = () => {
      const hasDecodedFrame = Boolean(videoRef?.current && videoRef.current.videoWidth > 0);
      return isRemoteVideoLive(stream, hasDecodedFrame);
    };

    const subscribeTrack = (track) => {
      const onUnmute = () => {
        clearTimeout(muteTimer);
        setHasLiveVideo(checkActive());
      };
      const onMute = () => {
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

    const initRaf = requestAnimationFrame(() => setHasLiveVideo(checkActive()));

    const recheckInterval = setInterval(() => {
      const active = checkActive();
      setHasLiveVideo((prev) => (prev !== active ? active : prev));
    }, 1000);

    stream.getVideoTracks().forEach(subscribeTrack);

    const handleAddTrack = (e) => {
      if (e.track.kind === "video") subscribeTrack(e.track);
      clearTimeout(muteTimer);
      setTimeout(() => setHasLiveVideo(checkActive()), 150);
    };
    const handleRemoveTrack = () => setHasLiveVideo(checkActive());

    stream.addEventListener("addtrack", handleAddTrack);
    stream.addEventListener("removetrack", handleRemoveTrack);

    const el = videoRef?.current;
    const onVideoReady = () => setHasLiveVideo(checkActive());
    if (el) {
      el.addEventListener("loadedmetadata", onVideoReady);
      el.addEventListener("loadeddata", onVideoReady);
      el.addEventListener("playing", onVideoReady);
      el.addEventListener("resize", onVideoReady);
    }

    return () => {
      cancelAnimationFrame(initRaf);
      clearTimeout(muteTimer);
      clearInterval(recheckInterval);
      trackCleanups.forEach((fn) => fn());
      stream.removeEventListener("addtrack", handleAddTrack);
      stream.removeEventListener("removetrack", handleRemoveTrack);
      if (el) {
        el.removeEventListener("loadedmetadata", onVideoReady);
        el.removeEventListener("loadeddata", onVideoReady);
        el.removeEventListener("playing", onVideoReady);
        el.removeEventListener("resize", onVideoReady);
      }
    };
  }, [isLocal, stream, trackVersion, videoRef]);

  return !isLocal && Boolean(stream) && hasLiveVideo;
}

export default function VideoGrid({
  participants,
  hostVideoRef,
  isCameraOn,
  isHostMuted,
  participantEmojis = {},
  speakingPeers = {},
  isScreenSharing = false,
  pinnedId = null,
  onPinParticipant,
  recordingVotes = null,
  localPeerId = null,
  recordingActive = false,
  onGridWidthChange,
}) {
  const [lastActiveId, setLastActiveId] = useState(null);
  const equalGridRef = useRef(null);
  const stageSectionRef = useRef(null);
  const stageTileRef = useRef(null);
  const stripRef = useRef(null);

  useEffect(() => {
    const activeIds = Object.keys(speakingPeers).filter((k) => speakingPeers[k]);
    if (activeIds.length === 0) return;

    const remoteSpeaking = activeIds.find((id) =>
      participants.some((p) => p.id === id && !p.isLocal),
    );
    const resolved = remoteSpeaking || (() => {
      const anyMatch = activeIds.find((id) =>
        participants.some((p) => p.id === id || (id === "host" && p.isLocal)),
      );
      if (!anyMatch) return null;
      return anyMatch === "host"
        ? participants.find((p) => p.isLocal)?.id || participants[0]?.id
        : anyMatch;
    })();
    if (!resolved) return;

    const rafId = requestAnimationFrame(() => setLastActiveId(resolved));
    return () => cancelAnimationFrame(rafId);
  }, [speakingPeers, participants]);

  const pinnedParticipant = useMemo(
    () => (pinnedId ? participants.find((p) => p.id === pinnedId) || null : null),
    [participants, pinnedId],
  );

  const sharingParticipant = useMemo(() => {
    if (isScreenSharing) {
      const local = participants.find((p) => p.isLocal);
      if (local) return local;
    }
    return participants.find((p) => p.isScreenSharing) || null;
  }, [participants, isScreenSharing]);

  const useStageStripLayout =
    Boolean(pinnedParticipant) || Boolean(sharingParticipant) || participants.length > 4;

  const mainParticipant = useMemo(() => {
    if (!participants.length) return null;
    if (pinnedParticipant) return pinnedParticipant;
    if (sharingParticipant) return sharingParticipant;
    if (lastActiveId) {
      const speaker = participants.find((p) => p.id === lastActiveId);
      if (speaker) return speaker;
    }
    const firstRemote = participants.find((p) => !p.isLocal);
    return firstRemote || participants[0];
  }, [participants, pinnedParticipant, sharingParticipant, lastActiveId]);

  const stripParticipants = useMemo(() => {
    if (!mainParticipant) return [];
    return participants.filter((p) => p.id !== mainParticipant.id);
  }, [participants, mainParticipant]);

  useEffect(() => {
    if (!onGridWidthChange) return undefined;

    const measure = () => {
      if (!mainParticipant) {
        onGridWidthChange(null);
        return;
      }
      if (!useStageStripLayout && participants.length >= 2 && participants.length <= 4) {
        const width = equalGridRef.current?.getBoundingClientRect().width || 0;
        onGridWidthChange(width > 0 ? Math.round(width) : null);
        return;
      }
      const tileWidth = stageTileRef.current?.getBoundingClientRect().width || 0;
      if (tileWidth <= 0) {
        onGridWidthChange(null);
        return;
      }
      const sectionEl = stageSectionRef.current;
      const stripEl = stripRef.current;
      if (stripEl && sectionEl && getComputedStyle(sectionEl).flexDirection === "row") {
        const stripWidth = stripEl.getBoundingClientRect().width || 0;
        const gap = parseFloat(getComputedStyle(sectionEl).columnGap || getComputedStyle(sectionEl).gap) || 14;
        onGridWidthChange(Math.round(tileWidth + (stripWidth > 0 ? gap + stripWidth : 0)));
        return;
      }
      onGridWidthChange(Math.round(tileWidth));
    };

    const rafId = requestAnimationFrame(measure);
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener("resize", measure);
      };
    }

    const observer = new ResizeObserver(measure);
    [equalGridRef.current, stageSectionRef.current, stageTileRef.current, stripRef.current]
      .filter(Boolean)
      .forEach((el) => observer.observe(el));

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [onGridWidthChange, mainParticipant, useStageStripLayout, participants.length, stripParticipants.length]);

  if (!mainParticipant) return null;

  const resolveRecordingExcluded = (p) => {
    if (!recordingVotes) return false;
    const uid = p.isLocal && localPeerId ? localPeerId : p.id;
    return recordingVotes[uid] !== true;
  };

  // Equal balanced layouts for 1, 2, 3, or 4 participants (unless pinned or screen-sharing)
  if (!useStageStripLayout && participants.length >= 2 && participants.length <= 4) {
    const count = participants.length;
    const gridCols =
      count === 2
        ? "grid-cols-1 md:grid-cols-2 max-w-[1180px]"
        : count === 3
          ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-w-[1340px]"
          : "grid-cols-1 sm:grid-cols-2 max-w-[1060px]";

    return (
      <section
        aria-label="Meeting Stage"
        data-grid-count={count}
        data-grid-mode="equal"
        className="flex-1 flex items-center justify-center px-3 sm:px-5 py-3 overflow-y-auto md:overflow-hidden min-h-0 w-full"
      >
        <div ref={equalGridRef} className={`grid ${gridCols} gap-3.5 w-full my-auto transition-all duration-300`}>
          {participants.map((p) => {
            const pSpeaking = Boolean(speakingPeers[p.id] || (p.isLocal && speakingPeers.host));
            const pPinned = pinnedId === p.id;
            const pSharing = Boolean((p.isLocal && isScreenSharing) || p.isScreenSharing);
            const pExcluded = resolveRecordingExcluded(p);
            const uid = p.isLocal && localPeerId ? localPeerId : p.id;
            return (
              <div
                key={p.id}
                data-participant-id={uid}
                data-recording-excluded={pExcluded ? "true" : undefined}
                data-screen-share={pSharing ? "true" : undefined}
                className={`relative w-full aspect-video rounded-[20px] overflow-hidden border transition-all duration-300 group ${
                  count === 4 ? "max-h-[min(36vh,360px)]" : "max-h-[min(64vh,520px)]"
                }`}
                style={{
                  background: "var(--cv-tile-bg)",
                  borderColor: pSpeaking ? "var(--cv-accent)" : "var(--cv-border)",
                  boxShadow: pSpeaking
                    ? "0 0 0 2px var(--cv-accent-soft), var(--cv-shadow)"
                    : "var(--cv-shadow)",
                }}
              >
                <VideoTile
                  participant={p}
                  videoRef={p.isLocal ? hostVideoRef : null}
                  isCameraOn={p.isLocal ? isCameraOn : p.isCameraOn}
                  isMuted={p.isLocal ? isHostMuted : p.isMuted}
                  reactionEmoji={participantEmojis[p.id]?.emoji}
                  reactionTs={participantEmojis[p.id]?.ts}
                  isSpeaking={pSpeaking}
                  isMainStage={count === 2}
                  isPinned={pPinned}
                  isSharing={pSharing}
                  showPinControl
                  recordingExcluded={recordingActive && pExcluded}
                  onTogglePin={() => onPinParticipant?.(pPinned ? null : p.id)}
                />
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  const isSolo = participants.length === 1;
  const isMainPinned = Boolean(pinnedId && mainParticipant.id === pinnedId);
  const isMainSpeaking = Boolean(
    speakingPeers[mainParticipant.id] ||
      (mainParticipant.isLocal && speakingPeers.host),
  );
  const isMainSharing = Boolean(
    (mainParticipant.isLocal && isScreenSharing) || mainParticipant.isScreenSharing,
  );
  const mainUid = mainParticipant.isLocal && localPeerId ? localPeerId : mainParticipant.id;
  const isMainExcluded = resolveRecordingExcluded(mainParticipant);

  return (
    <section
      ref={stageSectionRef}
      aria-label="Meeting Stage"
      data-grid-count={participants.length}
      data-grid-mode={isSolo ? "solo" : "stage-strip"}
      className="flex-1 flex flex-col lg:flex-row items-center justify-center gap-3.5 px-3 sm:px-5 py-3 overflow-hidden min-h-0 w-full"
    >
      {/* Balanced Main Active Speaker / Pinned / Screen Share Stage */}
      <div
        className={`flex-1 w-full h-full min-w-0 min-h-0 flex items-center justify-center ${
          !isSolo && stripParticipants.length > 0 ? "lg:max-w-[960px]" : ""
        }`}
      >
        <div
          ref={stageTileRef}
          data-participant-id={mainUid}
          data-recording-excluded={isMainExcluded ? "true" : undefined}
          data-screen-share={isMainSharing ? "true" : undefined}
          className={`relative w-full aspect-video rounded-[22px] overflow-hidden border transition-all duration-300 ${
            isSolo
              ? "max-w-[min(780px,100%)] max-h-[min(520px,calc(100%-8px))]"
              : "max-w-[min(960px,100%)] max-h-[calc(100%-8px)]"
          }`}
          style={{
            background: "var(--cv-tile-bg)",
            borderColor: isMainSpeaking
              ? "var(--cv-accent)"
              : isMainPinned
                ? "var(--cv-border-strong)"
                : "var(--cv-border)",
            boxShadow: isMainSpeaking
              ? "0 0 0 2px var(--cv-accent-soft), var(--cv-shadow)"
              : "var(--cv-shadow)",
          }}
        >
          <VideoTile
            participant={mainParticipant}
            videoRef={mainParticipant.isLocal ? hostVideoRef : null}
            isCameraOn={mainParticipant.isLocal ? isCameraOn : mainParticipant.isCameraOn}
            isMuted={mainParticipant.isLocal ? isHostMuted : mainParticipant.isMuted}
            reactionEmoji={participantEmojis[mainParticipant.id]?.emoji}
            reactionTs={participantEmojis[mainParticipant.id]?.ts}
            isSpeaking={isMainSpeaking}
            isMainStage
            isPinned={isMainPinned}
            isSharing={isMainSharing}
            showPinControl={participants.length > 1}
            recordingExcluded={recordingActive && isMainExcluded}
            onTogglePin={() => onPinParticipant?.(isMainPinned ? null : mainParticipant.id)}
          />
        </div>
      </div>

      {/* Right Vertical Strip on Desktop / Horizontal Strip on Tablet & Mobile */}
      {stripParticipants.length > 0 && (
        <aside
          ref={stripRef}
          aria-label="Other participants"
          className="shrink-0 flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto pb-1 lg:pb-0 lg:pr-1 lg:w-[236px] xl:w-[264px] w-full lg:h-full max-h-[138px] lg:max-h-full justify-start"
        >
          {stripParticipants.map((p) => {
            const pSpeaking = Boolean(speakingPeers[p.id] || (p.isLocal && speakingPeers.host));
            const pPinned = pinnedId === p.id;
            const pSharing = Boolean((p.isLocal && isScreenSharing) || p.isScreenSharing);
            const pUid = p.isLocal && localPeerId ? localPeerId : p.id;
            const pExcluded = resolveRecordingExcluded(p);
            return (
              <div
                key={p.id}
                data-participant-id={pUid}
                data-recording-excluded={pExcluded ? "true" : undefined}
                data-screen-share={pSharing ? "true" : undefined}
                className="relative shrink-0 w-[184px] sm:w-[210px] lg:w-full aspect-video rounded-2xl overflow-hidden border transition-all duration-200 group"
                style={{
                  background: "var(--cv-tile-bg)",
                  borderColor: pSpeaking
                    ? "var(--cv-accent)"
                    : "var(--cv-border-strong)",
                  boxShadow: pSpeaking
                    ? "0 0 0 1px var(--cv-accent)"
                    : "var(--cv-shadow-sm)",
                }}
              >
                <VideoTile
                  participant={p}
                  videoRef={p.isLocal ? hostVideoRef : null}
                  isCameraOn={p.isLocal ? isCameraOn : p.isCameraOn}
                  isMuted={p.isLocal ? isHostMuted : p.isMuted}
                  reactionEmoji={participantEmojis[p.id]?.emoji}
                  reactionTs={participantEmojis[p.id]?.ts}
                  isSpeaking={pSpeaking}
                  isPinned={pPinned}
                  isSharing={pSharing}
                  showPinControl
                  recordingExcluded={recordingActive && pExcluded}
                  onTogglePin={() => onPinParticipant?.(pPinned ? null : p.id)}
                />
              </div>
            );
          })}
        </aside>
      )}
    </section>
  );
}

function VideoTile({
  participant,
  videoRef,
  isCameraOn,
  isMuted,
  reactionEmoji,
  reactionTs,
  isSpeaking,
  isMainStage = false,
  isPinned = false,
  isSharing = false,
  showPinControl = false,
  recordingExcluded = false,
  onTogglePin,
}) {
  const { id, name, isHost, isLocal, initials, stream, trackVersion = 0, inclusiveMode } = participant;
  const remoteVideoRef = useRef(null);
  const hasLiveVideo = useRemoteVideoActive(isLocal, stream, trackVersion, remoteVideoRef);
  const [mirror, setMirror] = useState(true);

  useEffect(() => {
    const el = remoteVideoRef.current;
    if (isLocal || !el) return undefined;

    if (!stream) {
      el.srcObject = null;
      return undefined;
    }

    const ensurePlaying = () => {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      el.muted = true;
      el.play().catch((err) => console.debug("Remote video play paused:", err));
    };

    ensurePlaying();

    const onAddTrack = (e) => {
      if (e.track?.kind === "video") ensurePlaying();
    };
    const onLoaded = () => {
      if (el.paused) el.play().catch(() => {});
    };

    stream.addEventListener("addtrack", onAddTrack);
    el.addEventListener("loadedmetadata", onLoaded);
    el.addEventListener("loadeddata", onLoaded);

    return () => {
      stream.removeEventListener("addtrack", onAddTrack);
      el.removeEventListener("loadedmetadata", onLoaded);
      el.removeEventListener("loadeddata", onLoaded);
    };
  }, [isLocal, stream, trackVersion, hasLiveVideo, isMainStage]);

  const showVideo = isLocal ? isCameraOn : Boolean(stream && isCameraOn !== false && hasLiveVideo);

  const badgeColors = [
    "linear-gradient(135deg, #0284C7, #38BDF8)",
    "linear-gradient(135deg, #0F172A, #0284C7)",
    "linear-gradient(135deg, #0D9488, #38BDF8)",
    "linear-gradient(135deg, #1E293B, #38BDF8)",
  ];
  const colorIdx = name.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % badgeColors.length;

  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden select-none">
      {isLocal ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{
            width: "100%",
            height: "100%",
            objectFit: isSharing ? "contain" : "cover",
            transform: isSharing ? "none" : mirror ? "scaleX(-1)" : "none",
            display: showVideo ? "block" : "none",
            background: isSharing ? "#04070B" : undefined,
          }}
        />
      ) : (
        <video
          ref={remoteVideoRef}
          data-participant={id}
          autoPlay
          playsInline
          muted
          style={{
            width: "100%",
            height: "100%",
            objectFit: isSharing ? "contain" : "cover",
            display: showVideo ? "block" : "none",
            background: isSharing ? "#04070B" : undefined,
          }}
        />
      )}

      {!showVideo && (
        <div className="flex flex-col items-center justify-center gap-2 px-4 text-center">
          <div
            className={`${
              isMainStage ? "w-20 h-20 text-xl" : "w-12 h-12 text-sm"
            } rounded-full flex items-center justify-center font-bold text-white shadow-lg border border-white/15`}
            style={{ background: badgeColors[colorIdx] }}
          >
            {initials || name?.charAt(0)?.toUpperCase() || "U"}
          </div>
          <div className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--cv-text-muted)" }}>
            <VideoOff size={12} />
            <span>{isMainStage ? `${name} · Camera off` : "Camera off"}</span>
          </div>
        </div>
      )}

      {/* Top Left Status Badges */}
      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5 z-10 pointer-events-none">
        {isSharing && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0284C7]/90 backdrop-blur-md text-white cv-mono text-[10px] font-semibold uppercase tracking-wider shadow">
            <MonitorUp size={11} />
            Presenting Screen
          </span>
        )}
        {isSpeaking && !isSharing && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#04070B]/80 backdrop-blur-md border border-[#38BDF8]/50 text-[#7DD3FC] cv-mono text-[10px] font-semibold uppercase tracking-wider shadow">
            <Volume2 size={11} className="animate-pulse" />
            Speaking
          </span>
        )}
        {inclusiveMode && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#04070B]/75 backdrop-blur-md border border-white/15 text-[#7DD3FC] cv-mono text-[9.5px] font-semibold uppercase tracking-wider">
            <Accessibility size={10} />
            Inclusive
          </span>
        )}
        {recordingExcluded && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#04070B]/80 backdrop-blur-md border border-amber-400/40 text-amber-300 cv-mono text-[9.5px] font-semibold uppercase tracking-wider">
            Not Recorded
          </span>
        )}
      </div>

      {/* Top Right Pin / Mirror */}
      <div className="absolute top-3 right-3 flex items-center gap-1.5 z-20">
        {isLocal && showVideo && !isSharing && isMainStage && (
          <button
            type="button"
            onClick={() => setMirror((m) => !m)}
            title="Flip camera mirror"
            className="px-2.5 py-1 rounded-full bg-[#04070B]/70 hover:bg-[#04070B]/90 backdrop-blur-md border border-white/15 text-white text-[10px] font-medium cursor-pointer transition-colors"
          >
            Mirror
          </button>
        )}

        {showPinControl && (
          <button
            type="button"
            onClick={onTogglePin}
            aria-label={isPinned ? "Return to automatic speaker" : `Pin ${name} to stage`}
            title={isPinned ? "Unpin (Auto Speaker)" : "Pin to main stage"}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full backdrop-blur-md border text-[10px] font-medium cursor-pointer transition-all ${
              isPinned
                ? "bg-[#38BDF8] text-[#04070B] border-transparent"
                : "bg-[#04070B]/70 hover:bg-[#04070B]/90 text-white border-white/15 opacity-90 lg:opacity-0 lg:group-hover:opacity-100"
            }`}
          >
            {isPinned ? (
              <>
                <PinOff size={11} />
                <span>Auto Speaker</span>
              </>
            ) : (
              <Pin size={11} />
            )}
          </button>
        )}
      </div>

      {reactionEmoji && (
        <div
          key={`${reactionEmoji}-${reactionTs || ""}`}
          className="absolute inset-0 flex items-center justify-center pointer-events-none z-20"
        >
          <span className="text-5xl sm:text-6xl drop-shadow-2xl animate-bounce">
            {reactionEmoji}
          </span>
        </div>
      )}

      {/* Bottom Nameplate & Mic Status Pill */}
      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none z-10">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#04070B]/75 backdrop-blur-md border border-white/15 text-white max-w-full shadow">
          <span className="text-xs font-medium truncate">
            {name}
            {isLocal ? " (You)" : ""}
          </span>
          {isHost && (
            <span className="inline-flex items-center gap-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-[#7DD3FC] shrink-0">
              <Crown size={10} />
              Host
            </span>
          )}
        </div>

        <div
          className={`w-7 h-7 rounded-full backdrop-blur-md border flex items-center justify-center shrink-0 ${
            isMuted
              ? "bg-rose-500/85 border-rose-400/50 text-white"
              : "bg-[#04070B]/70 border-white/15 text-emerald-400"
          }`}
          title={isMuted ? "Muted" : "Microphone active"}
        >
          {isMuted ? <MicOff size={12} /> : <Mic size={12} />}
        </div>
      </div>
    </div>
  );
}
