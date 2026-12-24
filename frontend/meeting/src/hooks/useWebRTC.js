import { useRef, useState, useCallback, useEffect } from "react";
import { BACKEND_WS_URL } from "../config/networkConfig";
import { getRoomTicket } from "../features/identity/roomSession";
import {
  aggregateRoomQuality,
  classifyNetworkQuality,
  computeVideoEncodingParams,
  decideOfferAction,
  extractInboundAudioStats,
  mergePeerTrack,
  parseIceServers,
  preferOpusResilientSdp,
  shouldTriggerAudioRenegotiation,
} from "./webrtcHelpers";

const ICE_SERVERS = parseIceServers(import.meta.env.VITE_ICE_SERVERS);

export default function useWebRTC({
  roomId,
  userName,
  getLocalStream,
  onMessage,
}) {
  const [peers, setPeers] = useState({});
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [networkQuality, setNetworkQuality] = useState({
    level: "good",
    rttMs: null,
    jitterMs: null,
    packetLossPct: null,
    bitrateKbps: 0,
    perPeer: {},
  });
  const [roomInfo, setRoomInfo] = useState(null);

  const wsRef = useRef(null);
  const reconnectTimer = useRef(null);
  const connectionAttempt = useRef(0);
  const reconnectDelay = useRef(500);
  const peerConnectionsRef = useRef({});
  const peerStreamsRef = useRef({});
  const iceQueueRef = useRef({});
  const joinFallbackTimersRef = useRef({});
  const retryTimersRef = useRef({});
  const iceRestartTimersRef = useRef({});
  const makingOfferRef = useRef({});
  const initialOfferPendingRef = useRef({});
  const prevStatsRef = useRef({});
  const userIdRef = useRef(userName || `user-${Date.now()}`);

  const getLocalStreamRef = useRef(getLocalStream);
  const onMessageRef = useRef(onMessage);

  useEffect(() => {
    getLocalStreamRef.current = getLocalStream;
  }, [getLocalStream]);
  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  // Helper: check if a pc is still the active one for that peer
  const isCurrentPC = (peerId, pc) => peerConnectionsRef.current[peerId] === pc;

  // Helper: wait for local stream to be set (up to 3s).
  // Returns the stream even if it has 0 tracks (devices off is valid).
  const waitForStream = async () => {
    let stream = getLocalStreamRef.current?.();
    if (stream) return stream;
    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 200));
      stream = getLocalStreamRef.current?.();
      if (stream) return stream;
    }
    return null;
  };

  // Helper: add local tracks to existing transceivers via replaceTrack.
  // Awaited before createOffer/createAnswer so SDP reflects bound tracks immediately.
  const setTracksOnTransceivers = async (pc, stream) => {
    if (!stream || pc.signalingState === "closed") return;
    const transceivers = pc.getTransceivers();
    const pending = [];
    for (const track of stream.getTracks()) {
      const t =
        transceivers.find(
          (tr) => tr.receiver?.track?.kind === track.kind && !tr.sender.track,
        ) ||
        transceivers.find((tr) => tr.receiver?.track?.kind === track.kind);
      if (t) {
        if (t.direction === "recvonly" || t.direction === "inactive") {
          t.direction = "sendrecv";
        }
        pending.push(t.sender.replaceTrack(track).catch(console.error));
      } else {
        pc.addTrack(track, stream);
      }
    }
    if (pending.length > 0) {
      await Promise.all(pending);
    }
  };

  const clearPeerTimers = (peerId) => {
    if (joinFallbackTimersRef.current[peerId]) {
      clearTimeout(joinFallbackTimersRef.current[peerId]);
      delete joinFallbackTimersRef.current[peerId];
    }
    if (retryTimersRef.current[peerId]) {
      clearTimeout(retryTimersRef.current[peerId]);
      delete retryTimersRef.current[peerId];
    }
    if (iceRestartTimersRef.current[peerId]) {
      clearTimeout(iceRestartTimersRef.current[peerId]);
      delete iceRestartTimersRef.current[peerId];
    }
  };

  const removePeer = (peerId) => {
    clearPeerTimers(peerId);
    const pc = peerConnectionsRef.current[peerId];
    if (pc) {
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.onconnectionstatechange = null;
      pc.oniceconnectionstatechange = null;
      pc.onnegotiationneeded = null;
      pc.close();
      delete peerConnectionsRef.current[peerId];
    }
    delete iceQueueRef.current[peerId];
    delete peerStreamsRef.current[peerId];
    delete prevStatsRef.current[peerId];
    delete makingOfferRef.current[peerId];
    delete initialOfferPendingRef.current[peerId];

    setPeers((prev) => {
      const p = { ...prev };
      delete p[peerId];
      return p;
    });
  };

  const negotiateWithPeer = useCallback(async (peerId, pc, { iceRestart = false } = {}) => {
    if (
      !pc ||
      peerConnectionsRef.current[peerId] !== pc ||
      pc.signalingState === "closed" ||
      makingOfferRef.current[peerId] ||
      wsRef.current?.readyState !== WebSocket.OPEN
    ) {
      return;
    }
    if (!iceRestart && pc.signalingState !== "stable") return;

    makingOfferRef.current[peerId] = true;
    try {
      const rawOffer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      const offer = {
        type: rawOffer.type,
        sdp: preferOpusResilientSdp(rawOffer.sdp),
      };
      if (peerConnectionsRef.current[peerId] !== pc || pc.signalingState === "closed") return;
      await pc.setLocalDescription(offer);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "offer",
            target: peerId,
            sdp: pc.localDescription || offer,
          }),
        );
      }
    } catch (err) {
      if (peerConnectionsRef.current[peerId] === pc) {
        console.warn(`[WebRTC] Negotiation${iceRestart ? " (ICE restart)" : ""} failed for ${peerId}:`, err?.name || err);
      }
    } finally {
      delete makingOfferRef.current[peerId];
    }
  }, []);

  const createPeerConnection = (peerId, shouldCreateOffer) => {
    // Clean up any existing connection for this peer
    clearPeerTimers(peerId);
    if (peerConnectionsRef.current[peerId]) {
      const old = peerConnectionsRef.current[peerId];
      old.ontrack = null;
      old.onicecandidate = null;
      old.onconnectionstatechange = null;
      old.oniceconnectionstatechange = null;
      old.onnegotiationneeded = null;
      old.close();
      delete peerConnectionsRef.current[peerId];
    }

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    peerConnectionsRef.current[peerId] = pc;
    iceQueueRef.current[peerId] = [];
    peerStreamsRef.current[peerId] = new MediaStream();

    // Handle subsequent renegotiations cleanly (e.g., track added after initial SDP or ICE restart)
    pc.onnegotiationneeded = () => {
      if (
        !isCurrentPC(peerId, pc) ||
        pc.signalingState !== "stable" ||
        initialOfferPendingRef.current[peerId]
      ) {
        return;
      }
      void negotiateWithPeer(peerId, pc);
    };

    // Always add audio + video transceivers on the offerer side.
    // This ensures the SDP always has media sections, so replaceTrack()
    // works later even if the user starts with camera/mic off.
    if (shouldCreateOffer) {
      pc.addTransceiver("audio", { direction: "sendrecv" });
      pc.addTransceiver("video", { direction: "sendrecv" });
    }

    pc.ontrack = (event) => {
      if (!isCurrentPC(peerId, pc)) return;

      const stream = mergePeerTrack(peerStreamsRef.current[peerId], event.track);
      peerStreamsRef.current[peerId] = stream;

      setPeers((prev) => ({
        ...prev,
        [peerId]: {
          stream,
          name: prev[peerId]?.name || peerId,
          trackVersion: (prev[peerId]?.trackVersion || 0) + 1,
        },
      }));
    };

    pc.onicecandidate = (event) => {
      if (
        event.candidate &&
        isCurrentPC(peerId, pc) &&
        wsRef.current?.readyState === WebSocket.OPEN
      ) {
        wsRef.current.send(
          JSON.stringify({
            type: "ice-candidate",
            target: peerId,
            candidate: event.candidate,
          }),
        );
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (!isCurrentPC(peerId, pc)) return;
      if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
        if (iceRestartTimersRef.current[peerId]) {
          clearTimeout(iceRestartTimersRef.current[peerId]);
          delete iceRestartTimersRef.current[peerId];
        }
        return;
      }
      if (pc.iceConnectionState === "disconnected") {
        if (!iceRestartTimersRef.current[peerId]) {
          iceRestartTimersRef.current[peerId] = setTimeout(() => {
            delete iceRestartTimersRef.current[peerId];
            if (!isCurrentPC(peerId, pc) || pc.signalingState === "closed") return;
            if (pc.iceConnectionState === "disconnected") {
              console.warn(`[WebRTC] ICE disconnected for ${peerId}, sending ICE restart offer`);
              if (typeof pc.restartIce === "function") {
                try { pc.restartIce(); } catch { /* ignore */ }
              }
              void negotiateWithPeer(peerId, pc, { iceRestart: true });
            }
          }, 3000);
        }
      }
    };

    pc.onconnectionstatechange = () => {
      if (!isCurrentPC(peerId, pc)) return;
      console.log(
        `[WebRTC] Peer ${peerId} connection state:`,
        pc.connectionState,
      );
      if (pc.connectionState === "connected") {
        // Bind any live local tracks that finished acquiring after initial SDP exchange
        const localStream = getLocalStreamRef.current?.();
        if (localStream && pc.signalingState !== "closed") {
          let needsRenegotiation = false;
          for (const track of localStream.getTracks()) {
            if (track.readyState !== "live") continue;
            const tr = pc
              .getTransceivers()
              .find((t) => t.receiver?.track?.kind === track.kind && !t.sender.track);
            if (tr) {
              if (shouldTriggerAudioRenegotiation(tr, track)) {
                tr.direction = "sendrecv";
                needsRenegotiation = true;
              }
              tr.sender.replaceTrack(track).catch(console.error);
            }
          }
          if (needsRenegotiation && pc.signalingState === "stable") {
            void negotiateWithPeer(peerId, pc);
          }
        }

        // Ensure peer appears in state even if no tracks were sent
        // (e.g. both camera and mic off)
        setPeers((prev) => {
          if (prev[peerId]) return prev; // already set by ontrack
          return {
            ...prev,
            [peerId]: {
              stream: null,
              name: peerId,
            },
          };
        });
      }
      if (pc.connectionState === "failed") {
        console.warn(`[WebRTC] Connection to ${peerId} failed, retrying...`);
        const activeWs = wsRef.current;
        removePeer(peerId);
        retryTimersRef.current[peerId] = setTimeout(() => {
          delete retryTimersRef.current[peerId];
          if (wsRef.current === activeWs && activeWs?.readyState === WebSocket.OPEN) {
            createPeerConnection(peerId, true);
          }
        }, 1500);
      }
    };

    if (shouldCreateOffer) {
      initialOfferPendingRef.current[peerId] = true;
      (async () => {
        try {
          const stream = await waitForStream();

          // After waiting, check pc is still current (wasn't replaced)
          if (!isCurrentPC(peerId, pc) || pc.signalingState === "closed") {
            console.log(
              "[WebRTC] PC replaced during stream wait, aborting offer for",
              peerId,
            );
            return;
          }

          // Bind any available local tracks onto the pre-created transceivers before SDP creation
          if (stream) {
            await setTracksOnTransceivers(pc, stream);
          }

          if (!isCurrentPC(peerId, pc) || pc.signalingState === "closed")
            return;

          makingOfferRef.current[peerId] = true;
          const rawOffer = await pc.createOffer();
          const offer = {
            type: rawOffer.type,
            sdp: preferOpusResilientSdp(rawOffer.sdp),
          };

          if (!isCurrentPC(peerId, pc) || pc.signalingState === "closed")
            return;

          await pc.setLocalDescription(offer);

          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({
                type: "offer",
                target: peerId,
                sdp: pc.localDescription || offer,
              }),
            );
          }
        } catch (err) {
          if (isCurrentPC(peerId, pc)) {
            console.error("[WebRTC] Error creating offer for", peerId, err);
          }
        } finally {
          if (isCurrentPC(peerId, pc)) {
            delete initialOfferPendingRef.current[peerId];
            delete makingOfferRef.current[peerId];
          }
        }
      })();
    }

    return pc;
  };

  const clearPeers = useCallback(() => {
    Object.values(joinFallbackTimersRef.current).forEach((timer) => clearTimeout(timer));
    Object.values(retryTimersRef.current).forEach((timer) => clearTimeout(timer));
    Object.values(iceRestartTimersRef.current).forEach((timer) => clearTimeout(timer));
    joinFallbackTimersRef.current = {};
    retryTimersRef.current = {};
    iceRestartTimersRef.current = {};

    Object.values(peerConnectionsRef.current).forEach((pc) => {
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.onconnectionstatechange = null;
      pc.oniceconnectionstatechange = null;
      pc.onnegotiationneeded = null;
      pc.close();
    });

    peerConnectionsRef.current = {};
    peerStreamsRef.current = {};
    iceQueueRef.current = {};
    prevStatsRef.current = {};
    makingOfferRef.current = {};
    initialOfferPendingRef.current = {};
    setPeers({});
  }, []);

  const connect = useCallback(async function connectRoom() {
    if (!roomId) return;

    clearTimeout(reconnectTimer.current);
    reconnectTimer.current = null;
    const previous = wsRef.current;
    wsRef.current = null;
    previous?.close(1000, "Reconnecting");

    const attempt = ++connectionAttempt.current;
    let ticket;
    try {
      ticket = await getRoomTicket(roomId);
    } catch (error) {
      if (attempt !== connectionAttempt.current) return;
      if (error.status && error.status < 500) return;
      reconnectTimer.current = setTimeout(connectRoom, reconnectDelay.current);
      reconnectDelay.current = Math.min(reconnectDelay.current * 2, 8000);
      return;
    }
    if (attempt !== connectionAttempt.current) return;
    const ws = new WebSocket(
      `${BACKEND_WS_URL}/ws?room_id=${encodeURIComponent(roomId)}&ticket=${encodeURIComponent(ticket)}`,
    );
    wsRef.current = ws;

    ws.onopen = () => {
      if (wsRef.current !== ws) return;
      reconnectDelay.current = 500;
      setReconnecting(false);
      setConnected(true);
    };

    ws.onmessage = async (event) => {
      if (wsRef.current !== ws) return;
      const message = JSON.parse(event.data);

      switch (message.type) {
        case "room-users":
          setRoomInfo({
            name: message.roomName,
            users: message.users,
            names: message.names || {},
            mode: message.mode,
            modeLocked: Boolean(message.modeLocked),
            modes: message.modes || {},
          });

          message.users.forEach((u) => {
            createPeerConnection(u, true);
          });

          break;

        case "user-joined":
          // The new user will send us an offer via their "room-users" handler.
          // Fallback: if no connection after 3s, we initiate instead.
          console.log("[WebRTC] user-joined:", message.userId);
          if (message.userName || message.mode) {
            setRoomInfo((prev) => ({
              ...(prev || {}),
              names: message.userName
                ? { ...(prev?.names || {}), [message.userId]: message.userName }
                : prev?.names || {},
              modes: message.mode
                ? { ...(prev?.modes || {}), [message.userId]: message.mode }
                : prev?.modes || {},
            }));
          }
          {
            const joinedUserId = message.userId;
            if (joinFallbackTimersRef.current[joinedUserId]) {
              clearTimeout(joinFallbackTimersRef.current[joinedUserId]);
            }
            joinFallbackTimersRef.current[joinedUserId] = setTimeout(() => {
              delete joinFallbackTimersRef.current[joinedUserId];
              if (wsRef.current !== ws) return;
              const existingPC = peerConnectionsRef.current[joinedUserId];
              if (
                !existingPC ||
                existingPC.signalingState === "closed" ||
                existingPC.connectionState === "failed" ||
                (!existingPC.remoteDescription && existingPC.signalingState === "stable")
              ) {
                console.log(
                  "[WebRTC] Fallback: creating offer for",
                  joinedUserId,
                );
                createPeerConnection(joinedUserId, true);
              }
            }, 5000);
          }
          break;

        case "offer":
          {
            const senderId = message.sender;
            if (joinFallbackTimersRef.current[senderId]) {
              clearTimeout(joinFallbackTimersRef.current[senderId]);
              delete joinFallbackTimersRef.current[senderId];
            }

            const existingPC = peerConnectionsRef.current[senderId];
            const action = decideOfferAction(userIdRef.current, senderId, existingPC);

            if (action === "ignore") {
              console.log(
                "[WebRTC] Ignoring colliding offer from",
                senderId,
                "(impolite peer wins)",
              );
              break;
            }

            const isReusedPC = action === "reuse" || action === "rollback";
            const pc = isReusedPC
              ? existingPC
              : createPeerConnection(senderId, false);

            try {
              if (action === "rollback") {
                console.log(
                  "[WebRTC] Rolling back local offer for",
                  senderId,
                  "(polite peer yields)",
                );
                await pc.setLocalDescription({ type: "rollback" });
              }

              await pc.setRemoteDescription(
                new RTCSessionDescription(message.sdp),
              );

              // Flush queued ICE candidates
              const queuedCandidates =
                iceQueueRef.current[senderId] || [];
              for (const queued of queuedCandidates) {
                await pc.addIceCandidate(queued).catch(console.error);
              }
              iceQueueRef.current[senderId] = [];

              // Bind local tracks onto transceivers before answering when creating a new PC
              // or when senders do not yet carry local tracks (e.g., after glare rollback).
              const stream = await waitForStream();

              if (
                !isCurrentPC(senderId, pc) ||
                pc.signalingState === "closed"
              ) {
                console.log(
                  "[WebRTC] PC replaced while answering offer from",
                  senderId,
                );
                return;
              }

              if (stream && (!isReusedPC || pc.getSenders().every((s) => !s.track))) {
                await setTracksOnTransceivers(pc, stream);
              }

              // Ensure all transceivers allow sending so replaceTrack works
              // later even if we have no local tracks right now.
              for (const t of pc.getTransceivers()) {
                if (t.direction === "recvonly" || t.direction === "inactive") {
                  t.direction = "sendrecv";
                }
              }

              const rawAnswer = await pc.createAnswer();
              const answer = {
                type: rawAnswer.type,
                sdp: preferOpusResilientSdp(rawAnswer.sdp),
              };

              if (
                !isCurrentPC(senderId, pc) ||
                pc.signalingState === "closed"
              )
                return;

              await pc.setLocalDescription(answer);

              ws.send(
                JSON.stringify({
                  type: "answer",
                  target: senderId,
                  sdp: pc.localDescription || answer,
                }),
              );
            } catch (err) {
              if (isCurrentPC(senderId, pc)) {
                console.error(
                  "[WebRTC] Error handling offer from",
                  senderId,
                  err,
                );
              }
            }
          }

          break;

        case "answer":
          {
            const pc = peerConnectionsRef.current[message.sender];
            if (!pc || pc.signalingState === "closed") return;

            try {
              await pc.setRemoteDescription(
                new RTCSessionDescription(message.sdp),
              );

              const queuedCandidates =
                iceQueueRef.current[message.sender] || [];
              for (const queued of queuedCandidates) {
                await pc.addIceCandidate(queued).catch(console.error);
              }
              iceQueueRef.current[message.sender] = [];
            } catch (err) {
              console.error(
                "[WebRTC] Error handling answer from",
                message.sender,
                err,
              );
            }
          }

          break;

        case "ice-candidate":
          {
            const pc = peerConnectionsRef.current[message.sender];
            if (!pc || pc.signalingState === "closed") return;

            const candidate = new RTCIceCandidate(message.candidate);

            try {
              if (pc.remoteDescription) {
                await pc.addIceCandidate(candidate);
              } else {
                if (!iceQueueRef.current[message.sender]) {
                  iceQueueRef.current[message.sender] = [];
                }
                iceQueueRef.current[message.sender].push(candidate);
              }
            } catch (err) {
              console.error("[WebRTC] Error adding ICE candidate:", err);
            }
          }

          break;

        case "user-left":
          removePeer(message.userId);
          break;

        default:
          if (onMessageRef.current) {
            onMessageRef.current(message);
          }
      }
    };

    ws.onclose = (event) => {
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      clearPeers();
      setConnected(false);
      if (event.code === 1000 || event.code === 4001 || event.code === 1008) {
        setReconnecting(false);
        return;
      }
      setReconnecting(true);
      reconnectTimer.current = setTimeout(connectRoom, reconnectDelay.current);
      reconnectDelay.current = Math.min(reconnectDelay.current * 2, 8000);
    };
  }, [roomId, clearPeers]);

  // Recover gracefully when switching Wi-Fi / hotspot or regaining internet connectivity
  useEffect(() => {
    const handleOnline = () => {
      if (!roomId) return;
      Object.entries(peerConnectionsRef.current).forEach(([peerId, pc]) => {
        if (pc.signalingState !== "closed") {
          if (typeof pc.restartIce === "function") {
            try { pc.restartIce(); } catch { /* ignore */ }
          }
          void negotiateWithPeer(peerId, pc, { iceRestart: true });
        }
      });
      if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
        reconnectDelay.current = 500;
        void connect();
      }
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [roomId, connect, negotiateWithPeer]);

  // Periodic WebRTC stats monitor + adaptive video encoding (prioritizes voice intelligibility)
  useEffect(() => {
    if (!connected) {
      setNetworkQuality(aggregateRoomQuality({}, false));
      return undefined;
    }

    let cancelled = false;
    const pollStats = async () => {
      const entries = Object.entries(peerConnectionsRef.current);
      if (entries.length === 0) {
        if (!cancelled) setNetworkQuality(aggregateRoomQuality({}, true));
        return;
      }

      const peerCount = entries.length + 1;
      const perPeer = {};

      for (const [peerId, pc] of entries) {
        if (pc.signalingState === "closed") continue;
        try {
          const stats = await pc.getStats();
          let rttMs = null;
          let bytesSent = 0;

          stats.forEach((report) => {
            if (
              report.type === "candidate-pair" &&
              (report.nominated || report.selected) &&
              report.state === "succeeded" &&
              typeof report.currentRoundTripTime === "number"
            ) {
              rttMs = report.currentRoundTripTime * 1000;
            } else if (report.type === "outbound-rtp") {
              bytesSent += Number(report.bytesSent || 0);
            }
          });
          const {
            audioPacketsReceived,
            audioBytesReceived,
            audioPacketsLost,
            jitterMs,
          } = extractInboundAudioStats(stats);

          const now = Date.now();
          const prev = prevStatsRef.current[peerId];
          let packetLossPct = null;
          let bitrateKbps = 0;
          let audioReceiving = audioPacketsReceived > 0;

          if (prev && now > prev.ts) {
            const elapsedSec = (now - prev.ts) / 1000;
            const dReceived = Math.max(0, audioPacketsReceived - prev.audioPacketsReceived);
            const dLost = Math.max(0, audioPacketsLost - prev.audioPacketsLost);
            const dTotal = dReceived + dLost;
            if (dTotal > 0) packetLossPct = (dLost / dTotal) * 100;
            const dBytes = Math.max(0, bytesSent - prev.bytesSent);
            bitrateKbps = ((dBytes * 8) / 1000) / elapsedSec;
            audioReceiving = dReceived > 0 || audioPacketsReceived > 0;
          }

          prevStatsRef.current[peerId] = {
            ts: now,
            audioPacketsReceived,
            audioBytesReceived,
            audioPacketsLost,
            bytesSent,
          };

          const level = classifyNetworkQuality({
            rttMs,
            jitterMs,
            packetLossPct,
            connected: pc.connectionState === "connected" || pc.iceConnectionState === "connected",
          });
          perPeer[peerId] = {
            level,
            connectionState: pc.connectionState || "new",
            iceConnectionState: pc.iceConnectionState || "new",
            rttMs: rttMs !== null ? Math.round(rttMs) : null,
            jitterMs: jitterMs !== null ? Math.round(jitterMs * 10) / 10 : null,
            packetLossPct: packetLossPct !== null ? Math.round(packetLossPct * 10) / 10 : null,
            bitrateKbps: Math.round(bitrateKbps),
            audioPacketsReceived,
            audioBytesReceived,
            audioReceiving,
          };

          // Apply adaptive video encoding caps to preserve audio under congestion or large rooms
          const target = computeVideoEncodingParams({ peerCount, quality: level });
          const videoSender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
          if (videoSender && typeof videoSender.getParameters === "function") {
            const params = videoSender.getParameters();
            if (params && Array.isArray(params.encodings) && params.encodings.length > 0) {
              const enc = params.encodings[0];
              const changed =
                enc.maxBitrate !== target.maxBitrate ||
                enc.maxFramerate !== target.maxFramerate ||
                enc.scaleResolutionDownBy !== target.scaleResolutionDownBy;
              if (changed) {
                enc.maxBitrate = target.maxBitrate;
                enc.maxFramerate = target.maxFramerate;
                enc.scaleResolutionDownBy = target.scaleResolutionDownBy;
                params.degradationPreference = target.degradationPreference;
                videoSender.setParameters(params).catch(() => {});
              }
            }
          }
        } catch {
          // Ignore transient stats errors while PC closes or restarts
        }
      }

      if (!cancelled) {
        setNetworkQuality(aggregateRoomQuality(perPeer, true));
      }
    };

    void pollStats();
    const interval = setInterval(() => {
      void pollStats();
    }, 2000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [connected]);

  const disconnect = () => {
    connectionAttempt.current++;
    clearTimeout(reconnectTimer.current);
    reconnectTimer.current = null;
    reconnectDelay.current = 500;
    const ws = wsRef.current;
    wsRef.current = null;
    ws?.close(1000, "Leaving meeting");
    clearPeers();
    setReconnecting(false);
    setConnected(false);
  };

  const replaceTrack = useCallback((newTrack, kind) => {
    Object.entries(peerConnectionsRef.current).forEach(([peerId, pc]) => {
      if (pc.signalingState === "closed") return;

      // Find the transceiver for this media kind.
      // First try by sender track kind (when a track is already set),
      // then fall back to receiver track kind (always populated by SDP).
      const transceiver =
        pc
          .getTransceivers()
          .find(
            (t) => t.sender && t.sender.track && t.sender.track.kind === kind,
          ) ||
        pc
          .getTransceivers()
          .find(
            (t) =>
              t.receiver && t.receiver.track && t.receiver.track.kind === kind,
          );

      if (transceiver && transceiver.sender) {
        const needsRenegotiation = shouldTriggerAudioRenegotiation(transceiver, newTrack);
        if (needsRenegotiation) {
          transceiver.direction = "sendrecv";
        }
        transceiver.sender
          .replaceTrack(newTrack)
          .then(() => {
            if (needsRenegotiation && pc.signalingState === "stable") {
              void negotiateWithPeer(peerId, pc);
            }
          })
          .catch((err) => console.warn(`[WebRTC] replaceTrack(${kind}) failed for ${peerId}:`, err));
      } else if (newTrack) {
        console.warn(
          `[WebRTC] No transceiver for ${kind} on peer ${peerId}, adding track and renegotiating`,
        );
        const stream = getLocalStreamRef.current?.();
        pc.addTrack(newTrack, stream || new MediaStream([newTrack]));
        if (pc.signalingState === "stable") {
          void negotiateWithPeer(peerId, pc);
        }
      }
    });
  }, [negotiateWithPeer]);

  const sendMessage = useCallback((type, payload) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "app-message",
          appType: type,
          ...payload,
        }),
      );
    }
  }, []);

  return {
    peers,
    connected,
    reconnecting,
    networkQuality,
    roomInfo,
    connect,
    disconnect,
    replaceTrack,
    sendMessage,
    userId: userIdRef.current,
  };
}
