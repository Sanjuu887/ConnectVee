import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { extractLiveAudioTracks } from "../hooks/webrtcHelpers";

function PeerAudioElement({ peerId, stream, trackVersion, onAutoplayBlocked, onAutoplayRecovered }) {
  const audioRef = useRef(null);
  const audioStreamRef = useRef(null);

  const syncAndPlay = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;

    const liveAudioTracks = extractLiveAudioTracks(stream);
    if (liveAudioTracks.length === 0) {
      el.srcObject = null;
      audioStreamRef.current = null;
      onAutoplayRecovered(peerId);
      return;
    }

    let audioStream = audioStreamRef.current;
    if (!audioStream) {
      audioStream = new MediaStream();
      audioStreamRef.current = audioStream;
    }

    const desiredIds = new Set(liveAudioTracks.map((t) => t.id));
    for (const existing of audioStream.getAudioTracks()) {
      if (!desiredIds.has(existing.id)) {
        audioStream.removeTrack(existing);
      }
    }
    const existingIds = new Set(audioStream.getAudioTracks().map((t) => t.id));
    for (const track of liveAudioTracks) {
      if (!existingIds.has(track.id)) {
        audioStream.addTrack(track);
      }
    }

    if (el.srcObject !== audioStream) {
      el.srcObject = audioStream;
    }
    el.muted = false;
    el.volume = 1;

    const playPromise = el.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => onAutoplayRecovered(peerId))
        .catch((err) => {
          if (err?.name === "NotAllowedError") {
            onAutoplayBlocked(peerId);
          } else {
            console.debug(`[Audio] Remote playback paused for ${peerId}:`, err?.name || err);
          }
        });
    }
  }, [peerId, stream, onAutoplayBlocked, onAutoplayRecovered]);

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

    stream.addEventListener("addtrack", handleAddTrack);
    stream.addEventListener("removetrack", handleRemoveTrack);

    return () => {
      trackCleanups.forEach((fn) => fn());
      stream.removeEventListener("addtrack", handleAddTrack);
      stream.removeEventListener("removetrack", handleRemoveTrack);
    };
  }, [stream, trackVersion, syncAndPlay]);

  useEffect(() => {
    const audioEl = audioRef.current;
    return () => {
      if (audioEl) audioEl.srcObject = null;
      audioStreamRef.current = null;
    };
  }, []);

  return <audio ref={audioRef} autoPlay playsInline data-remote-audio={peerId} />;
}

/**
 * Always-mounted remote peer audio renderer decoupled from VideoGrid visibility,
 * layout switches, Collaboration iframe, Rewind view, and Inclusive Mode panels.
 */
export default function RemoteAudioPlayer({ peers }) {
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
      el.play()
        .then(() => {
          if (peerId) handleRecovered(peerId);
        })
        .catch(() => {});
    });
  }, [handleRecovered]);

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
      <div className="hidden" aria-hidden="true">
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
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold shadow-lg cursor-pointer transition-colors"
        >
          <Volume2 size={14} />
          Enable Meeting Audio
        </button>
      )}
    </div>
  );
}
