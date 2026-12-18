import { useRef, useState, useCallback, useEffect } from "react";
import { BACKEND_WS_URL } from "../config/networkConfig";
import { getRoomTicket } from "../features/identity/roomSession";

const ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export default function useWebRTC({
  roomId,
  userName,
  getLocalStream,
  onMessage,
}) {
  const [peers, setPeers] = useState({});
  const [connected, setConnected] = useState(false);
  const [roomInfo, setRoomInfo] = useState(null);

  const wsRef = useRef(null);
  const reconnectTimer = useRef(null);
  const connectionAttempt = useRef(0);
  const reconnectDelay = useRef(500);
  const peerConnectionsRef = useRef({});
  const iceQueueRef = useRef({});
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
  // This avoids creating duplicate transceivers when the answerer already has
  // remote-created transceivers from the offer's SDP.
  const setTracksOnTransceivers = (pc, stream) => {
    if (!stream) return;
    const transceivers = pc.getTransceivers();
    for (const track of stream.getTracks()) {
      // Find a transceiver that matches this track's kind and has no sender track
      const t =
        transceivers.find(
          (tr) => tr.receiver?.track?.kind === track.kind && !tr.sender.track,
        ) ||
        transceivers.find((tr) => tr.receiver?.track?.kind === track.kind);
      if (t) {
        t.sender.replaceTrack(track).catch(console.error);
        if (t.direction === "recvonly") t.direction = "sendrecv";
      } else {
        // Fallback: add track directly (creates a new transceiver)
        pc.addTrack(track, stream);
      }
    }
  };

  const removePeer = (peerId) => {
    const pc = peerConnectionsRef.current[peerId];
    if (pc) {
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.onconnectionstatechange = null;
      pc.close();
      delete peerConnectionsRef.current[peerId];
    }

    setPeers((prev) => {
      const p = { ...prev };
      delete p[peerId];
      return p;
    });
  };

  const createPeerConnection = (peerId, shouldCreateOffer) => {
    // Clean up any existing connection for this peer
    if (peerConnectionsRef.current[peerId]) {
      const old = peerConnectionsRef.current[peerId];
      old.ontrack = null;
      old.onicecandidate = null;
      old.onconnectionstatechange = null;
      old.close();
      delete peerConnectionsRef.current[peerId];
    }

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    peerConnectionsRef.current[peerId] = pc;
    iceQueueRef.current[peerId] = [];

    // Always add audio + video transceivers on the offerer side.
    // This ensures the SDP always has media sections, so replaceTrack()
    // works later even if the user starts with camera/mic off.
    // Replaces the old _keepalive data channel approach.
    if (shouldCreateOffer) {
      pc.addTransceiver("audio", { direction: "sendrecv" });
      pc.addTransceiver("video", { direction: "sendrecv" });
    }

    pc.ontrack = (event) => {
      if (!isCurrentPC(peerId, pc)) return;

      setPeers((prev) => {
        const existing = prev[peerId];
        let stream = event.streams[0];

        if (!stream) {
          // No associated stream (transceivers created without stream param).
          // Reuse the existing peer stream to accumulate tracks, or create one.
          stream = existing?.stream || new MediaStream();
          if (!stream.getTracks().some((t) => t.id === event.track.id)) {
            stream.addTrack(event.track);
          }
        }

        return {
          ...prev,
          [peerId]: {
            stream,
            name: peerId,
          },
        };
      });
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

    pc.onconnectionstatechange = () => {
      if (!isCurrentPC(peerId, pc)) return;
      console.log(
        `[WebRTC] Peer ${peerId} connection state:`,
        pc.connectionState,
      );
      if (pc.connectionState === "connected") {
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
        removePeer(peerId);
        setTimeout(() => {
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            createPeerConnection(peerId, true);
          }
        }, 1500);
      }
    };

    if (shouldCreateOffer) {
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

          // Set any available local tracks onto the pre-created transceivers
          if (stream) setTracksOnTransceivers(pc, stream);

          const offer = await pc.createOffer();

          if (!isCurrentPC(peerId, pc) || pc.signalingState === "closed")
            return;

          await pc.setLocalDescription(offer);

          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({
                type: "offer",
                target: peerId,
                sdp: offer,
              }),
            );
          }
        } catch (err) {
          if (isCurrentPC(peerId, pc)) {
            console.error("[WebRTC] Error creating offer for", peerId, err);
          }
        }
      })();
    }

    return pc;
  };

  const clearPeers = useCallback(() => {
    Object.values(peerConnectionsRef.current).forEach((pc) => {
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.onconnectionstatechange = null;
      pc.close();
    });

    peerConnectionsRef.current = {};
    iceQueueRef.current = {};
    setPeers({});
  }, []);

  const connect = useCallback(async function connectRoom() {
    if (!roomId) return;

    clearTimeout(reconnectTimer.current);
    reconnectTimer.current = null;
    const previous = wsRef.current;
    wsRef.current = null;
    previous?.close();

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
            setTimeout(() => {
              if (wsRef.current !== ws) return;
              const existingPC = peerConnectionsRef.current[joinedUserId];
              if (
                !existingPC ||
                existingPC.signalingState === "closed" ||
                existingPC.connectionState === "failed" ||
                !existingPC.remoteDescription
              ) {
                console.log(
                  "[WebRTC] Fallback: creating offer for",
                  joinedUserId,
                );
                createPeerConnection(joinedUserId, true);
              }
            }, 3000);
          }
          break;

        case "offer":
          {
            // Check if this is a renegotiation on an existing connection
            const existingPC = peerConnectionsRef.current[message.sender];
            const isRenegotiation =
              existingPC &&
              existingPC.signalingState !== "closed" &&
              existingPC.connectionState === "connected";

            // Handle glare: both sides sent offers simultaneously.
            // The peer with the smaller ID is "polite" and rolls back.
            if (
              isRenegotiation &&
              existingPC.signalingState === "have-local-offer"
            ) {
              const weArePolite =
                userIdRef.current.localeCompare(message.sender) < 0;
              if (!weArePolite) {
                // We are impolite — ignore their offer; they will answer ours
                console.log(
                  "[WebRTC] Ignoring colliding offer from",
                  message.sender,
                  "(impolite peer wins)",
                );
                break;
              }
              // We are polite — rollback our offer and accept theirs
              console.log(
                "[WebRTC] Rolling back local offer for",
                message.sender,
                "(polite peer yields)",
              );
              await existingPC.setLocalDescription({ type: "rollback" });
            }

            const pc = isRenegotiation
              ? existingPC
              : createPeerConnection(message.sender, false);

            try {
              await pc.setRemoteDescription(
                new RTCSessionDescription(message.sdp),
              );

              // Flush queued ICE candidates
              const queuedCandidates =
                iceQueueRef.current[message.sender] || [];
              for (const queued of queuedCandidates) {
                await pc.addIceCandidate(queued).catch(console.error);
              }
              iceQueueRef.current[message.sender] = [];

              // For new connections, add local tracks to the remote-created
              // transceivers. For renegotiation, tracks are already set.
              if (!isRenegotiation) {
                const stream = await waitForStream();

                if (
                  !isCurrentPC(message.sender, pc) ||
                  pc.signalingState === "closed"
                ) {
                  console.log(
                    "[WebRTC] PC replaced while answering offer from",
                    message.sender,
                  );
                  return;
                }

                if (stream) {
                  setTracksOnTransceivers(pc, stream);
                }
              }

              // Ensure all transceivers allow sending so replaceTrack works
              // later even if we have no local tracks right now.
              for (const t of pc.getTransceivers()) {
                if (t.direction === "recvonly") {
                  t.direction = "sendrecv";
                }
              }

              const answer = await pc.createAnswer();

              if (
                !isCurrentPC(message.sender, pc) ||
                pc.signalingState === "closed"
              )
                return;

              await pc.setLocalDescription(answer);

              ws.send(
                JSON.stringify({
                  type: "answer",
                  target: message.sender,
                  sdp: answer,
                }),
              );
            } catch (err) {
              if (isCurrentPC(message.sender, pc)) {
                console.error(
                  "[WebRTC] Error handling offer from",
                  message.sender,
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
      if (event.code === 1000 || event.code === 4001 || event.code === 1008) return;
      reconnectTimer.current = setTimeout(connectRoom, reconnectDelay.current);
      reconnectDelay.current = Math.min(reconnectDelay.current * 2, 8000);
    };
  }, [roomId, clearPeers]);

  const disconnect = () => {
    connectionAttempt.current++;
    clearTimeout(reconnectTimer.current);
    reconnectTimer.current = null;
    reconnectDelay.current = 500;
    const ws = wsRef.current;
    wsRef.current = null;
    ws?.close();
    clearPeers();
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
        transceiver.sender.replaceTrack(newTrack).catch(console.error);
        // Ensure direction allows sending when adding a track
        if (
          newTrack &&
          (transceiver.direction === "recvonly" ||
            transceiver.direction === "inactive")
        ) {
          transceiver.direction = "sendrecv";
        }
      } else if (newTrack) {
        // Fallback: no transceiver found (shouldn't happen with the
        // addTransceiver approach, but handle gracefully).
        console.warn(
          `[WebRTC] No transceiver for ${kind} on peer ${peerId}, adding track directly`,
        );
        const stream = getLocalStreamRef.current?.();
        pc.addTrack(newTrack, stream || new MediaStream([newTrack]));
      }
    });
  }, []);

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
    roomInfo,
    connect,
    disconnect,
    replaceTrack,
    sendMessage,
    userId: userIdRef.current,
  };
}
