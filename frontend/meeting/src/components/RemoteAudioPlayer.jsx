import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { buildAudioTrackSignature, extractLiveAudioTracks } from "../hooks/webrtcHelpers";

const PeerAudioElement = memo(function PeerAudioElement({
  peerId,
  stream,
  trackVersion,
  onAutoplayBlocked,
  onAutoplayRecovered,
}) {
  const audioRef = useRef(null);
  const trackSigRef = useRef("");
  const abortRetryRef = useRef(null);

  const attemptPlay = useCallback(
    (el) => {
      if (!el || !el.srcObject) return;
      el.muted = false;
      el.volume = 1;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(() => {
            onAutoplayRecovered(peerId);
          })
          .catch((err) => {
            if (err?.name === "NotAllowedError") {
              onAutoplayBlocked(peerId);
            } else if (err?.name === "AbortError") {
              // Retry once after back-to-back track additions settle
              if (abortRetryRef.current) clearTimeout(abortRetryRef.current);
              abortRetryRef.current = setTimeout(() => {
                abortRetryRef.current = null;
                if (audioRef.current && audioRef.current.srcObject && audioRef.current.paused) {
                  audioRef.current.play().then(() => onAutoplayRecovered(peerId)).catch((retryErr) => {
                    if (retryErr?.name === "NotAllowedError") onAutoplayBlocked(peerId);
                  });
                }
              }, 120);
            } else {
              console.warn(`[Audio] Remote playback paused for ${peerId}:`, err?.name || err);
            }
          });
      }
    },
    [peerId, onAutoplayBlocked, onAutoplayRecovered],
  );

  const syncAndPlay = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;

    const liveAudioTracks = extractLiveAudioTracks(stream);
    if (liveAudioTracks.length === 0) {
      if (el.srcObject) el.srcObject = null;
      trackSigRef.current = "";
      onAutoplayRecovered(peerId);
      return;
    }

    const nextSig = buildAudioTrackSignature(stream);
    let reboundStream = false;
    if (nextSig !== trackSigRef.current || !el.srcObject) {
      // Assign a fresh MediaStream whenever the live audio track set changes so
      // Chromium and WebKit reliably attach and decode newly negotiated tracks.
      el.srcObject = new MediaStream(liveAudioTracks);
      trackSigRef.current = nextSig;
      reboundStream = true;
    }

    if (reboundStream || el.paused || el.muted || el.volume !== 1) {
      attemptPlay(el);
    }
  }, [peerId, stream, attemptPlay, onAutoplayRecovered]);

  useEffect(() => {
    syncAndPlay();
    if (!stream) return undefined;

    const trackCleanups = [];
    const bindTrack = (track) => {
      if (track.kind !== "audio") return;
      const onChange = () => syncAndPlay();
      track.addEventListener("unmute", onChange);
      track.addEventListener("ended", onChange);
      trackCleanups.push(() => {
        track.removeEventListener("unmute", onChange);
        track.removeEventListener("ended", onChange);
      });
    };

    stream.getAudioTracks().forEach(bindTrack);

    const handleAddTrack = (e) => {
      if (e.track?.kind === "audio") bindTrack(e.track);
      syncAndPlay();
    };
    const handleRemoveTrack = (e) => {
      if (e.track?.kind === "audio") syncAndPlay();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") syncAndPlay();
    };

    stream.addEventListener("addtrack", handleAddTrack);
    stream.addEventListener("removetrack", handleRemoveTrack);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      trackCleanups.forEach((fn) => fn());
      stream.removeEventListener("addtrack", handleAddTrack);
      stream.removeEventListener("removetrack", handleRemoveTrack);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [stream, trackVersion, syncAndPlay]);

  useEffect(() => {
    const audioEl = audioRef.current;
    return () => {
      if (abortRetryRef.current) clearTimeout(abortRetryRef.current);
      if (audioEl) audioEl.srcObject = null;
      trackSigRef.current = "";
    };
  }, []);

  return <audio ref={audioRef} autoPlay playsInline data-remote-audio={peerId} />;
});

/**
 * Always-mounted remote peer audio renderer decoupled from VideoGrid visibility,
 * layout switches, Collaboration iframe, Rewind view, and Inclusive Mode panels.
 * Uses visually-hidden positioning (never `display: none`) so browsers keep active
 * decoding scheduled reliably across all participants.
 */
const RemoteAudioPlayer = memo(function RemoteAudioPlayer({ peers }) {
  const [blockedPeers, setBlockedPeers] = useState({});
  const containerRef = useRef(null);

  const handleBlocked = useCallback((peerId) => {
    setBlockedPeers((prev) => (prev[peerId] ? prev : { ...prev, [peerId]: true }));
  }, []);

  const handleRecovered = useCallback((peerId) => {
    setBlockedPeers((prev) => {
      if (!prev[peerId]) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const retryAllAudio = useCallback(() => {
    const nodes = containerRef.current?.querySelectorAll("audio") || [];
    nodes.forEach((el) => {
      if (!el.srcObject) return;
      el.muted = false;
      el.volume = 1;
      const peerId = el.getAttribute("data-remote-audio");
      const p = el.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          if (peerId) handleRecovered(peerId);
        }).catch((err) => {
          if (err?.name === "NotAllowedError" && peerId) {
            handleBlocked(peerId);
          }
        });
      }
    });
  }, [handleRecovered, handleBlocked]);

  const hasBlockedAudio = Object.keys(blockedPeers).length > 0;

  useEffect(() => {
    if (!hasBlockedAudio) return undefined;
    const onGesture = () => retryAllAudio();
    window.addEventListener("pointerdown", onGesture, true);
    window.addEventListener("keydown", onGesture, true);
    return () => {
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
    };
  }, [hasBlockedAudio, retryAllAudio]);

  return (
    <div ref={containerRef} className="contents">
      <div
        className="fixed w-px h-px opacity-0 pointer-events-none overflow-hidden -left-full top-0"
        aria-hidden="true"
      >
        {Object.entries(peers).map(([peerId, peerData]) => (
          <PeerAudioElement
            key={peerId}
            peerId={peerId}
            stream={peerData?.stream || null}
            trackVersion={peerData?.trackVersion || 0}
            onAutoplayBlocked={handleBlocked}
            onAutoplayRecovered={handleRecovered}
          />
        ))}
      </div>

      {hasBlockedAudio && (
        <button
          type="button"
          onClick={retryAllAudio}
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold shadow-lg cursor-pointer transition-colors border"
          style={{
            background: "var(--cv-accent)",
            color: "var(--cv-accent-contrast)",
            borderColor: "var(--cv-border-strong)",
          }}
        >
          <Volume2 size={14} />
          Enable Meeting Audio
        </button>
      )}
    </div>
  );
});

export default RemoteAudioPlayer;
