import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ICE_SERVERS,
  aggregateRoomQuality,
  buildAudioCaptureConstraints,
  buildAudioTrackSignature,
  classifyNetworkQuality,
  computeVideoEncodingParams,
  decideOfferAction,
  extractInboundAudioStats,
  extractLiveAudioTracks,
  isRemoteVideoLive,
  mergePeerTrack,
  parseIceServers,
  preferOpusResilientSdp,
  shouldTriggerAudioRenegotiation,
} from "./webrtcHelpers.js";

function fakeStream(initialTracks = []) {
  const tracks = [...initialTracks];
  return {
    getTracks: () => [...tracks],
    getAudioTracks: () => tracks.filter((t) => t.kind === "audio"),
    getVideoTracks: () => tracks.filter((t) => t.kind === "video"),
    addTrack: (t) => tracks.push(t),
  };
}

test("decideOfferAction handles missing, closed, stable reuse, and glare collisions regardless of connectionState", () => {
  assert.equal(decideOfferAction("a", "b", null), "create");
  assert.equal(decideOfferAction("a", "b", { signalingState: "closed" }), "create");

  // Active stable PC is reused even while still connecting (not only when connected)
  assert.equal(
    decideOfferAction("a", "b", { signalingState: "stable", connectionState: "connecting" }),
    "reuse",
  );

  // Glare during initial connecting phase: smaller ID is polite and rolls back; larger ID ignores
  const collidingPC = { signalingState: "have-local-offer", connectionState: "connecting" };
  assert.equal(decideOfferAction("guest-1", "host-2", collidingPC), "rollback");
  assert.equal(decideOfferAction("host-2", "guest-1", collidingPC), "ignore");
});

test("mergePeerTrack keeps audio and video in one canonical stream without duplicates", () => {
  const audio = { id: "a1", kind: "audio", readyState: "live" };
  const video = { id: "v1", kind: "video", readyState: "live" };

  const s1 = mergePeerTrack(null, audio, fakeStream);
  assert.equal(s1.getTracks().length, 1);

  const s2 = mergePeerTrack(s1, video, fakeStream);
  assert.equal(s2, s1);
  assert.equal(s2.getAudioTracks().length, 1);
  assert.equal(s2.getVideoTracks().length, 1);

  // Duplicate track id is ignored
  mergePeerTrack(s2, audio, fakeStream);
  assert.equal(s2.getTracks().length, 2);
});

test("extractLiveAudioTracks excludes ended tracks and deduplicates ids", () => {
  const s = fakeStream([
    { id: "a1", kind: "audio", readyState: "live" },
    { id: "a1", kind: "audio", readyState: "live" },
    { id: "a2", kind: "audio", readyState: "ended" },
    { id: "v1", kind: "video", readyState: "live" },
  ]);

  const result = extractLiveAudioTracks(s);
  assert.deepEqual(
    result.map((t) => t.id),
    ["a1"],
  );
});

test("isRemoteVideoLive accepts unmuted live tracks or decoded frames while rejecting ended/disabled tracks", () => {
  assert.equal(isRemoteVideoLive(null, false), false);
  assert.equal(
    isRemoteVideoLive(fakeStream([{ id: "v1", kind: "video", enabled: true, readyState: "live", muted: false }])),
    true,
  );
  // Newly negotiated track still flagged muted before unmute event, but decoded frame exists
  assert.equal(
    isRemoteVideoLive(fakeStream([{ id: "v1", kind: "video", enabled: true, readyState: "live", muted: true }]), true),
    true,
  );
  // Still muted with no decoded frame stays hidden (avoids black box)
  assert.equal(
    isRemoteVideoLive(fakeStream([{ id: "v1", kind: "video", enabled: true, readyState: "live", muted: true }]), false),
    false,
  );
  // Disabled or ended track is never shown even with stale decoded frame flag
  assert.equal(
    isRemoteVideoLive(fakeStream([{ id: "v1", kind: "video", enabled: false, readyState: "live", muted: false }]), true),
    false,
  );
  assert.equal(
    isRemoteVideoLive(fakeStream([{ id: "v1", kind: "video", enabled: true, readyState: "ended", muted: false }]), true),
    false,
  );
});

test("buildAudioCaptureConstraints enables echoCancellation, noiseSuppression, and autoGainControl", () => {
  assert.deepEqual(buildAudioCaptureConstraints(), {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  });
  assert.deepEqual(buildAudioCaptureConstraints("mic-123"), {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    deviceId: { exact: "mic-123" },
  });
});

test("preferOpusResilientSdp configures in-band FEC, DTX, mono, and capped bitrate on Opus fmtp", () => {
  const sdpWithFmtp = [
    "v=0",
    "m=audio 9 UDP/TLS/RTP/SAVPF 111",
    "a=rtpmap:111 opus/48000/2",
    "a=fmtp:111 minptime=10;useinbandfec=0",
  ].join("\r\n");
  const updated = preferOpusResilientSdp(sdpWithFmtp);
  assert.match(updated, /a=fmtp:111 .*minptime=10/);
  assert.match(updated, /useinbandfec=1/);
  assert.match(updated, /usedtx=1/);
  assert.match(updated, /stereo=0/);
  assert.match(updated, /maxaveragebitrate=32000/);

  const sdpWithoutFmtp = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\n";
  const inserted = preferOpusResilientSdp(sdpWithoutFmtp);
  assert.match(inserted, /a=fmtp:111 useinbandfec=1;usedtx=1;stereo=0;maxaveragebitrate=32000/);

  // Non-Opus SDP left untouched
  assert.equal(preferOpusResilientSdp("v=0\r\na=rtpmap:0 PCMU/8000\r\n"), "v=0\r\na=rtpmap:0 PCMU/8000\r\n");
});

test("classifyNetworkQuality, computeVideoEncodingParams, and aggregateRoomQuality prioritize audio", () => {
  assert.equal(classifyNetworkQuality({ rttMs: 40, jitterMs: 5, packetLossPct: 0 }), "good");
  assert.equal(classifyNetworkQuality({ rttMs: 210, jitterMs: 12, packetLossPct: 1 }), "fair");
  assert.equal(classifyNetworkQuality({ rttMs: 120, jitterMs: 15, packetLossPct: 9.5 }), "poor");
  assert.equal(classifyNetworkQuality({ rttMs: 400, jitterMs: 10, packetLossPct: 0 }), "poor");
  assert.equal(classifyNetworkQuality({ connected: false }), "offline");

  const smallGood = computeVideoEncodingParams({ peerCount: 2, quality: "good" });
  const largeGood = computeVideoEncodingParams({ peerCount: 10, quality: "good" });
  const poorNet = computeVideoEncodingParams({ peerCount: 2, quality: "poor" });
  assert(largeGood.maxBitrate < smallGood.maxBitrate);
  assert(poorNet.maxBitrate < largeGood.maxBitrate);
  assert(poorNet.scaleResolutionDownBy >= 3);
  assert(poorNet.maxFramerate <= 10);

  const agg = aggregateRoomQuality(
    {
      p1: { level: "good", rttMs: 35, jitterMs: 4, packetLossPct: 0.2, bitrateKbps: 300 },
      p2: { level: "poor", rttMs: 410, jitterMs: 42, packetLossPct: 11.4, bitrateKbps: 95 },
    },
    true,
  );
  assert.equal(agg.level, "poor");
  assert.equal(agg.rttMs, 410);
  assert.equal(agg.jitterMs, 42);
  assert.equal(agg.packetLossPct, 11.4);
  assert.equal(agg.bitrateKbps, 395);
  assert.equal(aggregateRoomQuality({}, false).level, "offline");
});

test("parseIceServers validates optional TURN/STUN JSON and falls back cleanly", () => {
  assert.deepEqual(parseIceServers(""), DEFAULT_ICE_SERVERS);
  assert.deepEqual(parseIceServers("not-json"), DEFAULT_ICE_SERVERS);
  assert.deepEqual(parseIceServers(JSON.stringify([{ urls: "http://invalid" }])), DEFAULT_ICE_SERVERS);
  const custom = [
    { urls: "stun:stun.example.com:3478" },
    { urls: ["turn:turn.example.com:3478?transport=udp"], username: "u", credential: "p" },
  ];
  assert.deepEqual(parseIceServers(JSON.stringify(custom)), custom);
});

test("buildAudioTrackSignature stays stable across ordering/duplicates and ignores ended/video tracks", () => {
  const s1 = fakeStream([
    { id: "a2", kind: "audio", readyState: "live" },
    { id: "a1", kind: "audio", readyState: "live" },
    { id: "a1", kind: "audio", readyState: "live" },
    { id: "dead", kind: "audio", readyState: "ended" },
    { id: "v1", kind: "video", readyState: "live" },
  ]);
  const s2 = fakeStream([
    { id: "a1", kind: "audio", readyState: "live" },
    { id: "a2", kind: "audio", readyState: "live" },
  ]);
  assert.equal(buildAudioTrackSignature(s1), "a1|a2");
  assert.equal(buildAudioTrackSignature(s1), buildAudioTrackSignature(s2));
  assert.equal(buildAudioTrackSignature(null), "");
});

test("shouldTriggerAudioRenegotiation requests renegotiation for missing or non-sending transceivers", () => {
  const track = { id: "a1", kind: "audio" };
  assert.equal(shouldTriggerAudioRenegotiation(null, track), true);
  assert.equal(shouldTriggerAudioRenegotiation({ direction: "recvonly" }, track), true);
  assert.equal(shouldTriggerAudioRenegotiation({ direction: "inactive" }, track), true);
  assert.equal(shouldTriggerAudioRenegotiation({ direction: "sendrecv" }, track), false);
  assert.equal(shouldTriggerAudioRenegotiation({ direction: "sendonly" }, track), false);
  assert.equal(shouldTriggerAudioRenegotiation({ direction: "recvonly" }, null), false);
});

test("extractInboundAudioStats sums audio RTP packets, bytes, loss, and jitter across reports", () => {
  const stats = [
    { type: "inbound-rtp", kind: "video", packetsReceived: 999, bytesReceived: 99999 },
    { type: "inbound-rtp", kind: "audio", packetsReceived: 120, bytesReceived: 18400, packetsLost: 2, jitter: 0.015 },
    { type: "inbound-rtp", kind: "audio", packetsReceived: 30, bytesReceived: 4200, packetsLost: 1, jitter: 0.02 },
  ];
  const res = extractInboundAudioStats(stats);
  assert.equal(res.audioPacketsReceived, 150);
  assert.equal(res.audioBytesReceived, 22600);
  assert.equal(res.audioPacketsLost, 3);
  assert.equal(res.jitterMs, 20);
  assert.deepEqual(extractInboundAudioStats(null), {
    audioPacketsReceived: 0,
    audioBytesReceived: 0,
    audioPacketsLost: 0,
    jitterMs: null,
  });
});
