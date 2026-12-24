// Pure WebRTC helper utilities kept free of React/DOM state for unit testing.

/**
 * Decide how to handle an incoming SDP offer relative to an existing RTCPeerConnection.
 * Returns:
 * - "create": no active (non-closed) PC exists; create a new answerer PC.
 * - "ignore": glare collision where local peer is impolite (keeps our pending offer).
 * - "rollback": glare collision where local peer is polite (roll back local offer and accept theirs).
 * - "reuse": active stable PC exists (renegotiation); reuse it without discarding ICE candidates.
 */
export function decideOfferAction(localPeerId, remotePeerId, existingPC) {
  if (!existingPC || existingPC.signalingState === "closed") {
    return "create";
  }
  if (existingPC.signalingState === "have-local-offer") {
    const weArePolite = String(localPeerId || "").localeCompare(String(remotePeerId || "")) < 0;
    return weArePolite ? "rollback" : "ignore";
  }
  return "reuse";
}

/**
 * Merge an incoming MediaStreamTrack into a canonical per-peer MediaStream
 * without duplicating track IDs or dropping tracks of the other media kind.
 */
export function mergePeerTrack(existingStream, track, createStream = () => new MediaStream()) {
  const stream = existingStream || createStream();
  if (!track) return stream;
  const alreadyPresent = stream.getTracks().some((t) => t.id === track.id);
  if (!alreadyPresent) {
    stream.addTrack(track);
  }
  return stream;
}

/**
 * Return unique live audio tracks from a peer MediaStream.
 */
export function extractLiveAudioTracks(stream) {
  if (!stream || typeof stream.getAudioTracks !== "function") return [];
  const seen = new Set();
  const tracks = [];
  for (const track of stream.getAudioTracks()) {
    if (track && track.readyState !== "ended" && !seen.has(track.id)) {
      seen.add(track.id);
      tracks.push(track);
    }
  }
  return tracks;
}

/**
 * Deterministic signature of a peer's live audio track IDs so audio elements
 * only rebind srcObject when the actual track set changes.
 */
export function buildAudioTrackSignature(stream) {
  const ids = extractLiveAudioTracks(stream)
    .map((t) => String(t.id))
    .sort();
  return ids.join("|");
}

/**
 * Determine whether binding a local track to a transceiver requires SDP
 * renegotiation so the remote peer actually receives the track.
 */
export function shouldTriggerAudioRenegotiation(transceiver, track) {
  if (!track) return false;
  if (!transceiver) return true;
  return transceiver.direction === "recvonly" || transceiver.direction === "inactive";
}

/**
 * Extract inbound audio RTP counters from an RTCStatsReport for diagnostics.
 */
export function extractInboundAudioStats(statsReport) {
  let audioPacketsReceived = 0;
  let audioBytesReceived = 0;
  let audioPacketsLost = 0;
  let jitterMs = null;

  if (statsReport && typeof statsReport.forEach === "function") {
    statsReport.forEach((report) => {
      if (report.type === "inbound-rtp" && report.kind === "audio") {
        audioPacketsReceived += Number(report.packetsReceived || 0);
        audioBytesReceived += Number(report.bytesReceived || 0);
        audioPacketsLost += Number(report.packetsLost || 0);
        if (typeof report.jitter === "number") {
          jitterMs = report.jitter * 1000;
        }
      }
    });
  }

  return { audioPacketsReceived, audioBytesReceived, audioPacketsLost, jitterMs };
}

/**
 * Check whether a remote peer's video should be shown on screen.
 * Allows either an unmuted live enabled track or a live enabled track with a decoded video frame.
 */
export function isRemoteVideoLive(stream, hasDecodedFrame = false) {
  if (!stream || typeof stream.getVideoTracks !== "function") return false;
  const videoTracks = stream.getVideoTracks();
  return videoTracks.some(
    (t) => t && t.enabled && t.readyState === "live" && (!t.muted || Boolean(hasDecodedFrame)),
  );
}

export const DEFAULT_ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

/**
 * Parse an optional JSON array of RTCIceServer entries (e.g., from VITE_ICE_SERVERS)
 * so production deployments can supply TURN relays without editing code.
 * Falls back safely to default Google STUN servers if empty or invalid.
 */
export function parseIceServers(rawValue) {
  if (!rawValue || typeof rawValue !== "string") return DEFAULT_ICE_SERVERS;
  try {
    const parsed = JSON.parse(rawValue);
    if (!Array.isArray(parsed)) return DEFAULT_ICE_SERVERS;
    const valid = parsed.filter((entry) => {
      if (!entry || typeof entry !== "object") return false;
      const urls = entry.urls;
      const hasUrl =
        (typeof urls === "string" && /^(stun|stuns|turn|turns):/i.test(urls.trim())) ||
        (Array.isArray(urls) &&
          urls.length > 0 &&
          urls.every((u) => typeof u === "string" && /^(stun|stuns|turn|turns):/i.test(u.trim())));
      return hasUrl;
    });
    return valid.length > 0 ? valid : DEFAULT_ICE_SERVERS;
  } catch {
    return DEFAULT_ICE_SERVERS;
  }
}

/**
 * Default browser microphone capture constraints favoring intelligible, low-latency voice.
 */
export function buildAudioCaptureConstraints(deviceId = "") {
  const base = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };
  if (deviceId) {
    return { ...base, deviceId: { exact: deviceId } };
  }
  return base;
}

/**
 * Tune the Opus fmtp line in an SDP string for resilient, low-bitrate conversational audio:
 * - useinbandfec=1: in-band Forward Error Correction against packet loss
 * - usedtx=1: discontinuous transmission during silence (saves bandwidth in multi-peer rooms)
 * - stereo=0: mono voice stream
 * - maxaveragebitrate=32000: crisp voice while keeping 10-peer mesh bandwidth low
 */
export function preferOpusResilientSdp(sdp) {
  if (typeof sdp !== "string" || !sdp.includes("opus/48000")) return sdp;

  const rtpmapMatch = sdp.match(/a=rtpmap:(\d+)\s+opus\/48000(?:\/2)?/i);
  if (!rtpmapMatch) return sdp;
  const pt = rtpmapMatch[1];

  const desiredParams = {
    useinbandfec: "1",
    usedtx: "1",
    stereo: "0",
    maxaveragebitrate: "32000",
  };

  const fmtpRegex = new RegExp(`a=fmtp:${pt}\\s+([^\\r\\n]+)`, "i");
  if (fmtpRegex.test(sdp)) {
    return sdp.replace(fmtpRegex, (_, existingRaw) => {
      const pairs = new Map();
      for (const token of existingRaw.split(";")) {
        const trimmed = token.trim();
        if (!trimmed) continue;
        const eq = trimmed.indexOf("=");
        if (eq > 0) {
          pairs.set(trimmed.slice(0, eq).trim().toLowerCase(), trimmed.slice(eq + 1).trim());
        } else {
          pairs.set(trimmed.toLowerCase(), "");
        }
      }
      for (const [key, value] of Object.entries(desiredParams)) {
        pairs.set(key, value);
      }
      const serialized = Array.from(pairs.entries())
        .map(([k, v]) => (v !== "" ? `${k}=${v}` : k))
        .join(";");
      return `a=fmtp:${pt} ${serialized}`;
    });
  }

  const lineEnding = sdp.includes("\r\n") ? "\r\n" : "\n";
  const paramString = Object.entries(desiredParams)
    .map(([k, v]) => `${k}=${v}`)
    .join(";");
  return sdp.replace(
    new RegExp(`(a=rtpmap:${pt}\\s+opus\\/48000(?:\\/2)?)`, "i"),
    `$1${lineEnding}a=fmtp:${pt} ${paramString}`,
  );
}

/**
 * Classify a peer's network quality from WebRTC stats metrics.
 */
export function classifyNetworkQuality({
  rttMs = null,
  jitterMs = null,
  packetLossPct = null,
  connected = true,
} = {}) {
  if (!connected) return "offline";
  const rtt = typeof rttMs === "number" && Number.isFinite(rttMs) ? rttMs : 0;
  const jitter = typeof jitterMs === "number" && Number.isFinite(jitterMs) ? jitterMs : 0;
  const loss = typeof packetLossPct === "number" && Number.isFinite(packetLossPct) ? packetLossPct : 0;

  if (rtt >= 350 || loss >= 8 || jitter >= 60) return "poor";
  if (rtt >= 150 || loss >= 2 || jitter >= 30) return "fair";
  return "good";
}

/**
 * Choose adaptive outgoing video encoding limits so voice remains intelligible
 * under poor connections and larger mesh rooms (e.g., 5–10 participants).
 */
export function computeVideoEncodingParams({ peerCount = 1, quality = "good" } = {}) {
  const count = Math.max(1, Number(peerCount) || 1);

  if (quality === "poor") {
    return {
      maxBitrate: 90_000,
      maxFramerate: 10,
      scaleResolutionDownBy: 3,
      degradationPreference: "maintain-framerate",
    };
  }
  if (quality === "fair") {
    return {
      maxBitrate: count >= 6 ? 150_000 : 240_000,
      maxFramerate: 15,
      scaleResolutionDownBy: 2,
      degradationPreference: "balanced",
    };
  }
  if (count >= 7) {
    return {
      maxBitrate: 250_000,
      maxFramerate: 15,
      scaleResolutionDownBy: 2,
      degradationPreference: "balanced",
    };
  }
  if (count >= 4) {
    return {
      maxBitrate: 500_000,
      maxFramerate: 24,
      scaleResolutionDownBy: 1.5,
      degradationPreference: "balanced",
    };
  }
  return {
    maxBitrate: 1_200_000,
    maxFramerate: 30,
    scaleResolutionDownBy: 1,
    degradationPreference: "balanced",
  };
}

/**
 * Aggregate per-peer quality objects into one room-level summary (worst-case level).
 */
export function aggregateRoomQuality(perPeer = {}, wsConnected = true) {
  if (!wsConnected) {
    return { level: "offline", rttMs: null, jitterMs: null, packetLossPct: null, bitrateKbps: 0, perPeer: {} };
  }
  const entries = Object.values(perPeer || {});
  if (entries.length === 0) {
    return { level: "good", rttMs: null, jitterMs: null, packetLossPct: null, bitrateKbps: 0, perPeer: {} };
  }

  let worst = "good";
  const rank = { good: 0, fair: 1, poor: 2, offline: 3 };
  let maxRtt = 0;
  let hasRtt = false;
  let maxJitter = 0;
  let hasJitter = false;
  let maxLoss = 0;
  let hasLoss = false;
  let totalBitrate = 0;

  for (const item of entries) {
    if ((rank[item.level] ?? 0) > (rank[worst] ?? 0)) worst = item.level;
    if (typeof item.rttMs === "number") {
      hasRtt = true;
      maxRtt = Math.max(maxRtt, item.rttMs);
    }
    if (typeof item.jitterMs === "number") {
      hasJitter = true;
      maxJitter = Math.max(maxJitter, item.jitterMs);
    }
    if (typeof item.packetLossPct === "number") {
      hasLoss = true;
      maxLoss = Math.max(maxLoss, item.packetLossPct);
    }
    if (typeof item.bitrateKbps === "number") {
      totalBitrate += item.bitrateKbps;
    }
  }

  return {
    level: worst,
    rttMs: hasRtt ? Math.round(maxRtt) : null,
    jitterMs: hasJitter ? Math.round(maxJitter * 10) / 10 : null,
    packetLossPct: hasLoss ? Math.round(maxLoss * 10) / 10 : null,
    bitrateKbps: Math.round(totalBitrate),
    perPeer,
  };
}
