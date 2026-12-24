import { memo, useEffect, useMemo, useRef, useState } from "react";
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
  WifiOff,
  LayoutGrid,
  UserSquare2,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { isRemoteVideoLive } from "../hooks/webrtcHelpers";
import {
  deduplicateParticipants,
  getEqualGridLayout,
  paginateParticipants,
  resolveGridMode,
} from "./videoGridLayout";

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
    }, 1500);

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

const VideoGrid = memo(function VideoGrid({
  participants: rawParticipants,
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
  peerQuality = {},
}) {
  const participants = useMemo(() => deduplicateParticipants(rawParticipants), [rawParticipants]);
  const [lastActiveId, setLastActiveId] = useState(null);
  const [preferredLayout, setPreferredLayout] = useState("auto"); // "auto" | "speaker"
  const [gridPage, setGridPage] = useState(0);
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

  const gridMode = resolveGridMode({
    participantCount: participants.length,
    preferredLayout,
    hasPinned: Boolean(pinnedParticipant),
    hasScreenShare: Boolean(sharingParticipant),
  });
  const useStageStripLayout = gridMode === "stage-strip";
  const pageData = useMemo(
    () => paginateParticipants(participants, gridPage),
    [participants, gridPage],
  );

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
      if (!useStageStripLayout && participants.length >= 2) {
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
        const gap = parseFloat(getComputedStyle(sectionEl).columnGap || getComputedStyle(sectionEl).gap) || 12;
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

  const resolveConnectionBadge = (p) => {
    if (p.isLocal) return null;
    const pq = peerQuality[p.id];
    if (!pq) return null;
    if (pq.connectionState === "connecting" || pq.iceConnectionState === "checking") {
      return "connecting";
    }
    if (pq.iceConnectionState === "disconnected" || pq.connectionState === "disconnected" || pq.connectionState === "failed") {
      return "reconnecting";
    }
    if (pq.level === "poor" || pq.level === "offline") return "weak";
    return null;
  };

  const renderLayoutSwitcher = () => {
    if (participants.length < 2) return null;
    const showSpeakerActive = useStageStripLayout && !sharingParticipant && !pinnedParticipant;
    return (
      <div
        role="group"
        aria-label="Meeting layout"
        className="absolute top-2.5 right-3 z-30 inline-flex items-center p-0.5 rounded-lg border"
        style={{ background: "var(--cv-bg-elevated)", borderColor: "var(--cv-border)" }}
      >
        <button
          type="button"
          onClick={() => {
            setPreferredLayout("auto");
            if (pinnedParticipant) onPinParticipant?.(null);
          }}
          aria-pressed={!showSpeakerActive && !pinnedParticipant}
          title="Equal grid layout"
          className="inline-flex items-center gap-1 h-6 px-2 rounded-md text-[10.5px] font-medium cursor-pointer"
          style={
            !showSpeakerActive && !pinnedParticipant
              ? { background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }
              : { color: "var(--cv-text-muted)" }
          }
        >
          <LayoutGrid size={11} />
          <span className="hidden sm:inline">Grid</span>
        </button>
        <button
          type="button"
          onClick={() => setPreferredLayout("speaker")}
          aria-pressed={showSpeakerActive}
          title="Active speaker focus layout"
          className="inline-flex items-center gap-1 h-6 px-2 rounded-md text-[10.5px] font-medium cursor-pointer"
          style={
            showSpeakerActive
              ? { background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }
              : { color: "var(--cv-text-muted)" }
          }
        >
          <UserSquare2 size={11} />
          <span className="hidden sm:inline">Speaker</span>
        </button>
      </div>
    );
  };

  // Equal balanced grid for 2–9+ participants (paginated at 9 per page)
  if (!useStageStripLayout && participants.length >= 2) {
    const count = pageData.items.length;
    const { colsClass: gridCols, maxTileHeightClass: maxTileHeight } = getEqualGridLayout(count);

    return (
      <section
        aria-label="Meeting Stage"
        data-grid-count={participants.length}
        data-grid-mode="equal"
        data-grid-page={pageData.page + 1}
        className="relative flex-1 flex flex-col items-center justify-center p-3 sm:p-4 overflow-y-auto md:overflow-hidden min-h-0 w-full"
      >
        {renderLayoutSwitcher()}
        <div ref={equalGridRef} className={`grid ${gridCols} gap-3 w-full my-auto`}>
          {pageData.items.map((p) => {
            const pSpeaking = Boolean(speakingPeers[p.id] || (p.isLocal && speakingPeers.host));
            const pPinned = pinnedId === p.id;
            const pSharing = Boolean((p.isLocal && isScreenSharing) || p.isScreenSharing);
            const pExcluded = resolveRecordingExcluded(p);
            const uid = p.isLocal && localPeerId ? localPeerId : p.id;
            const connBadge = resolveConnectionBadge(p);
            return (
              <div
                key={p.id}
                data-participant-id={uid}
                data-recording-excluded={pExcluded ? "true" : undefined}
                data-screen-share={pSharing ? "true" : undefined}
                className={`relative w-full aspect-video rounded-xl overflow-hidden border transition-colors duration-200 group ${maxTileHeight}`}
                style={{
                  background: "var(--cv-tile-bg)",
                  borderColor: pSpeaking ? "var(--cv-accent)" : "var(--cv-border)",
                  boxShadow: pSpeaking ? "inset 0 0 0 1px var(--cv-accent)" : "none",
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
                  connectionIssue={connBadge === "weak"}
                  connectionStateBadge={connBadge === "connecting" || connBadge === "reconnecting" ? connBadge : null}
                  onTogglePin={() => onPinParticipant?.(pPinned ? null : p.id)}
                />
              </div>
            );
          })}
        </div>

        {pageData.hasPagination && (
          <nav
            aria-label="Participant pages"
            className="mt-2 shrink-0 inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-[11px]"
            style={{ background: "var(--cv-bg-elevated)", borderColor: "var(--cv-border)", color: "var(--cv-text-muted)" }}
          >
            <button
              type="button"
              onClick={() => setGridPage((p) => Math.max(0, p - 1))}
              disabled={pageData.page === 0}
              aria-label="Previous participants page"
              className="p-0.5 rounded hover:bg-[var(--cv-surface-hover)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="cv-mono tabular-nums">
              {pageData.page + 1} / {pageData.totalPages}
            </span>
            <button
              type="button"
              onClick={() => setGridPage((p) => Math.min(pageData.totalPages - 1, p + 1))}
              disabled={pageData.page >= pageData.totalPages - 1}
              aria-label="Next participants page"
              className="p-0.5 rounded hover:bg-[var(--cv-surface-hover)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronRight size={14} />
            </button>
          </nav>
        )}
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
  const mainConnBadge = resolveConnectionBadge(mainParticipant);

  return (
    <section
      ref={stageSectionRef}
      aria-label="Meeting Stage"
      data-grid-count={participants.length}
      data-grid-mode={isSolo ? "solo" : "stage-strip"}
      className="relative flex-1 flex flex-col lg:flex-row items-center justify-center gap-3 p-3 sm:p-4 overflow-hidden min-h-0 w-full"
    >
      {renderLayoutSwitcher()}
      {/* Main Active Speaker / Pinned / Screen Share / Solo Stage */}
      <div className="flex-1 w-full h-full min-w-0 min-h-0 flex items-center justify-center">
        <div
          ref={stageTileRef}
          data-participant-id={mainUid}
          data-recording-excluded={isMainExcluded ? "true" : undefined}
          data-screen-share={isMainSharing ? "true" : undefined}
          className={`relative w-full aspect-video rounded-xl overflow-hidden border transition-colors duration-200 group ${
            isSolo
              ? "max-w-[min(860px,100%)] max-h-[min(560px,calc(100%-4px))]"
              : "max-w-[min(1140px,100%)] max-h-[calc(100%-4px)]"
          }`}
          style={{
            background: "var(--cv-tile-bg)",
            borderColor: isMainSpeaking ? "var(--cv-accent)" : "var(--cv-border)",
            boxShadow: isMainSpeaking ? "inset 0 0 0 1px var(--cv-accent)" : "none",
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
            isSolo={isSolo}
            isPinned={isMainPinned}
            isSharing={isMainSharing}
            showPinControl={participants.length > 1}
            recordingExcluded={recordingActive && isMainExcluded}
            connectionIssue={mainConnBadge === "weak"}
            connectionStateBadge={mainConnBadge === "connecting" || mainConnBadge === "reconnecting" ? mainConnBadge : null}
            onTogglePin={() => onPinParticipant?.(isMainPinned ? null : mainParticipant.id)}
          />
        </div>
      </div>

      {/* Side strip on desktop / horizontal strip on mobile & tablet */}
      {stripParticipants.length > 0 && (
        <aside
          ref={stripRef}
          aria-label="Other participants"
          className="shrink-0 flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto pb-1 lg:pb-0 lg:pr-0.5 lg:w-[228px] xl:w-[248px] w-full lg:h-full max-h-[126px] lg:max-h-full justify-start"
        >
          {stripParticipants.map((p) => {
            const pSpeaking = Boolean(speakingPeers[p.id] || (p.isLocal && speakingPeers.host));
            const pPinned = pinnedId === p.id;
            const pSharing = Boolean((p.isLocal && isScreenSharing) || p.isScreenSharing);
            const pUid = p.isLocal && localPeerId ? localPeerId : p.id;
            const pExcluded = resolveRecordingExcluded(p);
            const connBadge = resolveConnectionBadge(p);
            return (
              <div
                key={p.id}
                data-participant-id={pUid}
                data-recording-excluded={pExcluded ? "true" : undefined}
                data-screen-share={pSharing ? "true" : undefined}
                className="relative shrink-0 w-[176px] sm:w-[200px] lg:w-full aspect-video rounded-xl overflow-hidden border transition-colors duration-200 group"
                style={{
                  background: "var(--cv-tile-bg)",
                  borderColor: pSpeaking ? "var(--cv-accent)" : "var(--cv-border)",
                  boxShadow: pSpeaking ? "inset 0 0 0 1px var(--cv-accent)" : "none",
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
                  connectionIssue={connBadge === "weak"}
                  connectionStateBadge={connBadge === "connecting" || connBadge === "reconnecting" ? connBadge : null}
                  onTogglePin={() => onPinParticipant?.(pPinned ? null : p.id)}
                />
              </div>
            );
          })}
        </aside>
      )}
    </section>
  );
});

const AVATAR_TONES = [
  "#0F766E",
  "#1D4ED8",
  "#334155",
  "#0E7490",
  "#475569",
];

const VideoTile = memo(function VideoTile({
  participant,
  videoRef,
  isCameraOn,
  isMuted,
  reactionEmoji,
  reactionTs,
  isSpeaking,
  isMainStage = false,
  isSolo = false,
  isPinned = false,
  isSharing = false,
  showPinControl = false,
  recordingExcluded = false,
  connectionIssue = false,
  connectionStateBadge = null,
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
  const colorIdx = (name || "").split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % AVATAR_TONES.length;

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
            background: isSharing ? "#0B0D10" : undefined,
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
            background: isSharing ? "#0B0D10" : undefined,
          }}
        />
      )}

      {!showVideo && (
        <div className="flex flex-col items-center justify-center gap-3 px-6 text-center">
          <div
            className={`${
              isSolo
                ? "w-24 h-24 text-2xl"
                : isMainStage
                  ? "w-20 h-20 text-xl"
                  : "w-12 h-12 text-sm"
            } rounded-full flex items-center justify-center font-semibold text-white ring-1 ring-white/10`}
            style={{ background: AVATAR_TONES[colorIdx] }}
          >
            {initials || name?.charAt(0)?.toUpperCase() || "U"}
          </div>
          {isMainStage && (
            <div className="space-y-1">
              <p className="text-sm font-medium" style={{ color: "var(--cv-text)" }}>
                {name}{isLocal ? " (You)" : ""}
              </p>
              <p className="inline-flex items-center gap-1.5 text-xs" style={{ color: "var(--cv-text-muted)" }}>
                <VideoOff size={12} />
                <span>{isSolo ? "Camera is off · Waiting for others to join" : "Camera is off"}</span>
              </p>
            </div>
          )}
        </div>
      )}

      {/* Subtle bottom scrim when video is visible for clean nameplate legibility */}
      {showVideo && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-16 pointer-events-none"
          style={{ background: "linear-gradient(to top, rgba(0,0,0,0.62), rgba(0,0,0,0))" }}
        />
      )}

      {/* Top Left Status Badges (only when meaningful) */}
      <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5 z-10 pointer-events-none">
        {isSharing && (
          <span
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10.5px] font-medium text-white"
            style={{ background: "rgba(13, 148, 136, 0.9)" }}
          >
            <MonitorUp size={11} />
            Presenting
          </span>
        )}
        {isSpeaking && !isSharing && (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/65 text-[10px] font-medium text-teal-300"
          >
            <Volume2 size={10} />
            Speaking
          </span>
        )}
        {inclusiveMode && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/60 text-teal-300 text-[10px] font-medium">
            <Accessibility size={10} />
            Inclusive
          </span>
        )}
        {recordingExcluded && (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-black/65 text-amber-300 text-[10px] font-medium">
            Not recorded
          </span>
        )}
        {connectionStateBadge && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/75 text-sky-300 text-[10px] font-medium">
            <Loader2 size={10} className="animate-spin" />
            {connectionStateBadge === "connecting" ? "Connecting" : "Reconnecting"}
          </span>
        )}
        {!connectionStateBadge && connectionIssue && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/70 text-amber-300 text-[10px] font-medium">
            <WifiOff size={10} />
            Weak connection
          </span>
        )}
      </div>

      {/* Top Right Controls */}
      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 z-20">
        {isLocal && showVideo && !isSharing && isMainStage && (
          <button
            type="button"
            onClick={() => setMirror((m) => !m)}
            title="Flip camera mirror"
            className="px-2 py-1 rounded-md bg-black/60 hover:bg-black/80 text-white text-[10.5px] font-medium cursor-pointer"
          >
            Mirror
          </button>
        )}

        {showPinControl && (
          <button
            type="button"
            onClick={onTogglePin}
            aria-label={isPinned ? "Return to automatic speaker" : `Pin ${name} to stage`}
            title={isPinned ? "Unpin" : "Pin to stage"}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-medium cursor-pointer transition-opacity ${
              isPinned
                ? "text-white"
                : "bg-black/60 hover:bg-black/80 text-white opacity-90 lg:opacity-0 lg:group-hover:opacity-100"
            }`}
            style={isPinned ? { background: "var(--cv-accent)" } : undefined}
          >
            {isPinned ? (
              <>
                <PinOff size={11} />
                <span>Unpin</span>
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
          <span className="text-5xl sm:text-6xl drop-shadow-lg">{reactionEmoji}</span>
        </div>
      )}

      {/* Bottom Nameplate & Mic Status */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none z-10">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/55 text-white max-w-[82%]">
          <span className="text-xs font-medium truncate">
            {name}
            {isLocal ? " (You)" : ""}
          </span>
          {isHost && (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-teal-300 shrink-0">
              <Crown size={10} />
              Host
            </span>
          )}
        </div>

        <div
          className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
            isMuted ? "bg-red-500/85 text-white" : "bg-black/55 text-emerald-400"
          }`}
          title={isMuted ? "Muted" : "Microphone active"}
        >
          {isMuted ? <MicOff size={12} /> : <Mic size={12} />}
        </div>
      </div>
    </div>
  );
});

export default VideoGrid;
