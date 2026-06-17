import { useState, useRef, useEffect, useCallback } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  ShieldCheck,
  Video as VideoIcon,
  ArrowRight,
  Copy,
  Check,
  UserPlus,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import TopBar from "./TopBar";
import VideoGrid from "./VideoGrid";
import ParticipantsSidebar from "./ParticipantsSidebar";
import BottomBar from "./BottomBar";
import SaveMeetingModal from "./SaveMeetingModal";
import AIAssistantPanel from "./AIAssistantPanel";
import MeetingPiPOverlay from "./MeetingPiPOverlay";
import RewindPanel from "./RewindPanel";
import ChatPanel from "./ChatPanel";
import EmojiRain from "./EmojiRain";
import useWebRTC from "../hooks/useWebRTC";
import useCanvasCapture from "../hooks/useCanvasCapture";
import AvatarPanel from "./AvatarPanel";
import SignRecognition from "./SignRecognition";
import SignTicker from "./SignTicker";
import {
  BACKEND_URL,
  LOGIN_APP_URL,
  COLLAB_APP_URL,
} from "../config/networkConfig";

// ── Safe getUserMedia wrapper ──────────────────────────────────────────────
// navigator.mediaDevices is undefined on insecure contexts (HTTP + non-localhost).
// This helper returns the stream or null, never crashes.
async function safeGetUserMedia(constraints) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    console.warn(
      "[Media] getUserMedia unavailable — page not in a secure context (HTTPS or localhost required).",
    );
    return null;
  }
  return navigator.mediaDevices.getUserMedia(constraints);
}

// Checks if camera/mic APIs are available at all
function isMediaAvailable() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

export default function MeetingUI() {
  const location = useLocation();
  const navigate = useNavigate();
  const { roomId: paramRoomId } = useParams(); // from /join/:roomId

  // Read from query params (Dashboard redirect) or location.state or URL params
  const searchParams = new URLSearchParams(location.search);
  const meetingNameFromState =
    location.state?.meetingName || searchParams.get("name") || "";
  const roomId =
    location.state?.roomId || paramRoomId || searchParams.get("room") || null;
  const isHost =
    location.state?.isHost !== undefined
      ? location.state.isHost
      : searchParams.get("host") === "true"
        ? true
        : !paramRoomId;

  const goBackToDashboard = () => {
    window.location.href = `${LOGIN_APP_URL}/dashboard`;
  };

  // ── Permission states ──
  const [permissionsGranted, setPermissionsGranted] = useState(false);
  const [cameraAllowed, setCameraAllowed] = useState(null);
  const [micAllowed, setMicAllowed] = useState(null);
  const [insecureContext, setInsecureContext] = useState(!isMediaAvailable());
  const [permissionLoading, setPermissionLoading] = useState(false);
  const [enableCamera, setEnableCamera] = useState(true);
  const [enableMic, setEnableMic] = useState(true);
  const previewRef = useRef(null);
  const previewStreamRef = useRef(null);

  // ── Meeting states ──
  const [activeFeature, setActiveFeature] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [showColab, setShowColab] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [meetingName, setMeetingName] = useState(
    meetingNameFromState || "Meeting",
  );
  const [inclusiveMode, setInclusiveMode] = useState(
    searchParams.get("mode") === "inclusive"
  );
  const [signModeOn, setSignModeOn] = useState(
    searchParams.get("mode") === "inclusive"
  );
  const [isUserInclusive] = useState(
    searchParams.get("mode") === "inclusive"
  );
  const [localStream, setLocalStream] = useState(null);
  const [remoteInclusiveStates, setRemoteInclusiveStates] = useState({});
  const [signMessages, setSignMessages] = useState([]);
  const [incomingSpeech, setIncomingSpeech] = useState("");
  const speechTimeoutRef = useRef(null);

  // ── Chat state ──
  const [chatMessages, setChatMessages] = useState([]);
  const [showChat, setShowChat] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);

  // ── Layout state ──
  const [isRewindExpanded, setIsRewindExpanded] = useState(false);

  // ── Mutually Exclusive Side Panel Handlers ──
  const handleSetActiveFeature = useCallback((featureAction) => {
    setActiveFeature((prevFeature) => {
      const newFeature =
        typeof featureAction === "function"
          ? featureAction(prevFeature)
          : featureAction;
      if (newFeature === "AI Assistant" || newFeature === "Rewind") {
        setShowSidebar(false);
        setShowChat(false);
      }
      return newFeature;
    });
  }, []);

  const handleToggleSidebar = useCallback(() => {
    setShowSidebar((prev) => {
      const next = !prev;
      if (next) {
        setShowChat(false);
        setActiveFeature((currentFeature) => {
          if (
            currentFeature === "AI Assistant" ||
            currentFeature === "Rewind"
          ) {
            return null;
          }
          return currentFeature;
        });
      }
      return next;
    });
  }, []);

  const handleToggleChat = useCallback(() => {
    setShowChat((prev) => {
      const next = !prev;
      if (next) {
        setShowSidebar(false);
        setUnreadChat(0); // Mark as read when opening
        setActiveFeature((currentFeature) => {
          if (
            currentFeature === "AI Assistant" ||
            currentFeature === "Rewind"
          ) {
            return null;
          }
          return currentFeature;
        });
      } else {
        setUnreadChat(0);
      }
      return next;
    });
  }, []);

  // ── Emoji reaction state ──
  const [emojiBursts, setEmojiBursts] = useState([]);
  const [participantEmojis, setParticipantEmojis] = useState({}); // { participantId: { emoji, ts } }

  // ── Lobby / Join Request state (host only) ──
  const [joinRequests, setJoinRequests] = useState([]); // [{ user_id, name, mode, requested_at }]
  const joinRequestPollRef = useRef(null);

  // URL-safe user ID for WebRTC
  const [peerId] = useState(
    isHost
      ? `host-${Date.now().toString(36).slice(-6)}`
      : `guest-${Date.now().toString(36).slice(-6)}`,
  );
  const displayName = isHost ? "You (Host)" : peerId;

  // Remote media state
  const [remoteVideoStates, setRemoteVideoStates] = useState({});
  const [remoteAudioStates, setRemoteAudioStates] = useState({});

  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // ── AI Assistant transcript (reactive state for AIAssistantPanel) ──
  const [meetingTranscript, setMeetingTranscript] = useState([]);

  const videoRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const meetingContainerRef = useRef(null); // ref for canvas capture of the meeting UI
  const chunksRef = useRef([]);
  const canvasRef = useRef(null); // kept for any external usage

  // Canvas-based full-screen capture for recording + Rewind (captures entire meeting UI)
  const { canvasStreamRef, startCapture, stopCapture } =
    useCanvasCapture(meetingContainerRef);

  const transcriptLinesRef = useRef([]);

  const appendTranscript = useCallback(
    (senderId, text) => {
      let speakerName = senderId;
      if (senderId === peerId) {
        speakerName = isHost ? "Host" : "Guest";
      } else if (senderId.startsWith("host")) {
        speakerName = "Host";
      } else if (senderId.startsWith("guest")) {
        speakerName = "Guest";
      }
      const now = new Date();
      const timestamp = `[${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}]`;
      const line = `${timestamp} ${speakerName}: ${text}`;
      transcriptLinesRef.current.push(line);
      console.log("Transcript line:", line);
      // Also update reactive state so AIAssistantPanel receives live transcript
      const timeDisplay = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      setMeetingTranscript((prev) => [
        ...prev,
        { speaker: speakerName, text, time: timeDisplay },
      ]);

      // Update speech for sign language avatar
      setIncomingSpeech(text);
      if (speechTimeoutRef.current) clearTimeout(speechTimeoutRef.current);
      speechTimeoutRef.current = setTimeout(() => {
        setIncomingSpeech("");
      }, 8000);
    },
    [peerId, isHost],
  );

  // ── WebRTC ──
  const getLocalStream = useCallback(() => streamRef.current, []);

  const handleAppMessage = useCallback(
    (message) => {
      if (message.appType === "recording-sync") {
        setIsRecording(true);
        setRecordingTime(message.time);
      } else if (message.appType === "recording-stopped") {
        setIsRecording(false);
        setRecordingTime(0);
      } else if (message.appType === "media-update") {
        const {
          sender,
          isVideoOff: remoteVideoOff,
          isMuted: remoteMuted,
          inclusiveMode: remoteInclusiveMode,
        } = message;

        console.log(
          `[Meeting] Received media-update from ${sender}: isVideoOff=${remoteVideoOff}, isMuted=${remoteMuted}, inclusiveMode=${remoteInclusiveMode}`,
        );

        setRemoteVideoStates((prev) => ({
          ...prev,
          [sender]: !remoteVideoOff,
        }));

        setRemoteAudioStates((prev) => ({
          ...prev,
          [sender]: remoteMuted,
        }));

        setRemoteInclusiveStates((prev) => ({
          ...prev,
          [sender]: !!remoteInclusiveMode,
        }));
      } else if (message.appType === "media-state-request") {
        // A new peer is asking for our current media state — reply directly
        sendMessage("media-update", { isVideoOff, isMuted, inclusiveMode: isUserInclusive });
      } else if (message.appType === "speech") {
        appendTranscript(message.sender, message.text);
      } else if (message.appType === "sign-text") {
        setSignMessages((prev) => {
          const next = {
            id: `${message.sender}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            text: message.text,
            sender: message.sender,
            timestamp: Date.now(),
          };
          const updated = [...prev, next];
          return updated.length > 20 ? updated.slice(updated.length - 20) : updated;
        });

        // If the local user is a Normal user, translate the sign to speech and play avatar animation
        if (!isUserInclusive) {
          setIncomingSpeech(message.text);
          try {
            if (window.speechSynthesis) {
              window.speechSynthesis.cancel(); // Cancel current speaker queue
              const utterance = new SpeechSynthesisUtterance(message.text);
              utterance.rate = 1.0;
              window.speechSynthesis.speak(utterance);
            }
          } catch (err) {
            console.warn("Speech Synthesis failed:", err);
          }
        }
      } else if (message.appType === "chat-message") {
        // Incoming chat message from another participant
        const now = new Date();
        const timeDisplay = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        setChatMessages((prev) => [
          ...prev,
          {
            sender: message.senderName || message.sender,
            text: message.text,
            time: timeDisplay,
          },
        ]);
        // If chat panel is not open, increment unread counter
        setUnreadChat((prev) => prev + 1);
      } else if (message.appType === "emoji-reaction") {
        // Incoming emoji reaction from another participant
        const burstId = `${message.sender}-${Date.now()}`;
        setEmojiBursts((prev) => [
          ...prev,
          { id: burstId, emoji: message.emoji, ts: Date.now() },
        ]);
        // Show emoji badge on sender's video tile
        setParticipantEmojis((prev) => ({
          ...prev,
          [message.sender]: { emoji: message.emoji, ts: Date.now() },
        }));
        setTimeout(() => {
          setParticipantEmojis((prev) => {
            const copy = { ...prev };
            if (copy[message.sender]?.ts <= Date.now() - 3500)
              delete copy[message.sender];
            return copy;
          });
        }, 4000);
      } else if (message.type === "join-request") {
        // A participant is asking to join — add to requests list (host only)
        setJoinRequests((prev) => {
          if (prev.some((r) => r.user_id === message.userId)) return prev;
          return [
            ...prev,
            {
              user_id: message.userId,
              name: message.userName || message.userId,
              mode: message.mode || "normal",
              requested_at: new Date().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              }),
            },
          ];
        });
      }
    },
    [appendTranscript],
  );

  // ── Host: Poll for pending join requests (backup for WebSocket) ──
  useEffect(() => {
    if (!isHost || !roomId || !permissionsGranted) return;
    const poll = async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/room/${roomId}/pending`);
        const data = await res.json();
        if (data.requests?.length) {
          setJoinRequests((prev) => {
            const newReqs = data.requests.filter(
              (r) => !prev.some((p) => p.user_id === r.user_id),
            );
            return newReqs.length ? [...prev, ...newReqs] : prev;
          });
        }
      } catch {}
    };
    poll();
    joinRequestPollRef.current = setInterval(poll, 4000);
    return () => {
      if (joinRequestPollRef.current) clearInterval(joinRequestPollRef.current);
    };
  }, [isHost, roomId, permissionsGranted]);

  // ── Host: Approve / Reject join requests ──
  const handleApproveJoin = useCallback(
    async (userId) => {
      try {
        await fetch(`${BACKEND_URL}/room/${roomId}/approve/${userId}`, {
          method: "POST",
        });
        setJoinRequests((prev) => prev.filter((r) => r.user_id !== userId));
      } catch (err) {
        console.error("Approve error:", err);
      }
    },
    [roomId],
  );

  const handleRejectJoin = useCallback(
    async (userId) => {
      try {
        await fetch(`${BACKEND_URL}/room/${roomId}/reject/${userId}`, {
          method: "POST",
        });
        setJoinRequests((prev) => prev.filter((r) => r.user_id !== userId));
      } catch (err) {
        console.error("Reject error:", err);
      }
    },
    [roomId],
  );

  const {
    peers,
    connected,
    roomInfo,
    connect,
    disconnect,
    replaceTrack,
    sendMessage,
    userId,
  } = useWebRTC({
    roomId,
    userName: peerId,
    getLocalStream,
    onMessage: handleAppMessage,
  });

  // Update meeting name from room info (for joiners who don't have it from state)
  useEffect(() => {
    if (roomInfo?.name && !meetingNameFromState) {
      setMeetingName(roomInfo.name);
    }
  }, [roomInfo, meetingNameFromState]);

  // Fetch room info for joiners (when joining via direct link)
  useEffect(() => {
    if (!isHost && roomId && !meetingNameFromState) {
      fetch(`${BACKEND_URL}/room/${roomId}`)
        .then((r) => r.json())
        .then((data) => {
          if (data.exists) {
            setMeetingName(data.meeting_name);
          }
        })
        .catch(console.error);
    }
  }, [isHost, roomId, meetingNameFromState]);

  // Broadcast our media state to the room whenever our connection is established or our local state changes
  // Also re-broadcast when peers change (new user joins) so they receive our current state
  const peerCount = Object.keys(peers).length;
  useEffect(() => {
    if (connected) {
      console.log(
        `[Meeting] Sending media-update: isVideoOff=${isVideoOff}, isMuted=${isMuted}, inclusiveMode=${isUserInclusive}, peerCount=${peerCount}`,
      );
      sendMessage("media-update", { isVideoOff, isMuted, inclusiveMode: isUserInclusive });
    }
  }, [connected, isVideoOff, isMuted, isUserInclusive, sendMessage, peerCount]);

  // When we first connect, explicitly request media state from all existing peers
  // so we don't rely solely on broadcast timing
  useEffect(() => {
    if (connected) {
      sendMessage("media-state-request", {});
    }
  }, [connected, sendMessage]);

  // Connect to SpeechRecognition
  useEffect(() => {
    if (!permissionsGranted || !connected || isMuted) return;

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = "en-US";

    let isStopped = false;

    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          const text = event.results[i][0].transcript.trim();
          if (text) {
            appendTranscript(peerId, text);
            if (sendMessage) {
              sendMessage("speech", { text });
            }
          }
        }
      }
    };

    recognition.onerror = (event) => {
      if (event.error === "aborted" || event.error === "no-speech") return;
      console.error("Speech recognition error:", event.error);
    };

    recognition.onend = () => {
      if (isStopped) return;
      if (connected && !isMuted) {
        setTimeout(() => {
          if (!isStopped) {
            try {
              recognition.start();
            } catch (e) {}
          }
        }, 200);
      }
    };

    try {
      recognition.start();
    } catch (e) {
      console.error("SpeechRecognition start error: ", e);
    }

    return () => {
      isStopped = true;
      recognition.onend = null;
      try {
        recognition.stop();
      } catch (e) {}
    };
  }, [
    permissionsGranted,
    connected,
    isMuted,
    appendTranscript,
    sendMessage,
    peerId,
  ]);

  // Build participants list from real peers
  const participants = [
    {
      id: userId,
      name: displayName,
      label: isHost ? "YOU (HOST)" : displayName.toUpperCase(),
      isHost,
      isLocal: true,
      initials: displayName.charAt(0).toUpperCase(),
      inclusiveMode: isUserInclusive,
    },
    ...Object.entries(peers).map(([pid, peerData]) => ({
      id: pid,
      name: pid,
      label: pid.toUpperCase(),
      isHost: pid.startsWith("host-"),
      isLocal: false,
      initials: pid.charAt(0).toUpperCase(),
      stream: peerData.stream,
      // Pass signaling state if available; VideoTile also self-detects live video
      isCameraOn:
        pid in remoteVideoStates ? remoteVideoStates[pid] !== false : true,
      isMuted: remoteAudioStates[pid] === true,
      inclusiveMode: remoteInclusiveStates[pid] === true,
    })),
  ];

  // ─────────────────────────────────
  // PERMISSION SCREEN
  // ─────────────────────────────────

  const requestPermissions = useCallback(async () => {
    setPermissionLoading(true);

    // If mediaDevices is unavailable (insecure context), skip permission request
    if (!isMediaAvailable()) {
      setInsecureContext(true);
      setCameraAllowed(false);
      setMicAllowed(false);
      setEnableCamera(false);
      setEnableMic(false);
      setPermissionLoading(false);
      return;
    }

    try {
      const stream = await safeGetUserMedia({
        video: true,
        audio: true,
      });
      if (!stream) {
        setCameraAllowed(false);
        setMicAllowed(false);
        setEnableCamera(false);
        setEnableMic(false);
        setPermissionLoading(false);
        return;
      }
      setCameraAllowed(stream.getVideoTracks().length > 0);
      setMicAllowed(stream.getAudioTracks().length > 0);

      if (stream.getVideoTracks().length > 0 && previewRef.current) {
        previewStreamRef.current = stream;
        previewRef.current.srcObject = stream;
        previewRef.current.play().catch(console.error);
      } else {
        stream.getTracks().forEach((t) => t.stop());
      }
    } catch (err) {
      if (
        err.name === "NotAllowedError" ||
        err.name === "PermissionDeniedError"
      ) {
        setCameraAllowed(false);
        setMicAllowed(false);
        setEnableCamera(false);
        setEnableMic(false);
      } else {
        // Fallback: try getting them individually
        let gotAudio = false;
        let gotVideo = false;

        try {
          const audioStream = await safeGetUserMedia({
            audio: true,
          });
          if (audioStream) {
            gotAudio = true;
            audioStream.getTracks().forEach((t) => t.stop());
          }
        } catch (e) {
          console.warn("Audio fallback failed:", e);
        }

        try {
          const videoStream = await safeGetUserMedia({
            video: true,
          });
          if (videoStream) {
            gotVideo = true;
            // Show preview if we got video
            if (previewRef.current) {
              const newVideoStream = await safeGetUserMedia({
                video: true,
              });
              if (newVideoStream) {
                previewStreamRef.current = newVideoStream;
                previewRef.current.srcObject = newVideoStream;
                previewRef.current.play().catch(console.error);
              }
            } else {
              videoStream.getTracks().forEach((t) => t.stop());
            }
          }
        } catch (e) {
          console.warn("Video fallback failed:", e);
        }

        setMicAllowed(gotAudio);
        setCameraAllowed(gotVideo);
        if (!gotVideo) setEnableCamera(false);
        if (!gotAudio) setEnableMic(false);
      }
    } finally {
      setPermissionLoading(false);
    }
  }, []);

  const handleStartMeeting = useCallback(() => {
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach((t) => t.stop());
      previewStreamRef.current = null;
    }
    if (previewRef.current) previewRef.current.srcObject = null;

    setIsVideoOff(!enableCamera);
    setIsMuted(!enableMic);
    setPermissionsGranted(true);
  }, [enableCamera, enableMic]);

  // Attach stream to video element after re-render when cameraAllowed becomes true
  useEffect(() => {
    if (
      cameraAllowed &&
      enableCamera &&
      previewStreamRef.current &&
      previewRef.current
    ) {
      if (previewRef.current.srcObject !== previewStreamRef.current) {
        previewRef.current.srcObject = previewStreamRef.current;
        previewRef.current.play().catch(console.error);
      }
    }
  }, [cameraAllowed, enableCamera]);

  useEffect(() => {
    return () => {
      if (previewStreamRef.current)
        previewStreamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // ─────────────────────────────────
  // MEETING LOGIC
  // ─────────────────────────────────

  const startCamera = useCallback(async (wantVideo, wantAudio) => {
    try {
      const constraints = {};

      // If they don't have or disabled both, just create an empty media stream
      if (!wantVideo && !wantAudio) {
        const emptyStream = new MediaStream();
        streamRef.current = emptyStream;
        setLocalStream(emptyStream);
        return emptyStream;
      }

      if (wantVideo) constraints.video = { facingMode: "user" };
      if (wantAudio) constraints.audio = true;

      const stream = await safeGetUserMedia(constraints);
      if (!stream) {
        const emptyStream = new MediaStream();
        streamRef.current = emptyStream;
        setLocalStream(emptyStream);
        return emptyStream;
      }
      streamRef.current = stream;
      setLocalStream(stream);

      if (stream.getVideoTracks().length > 0 && videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () =>
          videoRef.current?.play().catch(console.error);
      }

      if (!wantVideo)
        stream.getVideoTracks().forEach((t) => {
          t.enabled = false;
        });
      if (!wantAudio)
        stream.getAudioTracks().forEach((t) => {
          t.enabled = false;
        });

      return stream;
    } catch (err) {
      console.error("Camera error:", err);
      return null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setLocalStream(null);
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  // Canvas-based full-screen recording: captures the entire meeting UI
  const startCompositeRecording = useCallback(
    async (localStream) => {
      if (!localStream) return;
      try {
        chunksRef.current = [];

        const recStream = new MediaStream();

        // Start canvas capture and use its video track (full meeting UI).
        // Falls back to webcam if canvas capture isn't ready yet.
        const canvasStream = startCapture();
        if (canvasStream && canvasStream.getVideoTracks().length > 0) {
          canvasStream.getVideoTracks().forEach((t) => recStream.addTrack(t));
          console.log("[Recording] Using canvas capture for full meeting UI");
        } else {
          localStream.getVideoTracks().forEach((t) => recStream.addTrack(t));
          console.log("[Recording] Falling back to webcam for video");
        }

        // Always add microphone audio from the local stream
        localStream.getAudioTracks().forEach((t) => recStream.addTrack(t));

        // If still no audio track, request one for the recording
        if (recStream.getAudioTracks().length === 0) {
          try {
            const audioOnly = await safeGetUserMedia({
              audio: true,
              video: false,
            });
            if (audioOnly) {
              audioOnly.getAudioTracks().forEach((t) => recStream.addTrack(t));
            }
          } catch (e) {
            console.warn(
              "[Recording] Could not get audio track for recording:",
              e,
            );
          }
        }

        const mimeType = MediaRecorder.isTypeSupported("video/webm")
          ? "video/webm"
          : "video/mp4";

        const mediaRecorder = new MediaRecorder(recStream, { mimeType });
        console.log(
          "[Recording] mimeType:",
          mimeType,
          "| video tracks:",
          recStream.getVideoTracks().length,
          "| audio tracks:",
          recStream.getAudioTracks().length,
          "| audio enabled:",
          recStream.getAudioTracks()[0]?.enabled,
        );
        mediaRecorder.ondataavailable = (e) => {
          if (e.data?.size > 0) chunksRef.current.push(e.data);
        };
        mediaRecorder.onerror = (e) => {
          console.error("MediaRecorder error:", e.error);
        };
        mediaRecorderRef.current = mediaRecorder;
        // No timeslice — browser buffers entire recording internally,
        // ondataavailable fires once with ALL data when stop() is called
        mediaRecorder.start();
        setIsRecording(true);
        setRecordingTime(0);
      } catch (err) {
        console.error("Recording error:", err);
      }
    },
    [startCapture],
  );

  useEffect(() => {
    let interval;
    if (isRecording && isHost) {
      interval = setInterval(() => {
        setRecordingTime((t) => {
          const newTime = t + 1;
          sendMessage("recording-sync", { time: newTime });
          return newTime;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isRecording, isHost, sendMessage]);

  // Init meeting + connect to room
  useEffect(() => {
    if (!permissionsGranted) return;

    let mounted = true;
    const init = async () => {
      const stream = await startCamera(enableCamera, enableMic);
      if (mounted && stream) {
        // Start canvas capture for all participants (enables Rewind screen capture)
        if (!canvasStreamRef.current) startCapture();
        if (isHost) await startCompositeRecording(stream);
        if (roomId) {
          console.log(
            "[Meeting] Connecting to room:",
            roomId,
            "stream tracks:",
            stream.getTracks().length,
          );
          connect();
        }
      }
    };
    init();

    return () => {
      mounted = false;
      if (mediaRecorderRef.current?.state !== "inactive")
        mediaRecorderRef.current?.stop();
      // Stop canvas capture on unmount
      stopCapture();
      disconnect();
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permissionsGranted]);

  // Toggle Video
  const toggleVideo = useCallback(async () => {
    if (!streamRef.current) return;
    const videoTrack = streamRef.current.getVideoTracks()[0];

    if (videoTrack) {
      videoTrack.stop();
      streamRef.current.removeTrack(videoTrack);
      if (videoRef.current) videoRef.current.srcObject = null;
      setIsVideoOff(true);
      replaceTrack(null, "video");
    } else {
      try {
        const newStream = await safeGetUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });
        if (!newStream) {
          alert(
            "Camera is not available. HTTPS or localhost is required for camera access over a network.",
          );
          return;
        }
        const newVideoTrack = newStream.getVideoTracks()[0];
        if (newVideoTrack && streamRef.current) {
          streamRef.current.addTrack(newVideoTrack);
          if (videoRef.current) {
            videoRef.current.srcObject = streamRef.current;
            videoRef.current.play().catch(console.error);
          }
          setIsVideoOff(false);
          replaceTrack(newVideoTrack, "video");
        }
      } catch (err) {
        console.error("Camera restart error:", err);
        alert(
          "Cannot find or access a camera. It may be disconnected or blocked.",
        );
      }
    }
  }, [replaceTrack]);

  const toggleAudio = useCallback(async () => {
    if (!streamRef.current) return;
    const audioTrack = streamRef.current.getAudioTracks()[0];

    if (audioTrack) {
      audioTrack.enabled = !audioTrack.enabled;
      setIsMuted(!audioTrack.enabled);
    } else {
      try {
        const newStream = await safeGetUserMedia({
          audio: true,
        });
        if (!newStream) {
          alert(
            "Microphone is not available. HTTPS or localhost is required for mic access over a network.",
          );
          return;
        }
        const newAudioTrack = newStream.getAudioTracks()[0];
        if (newAudioTrack && streamRef.current) {
          streamRef.current.addTrack(newAudioTrack);
          setIsMuted(false);
          replaceTrack(newAudioTrack, "audio");
        }
      } catch (err) {
        console.error("Audio restart error:", err);
        alert(
          "Cannot find or access a microphone. It may be disconnected or blocked.",
        );
      }
    }
  }, [replaceTrack]);

  // Ensure local video stays bound if VideoGrid unmounts/remounts (e.g. toggling Collab feature)
  useEffect(() => {
    if (
      !isVideoOff &&
      videoRef.current &&
      streamRef.current &&
      videoRef.current.srcObject !== streamRef.current
    ) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current
        .play()
        .catch((err) => console.log("resume play err:", err));
    }
  });

  const copyMeetingLink = useCallback(() => {
    navigator.clipboard.writeText(roomId).then(() => {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    });
  }, [roomId]);

  const copyFullMeetingLink = useCallback(() => {
    const link = `${window.location.origin}/join/${roomId}`;
    navigator.clipboard.writeText(link).then(() => {
      // You could trigger a small global toast here if desired
    });
  }, [roomId]);

  // ── Chat send ──
  const handleSendChat = useCallback(
    (text) => {
      const now = new Date();
      const timeDisplay = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      // Add to local messages
      setChatMessages((prev) => [
        ...prev,
        { sender: displayName, text, time: timeDisplay },
      ]);
      // Broadcast to other participants
      sendMessage("chat-message", { text, senderName: displayName });
    },
    [displayName, sendMessage],
  );

  // ── Emoji reaction send ──
  const handleReaction = useCallback(
    (emoji) => {
      // Trigger local rain
      const burstId = `local-${Date.now()}`;
      setEmojiBursts((prev) => [
        ...prev,
        { id: burstId, emoji, ts: Date.now() },
      ]);
      // Show on own tile
      setParticipantEmojis((prev) => ({
        ...prev,
        [userId]: { emoji, ts: Date.now() },
      }));
      setTimeout(() => {
        setParticipantEmojis((prev) => {
          const copy = { ...prev };
          if (copy[userId]?.ts <= Date.now() - 3500) delete copy[userId];
          return copy;
        });
      }, 4000);
      // Broadcast to other participants
      sendMessage("emoji-reaction", { emoji });
    },
    [sendMessage, userId],
  );

  const handleLeave = () => {
    const mr = mediaRecorderRef.current;

    // Stop canvas capture
    stopCapture();

    if (isHost && mr) {
      const finalize = () => {
        const blob = new Blob(chunksRef.current, {
          type: chunksRef.current[0]?.type || "video/webm",
        });
        setRecordedBlob(blob);
        setIsRecording(false);
        sendMessage("recording-stopped", {});
        disconnect();
        setShowSaveModal(true);
      };

      if (mr.state === "recording" || mr.state === "paused") {
        mr.onstop = finalize;
        mr.stop(); // stop() always fires ondataavailable for remaining data before onstop
      } else {
        finalize();
      }
    } else {
      disconnect();
      setShowSaveModal(true);
    }
  };

  const handleSaveMeeting = async () => {
    if (!recordedBlob || recordedBlob.size === 0) {
      alert("No recording data found. The meeting will not be saved.");
      goBackToDashboard();
      return;
    }
    setIsSaving(true);
    try {
      const formData = new FormData();
      formData.append(
        "file",
        new File([recordedBlob], `meeting_${Date.now()}.webm`, {
          type: recordedBlob.type,
        }),
      );
      formData.append("meeting_name", meetingName);
      if (transcriptLinesRef.current.length > 0) {
        formData.append(
          "client_transcript",
          transcriptLinesRef.current.join("\n"),
        );
      }
      const res = await fetch(`${BACKEND_URL}/save-meeting`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error("Failed to save");
      goBackToDashboard();
    } catch (err) {
      console.error(err);
      alert("Failed to save meeting.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscard = () => {
    setRecordedBlob(null);
    goBackToDashboard();
  };

  // ════════════════════════════════════
  // ─── Permission Screen ───
  // ════════════════════════════════════
  if (!permissionsGranted) {
    const hasAnyPermission = cameraAllowed || micAllowed;
    const permissionsChecked = cameraAllowed !== null || micAllowed !== null;

    return (
      <div
        style={{
          minHeight: "100vh",
          background:
            "linear-gradient(135deg, #000000 0%, #060612 30%, #0a0a1a 60%, #000000 100%)",
          position: "relative",
          overflow: "hidden",
          fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {/* ── Background grid ── */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: `linear-gradient(rgba(100,180,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(100,180,255,0.03) 1px, transparent 1px)`,
            backgroundSize: "60px 60px",
            pointerEvents: "none",
          }}
        />

        {/* ── Glow orbs ── */}
        <div
          style={{
            position: "absolute",
            top: "-8%",
            left: "-4%",
            width: "500px",
            height: "500px",
            borderRadius: "50%",
            background:
              "radial-gradient(circle, rgba(59,130,246,0.12) 0%, transparent 70%)",
            filter: "blur(60px)",
            opacity: 0.5,
            animation: "lobbyOrbFloat 12s ease-in-out infinite",
            pointerEvents: "none",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: "55%",
            left: "72%",
            width: "400px",
            height: "400px",
            borderRadius: "50%",
            background:
              "radial-gradient(circle, rgba(139,92,246,0.08) 0%, transparent 70%)",
            filter: "blur(60px)",
            opacity: 0.4,
            animation: "lobbyOrbFloat 12s ease-in-out infinite 3s",
            pointerEvents: "none",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: "25%",
            left: "50%",
            width: "350px",
            height: "350px",
            borderRadius: "50%",
            background:
              "radial-gradient(circle, rgba(59,130,246,0.06) 0%, transparent 70%)",
            filter: "blur(60px)",
            opacity: 0.4,
            animation: "lobbyOrbFloat 12s ease-in-out infinite 6s",
            pointerEvents: "none",
          }}
        />

        {/* ── Floating particles ── */}
        {[
          { left: "12%", delay: "0s", dur: "14s", size: "4px" },
          { left: "28%", delay: "2s", dur: "18s", size: "3px" },
          { left: "55%", delay: "4s", dur: "16s", size: "5px" },
          { left: "78%", delay: "1s", dur: "20s", size: "3px" },
          { left: "90%", delay: "5s", dur: "15s", size: "4px" },
          { left: "40%", delay: "3s", dur: "17s", size: "3px" },
        ].map((p, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: p.left,
              bottom: "-10px",
              width: p.size,
              height: p.size,
              borderRadius: "50%",
              background:
                "radial-gradient(circle, rgba(100,180,255,0.7) 0%, transparent 70%)",
              boxShadow: `0 0 ${parseInt(p.size) * 2}px rgba(100,180,255,0.4)`,
              animation: `lobbyParticleRise ${p.dur} ease-in-out infinite`,
              animationDelay: p.delay,
              opacity: 0,
              pointerEvents: "none",
            }}
          />
        ))}

        {/* ══════ Main Card ══════ */}
        <div
          style={{
            position: "relative",
            zIndex: 10,
            width: "92%",
            maxWidth: "560px",
            borderRadius: "28px",
            background:
              "linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 100%)",
            backdropFilter: "blur(24px)",
            WebkitBackdropFilter: "blur(24px)",
            border: "1px solid rgba(100,180,255,0.12)",
            boxShadow:
              "0 25px 80px rgba(0,0,0,0.5), 0 0 40px rgba(59,130,246,0.08), inset 0 1px 0 rgba(255,255,255,0.08)",
            padding: "40px 36px 36px",
            animation: "lobbyFadeIn 0.6s ease-out both",
            overflow: "hidden",
          }}
        >
          {/* Light sweep */}
          <div
            style={{
              position: "absolute",
              top: "-100%",
              left: "-50%",
              width: "200%",
              height: "100%",
              background:
                "linear-gradient(90deg, transparent, rgba(255,255,255,0.04), transparent)",
              transform: "rotate(25deg)",
              animation: "lobbyLightStreak 8s ease-in-out infinite",
              pointerEvents: "none",
            }}
          />

          {/* Header */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              marginBottom: "24px",
              position: "relative",
              zIndex: 2,
            }}
          >
            <div
              style={{
                width: "56px",
                height: "56px",
                borderRadius: "16px",
                background: "linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: "16px",
                boxShadow:
                  "0 0 30px rgba(59,130,246,0.35), 0 8px 24px rgba(139,92,246,0.2)",
              }}
            >
              <VideoIcon size={28} style={{ color: "#fff" }} />
            </div>

            <h1
              style={{
                fontSize: "1.5rem",
                fontWeight: 700,
                color: "#fff",
                margin: 0,
                letterSpacing: "-0.02em",
                textAlign: "center",
              }}
            >
              {isHost ? meetingName : `Join "${meetingName}"`}
            </h1>
            <p
              style={{
                fontSize: "0.85rem",
                color: "rgba(255,255,255,0.4)",
                margin: "6px 0 0",
                textAlign: "center",
              }}
            >
              {isHost
                ? "Set up your camera and microphone before starting."
                : "Set up your camera and microphone to join."}
            </p>
            {roomId && (
              <p
                style={{
                  fontSize: "0.7rem",
                  color: "rgba(59,130,246,0.6)",
                  margin: "8px 0 0",
                  fontFamily: "'SF Mono', 'Fira Code', monospace",
                  letterSpacing: "0.06em",
                }}
              >
                Room: {roomId}
              </p>
            )}
          </div>

          {/* Camera Preview */}
          <div
            style={{
              width: "100%",
              aspectRatio: "16/9",
              borderRadius: "18px",
              overflow: "hidden",
              background:
                "linear-gradient(135deg, rgba(15,15,30,0.8) 0%, rgba(10,10,25,0.9) 100%)",
              border: "1px solid rgba(100,180,255,0.08)",
              marginBottom: "20px",
              position: "relative",
              boxShadow:
                "inset 0 2px 8px rgba(0,0,0,0.4), 0 4px 16px rgba(0,0,0,0.3)",
            }}
          >
            {/* Always render video so ref is available; hide when not active */}
            <video
              ref={previewRef}
              autoPlay
              playsInline
              muted
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: "scaleX(-1)",
                display: cameraAllowed && enableCamera ? "block" : "none",
              }}
            />
            {!(cameraAllowed && enableCamera) && (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "12px",
                }}
              >
                <CameraOff
                  size={48}
                  strokeWidth={1}
                  style={{ color: "rgba(255,255,255,0.1)" }}
                />
                <span
                  style={{
                    color: "rgba(255,255,255,0.25)",
                    fontSize: "0.75rem",
                    letterSpacing: "0.04em",
                  }}
                >
                  {cameraAllowed === false
                    ? "Camera access denied"
                    : !enableCamera && cameraAllowed
                      ? "Camera is turned off"
                      : "Camera preview will appear here"}
                </span>
              </div>
            )}
            {cameraAllowed && enableCamera && (
              <div
                style={{
                  position: "absolute",
                  top: "12px",
                  left: "12px",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "4px 10px",
                  borderRadius: "8px",
                  background: "rgba(0,0,0,0.5)",
                  backdropFilter: "blur(8px)",
                }}
              >
                <div
                  style={{
                    width: "7px",
                    height: "7px",
                    borderRadius: "50%",
                    background: "#34d399",
                    boxShadow: "0 0 8px rgba(52,211,153,0.7)",
                    animation: "lobbyPulse 2s ease-in-out infinite",
                  }}
                />
                <span
                  style={{
                    fontSize: "10px",
                    fontWeight: 600,
                    color: "rgba(255,255,255,0.8)",
                    letterSpacing: "0.1em",
                  }}
                >
                  PREVIEW
                </span>
              </div>
            )}
          </div>

          {/* ── Device Toggles ── */}
          {permissionsChecked && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "12px",
                marginBottom: "20px",
                position: "relative",
                zIndex: 2,
              }}
            >
              {/* Camera toggle */}
              <button
                onClick={() => {
                  if (cameraAllowed) {
                    const n = !enableCamera;
                    setEnableCamera(n);
                    if (previewStreamRef.current) {
                      const vt = previewStreamRef.current.getVideoTracks()[0];
                      if (vt) vt.enabled = n;
                    }
                  }
                }}
                disabled={!cameraAllowed}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  padding: "14px 16px",
                  borderRadius: "14px",
                  cursor: cameraAllowed ? "pointer" : "not-allowed",
                  background: !cameraAllowed
                    ? "rgba(239,68,68,0.06)"
                    : enableCamera
                      ? "rgba(59,130,246,0.08)"
                      : "rgba(255,255,255,0.03)",
                  border: `1px solid ${!cameraAllowed ? "rgba(239,68,68,0.15)" : enableCamera ? "rgba(59,130,246,0.2)" : "rgba(255,255,255,0.08)"}`,
                  opacity: !cameraAllowed ? 0.5 : 1,
                  transition: "all 0.3s ease",
                }}
              >
                <div
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "10px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: !cameraAllowed
                      ? "rgba(239,68,68,0.15)"
                      : enableCamera
                        ? "rgba(59,130,246,0.2)"
                        : "rgba(255,255,255,0.08)",
                  }}
                >
                  {enableCamera && cameraAllowed ? (
                    <Camera size={18} style={{ color: "#3b82f6" }} />
                  ) : (
                    <CameraOff
                      size={18}
                      style={{
                        color: cameraAllowed
                          ? "rgba(255,255,255,0.4)"
                          : "#f87171",
                      }}
                    />
                  )}
                </div>
                <div style={{ textAlign: "left" }}>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      color: "rgba(255,255,255,0.8)",
                    }}
                  >
                    Camera
                  </p>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "0.65rem",
                      color: !cameraAllowed
                        ? "rgba(248,113,113,0.8)"
                        : enableCamera
                          ? "rgba(59,130,246,0.8)"
                          : "rgba(255,255,255,0.3)",
                    }}
                  >
                    {!cameraAllowed ? "Denied" : enableCamera ? "On" : "Off"}
                  </p>
                </div>
              </button>

              {/* Mic toggle */}
              <button
                onClick={() => {
                  if (micAllowed) setEnableMic(!enableMic);
                }}
                disabled={!micAllowed}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  padding: "14px 16px",
                  borderRadius: "14px",
                  cursor: micAllowed ? "pointer" : "not-allowed",
                  background: !micAllowed
                    ? "rgba(239,68,68,0.06)"
                    : enableMic
                      ? "rgba(59,130,246,0.08)"
                      : "rgba(255,255,255,0.03)",
                  border: `1px solid ${!micAllowed ? "rgba(239,68,68,0.15)" : enableMic ? "rgba(59,130,246,0.2)" : "rgba(255,255,255,0.08)"}`,
                  opacity: !micAllowed ? 0.5 : 1,
                  transition: "all 0.3s ease",
                }}
              >
                <div
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "10px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: !micAllowed
                      ? "rgba(239,68,68,0.15)"
                      : enableMic
                        ? "rgba(59,130,246,0.2)"
                        : "rgba(255,255,255,0.08)",
                  }}
                >
                  {enableMic && micAllowed ? (
                    <Mic size={18} style={{ color: "#3b82f6" }} />
                  ) : (
                    <MicOff
                      size={18}
                      style={{
                        color: micAllowed ? "rgba(255,255,255,0.4)" : "#f87171",
                      }}
                    />
                  )}
                </div>
                <div style={{ textAlign: "left" }}>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      color: "rgba(255,255,255,0.8)",
                    }}
                  >
                    Microphone
                  </p>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "0.65rem",
                      color: !micAllowed
                        ? "rgba(248,113,113,0.8)"
                        : enableMic
                          ? "rgba(59,130,246,0.8)"
                          : "rgba(255,255,255,0.3)",
                    }}
                  >
                    {!micAllowed ? "Denied" : enableMic ? "On" : "Off"}
                  </p>
                </div>
              </button>
            </div>
          )}

          {/* ── Insecure Context Warning ── */}
          {insecureContext && (
            <div
              style={{
                background: "rgba(245,158,11,0.1)",
                border: "1px solid rgba(245,158,11,0.3)",
                borderRadius: "14px",
                padding: "14px 16px",
                marginBottom: "16px",
                position: "relative",
                zIndex: 2,
              }}
            >
              <p
                style={{
                  margin: "0 0 6px",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                  color: "#fbbf24",
                }}
              >
                ⚠️ Camera & Mic Unavailable
              </p>
              <p
                style={{
                  margin: 0,
                  fontSize: "0.72rem",
                  color: "rgba(255,255,255,0.5)",
                  lineHeight: 1.5,
                }}
              >
                Browsers require{" "}
                <strong style={{ color: "#fff" }}>HTTPS</strong> or{" "}
                <strong style={{ color: "#fff" }}>localhost</strong> to access
                camera/microphone. You're on HTTP over a network IP.
                <br />
                <span style={{ color: "rgba(255,255,255,0.35)" }}>
                  You can still join the meeting without camera/mic, or open
                  Chrome and go to{" "}
                  <strong style={{ color: "#60a5fa" }}>
                    chrome://flags/#unsafely-treat-insecure-origin-as-secure
                  </strong>{" "}
                  and add this site's URL to enable media access.
                </span>
              </p>
            </div>
          )}

          {/* ── Pending cards ── */}
          {!permissionsChecked && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "12px",
                marginBottom: "20px",
                position: "relative",
                zIndex: 2,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  padding: "14px 16px",
                  borderRadius: "14px",
                  background: "rgba(255,255,255,0.02)",
                  border: "1px solid rgba(255,255,255,0.06)",
                }}
              >
                <div
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "10px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "rgba(255,255,255,0.05)",
                  }}
                >
                  <Camera
                    size={18}
                    style={{ color: "rgba(255,255,255,0.4)" }}
                  />
                </div>
                <div>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      color: "rgba(255,255,255,0.8)",
                    }}
                  >
                    Camera
                  </p>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "0.65rem",
                      color: "rgba(255,255,255,0.3)",
                    }}
                  >
                    Pending
                  </p>
                </div>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  padding: "14px 16px",
                  borderRadius: "14px",
                  background: "rgba(255,255,255,0.02)",
                  border: "1px solid rgba(255,255,255,0.06)",
                }}
              >
                <div
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "10px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "rgba(255,255,255,0.05)",
                  }}
                >
                  <Mic size={18} style={{ color: "rgba(255,255,255,0.4)" }} />
                </div>
                <div>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      color: "rgba(255,255,255,0.8)",
                    }}
                  >
                    Microphone
                  </p>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "0.65rem",
                      color: "rgba(255,255,255,0.3)",
                    }}
                  >
                    Pending
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* ── Actions ── */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "10px",
              position: "relative",
              zIndex: 2,
            }}
          >
            {!permissionsChecked ? (
              <button
                onClick={requestPermissions}
                disabled={permissionLoading}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "10px",
                  background:
                    "linear-gradient(135deg, #3b82f6 0%, #6366f1 100%)",
                  color: "#fff",
                  fontWeight: 600,
                  fontSize: "0.9rem",
                  padding: "16px",
                  borderRadius: "14px",
                  border: "none",
                  cursor: permissionLoading ? "wait" : "pointer",
                  boxShadow:
                    "0 4px 20px rgba(59,130,246,0.35), 0 0 40px rgba(59,130,246,0.1)",
                  transition: "all 0.3s ease",
                  opacity: permissionLoading ? 0.7 : 1,
                }}
              >
                {permissionLoading ? (
                  <>
                    <div
                      style={{
                        width: "20px",
                        height: "20px",
                        border: "2px solid rgba(255,255,255,0.3)",
                        borderTop: "2px solid #fff",
                        borderRadius: "50%",
                        animation: "lobbySpin 0.8s linear infinite",
                      }}
                    />
                    Requesting Access...
                  </>
                ) : (
                  <>
                    <ShieldCheck size={18} /> Allow Camera & Microphone
                  </>
                )}
              </button>
            ) : hasAnyPermission ? (
              <button
                onClick={handleStartMeeting}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "10px",
                  background:
                    "linear-gradient(135deg, #3b82f6 0%, #6366f1 100%)",
                  color: "#fff",
                  fontWeight: 600,
                  fontSize: "0.9rem",
                  padding: "16px",
                  borderRadius: "14px",
                  border: "none",
                  cursor: "pointer",
                  boxShadow:
                    "0 4px 20px rgba(59,130,246,0.35), 0 0 40px rgba(59,130,246,0.1)",
                  transition: "all 0.3s ease",
                }}
              >
                {isHost ? "Start Meeting" : "Join Meeting"}{" "}
                <ArrowRight size={18} />
              </button>
            ) : (
              <>
                <button
                  onClick={handleStartMeeting}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "10px",
                    background:
                      "linear-gradient(135deg, #3b82f6 0%, #6366f1 100%)",
                    color: "#fff",
                    fontWeight: 600,
                    fontSize: "0.9rem",
                    padding: "16px",
                    borderRadius: "14px",
                    border: "none",
                    cursor: "pointer",
                    boxShadow:
                      "0 4px 20px rgba(59,130,246,0.35), 0 0 40px rgba(59,130,246,0.1)",
                    transition: "all 0.3s ease",
                  }}
                >
                  {isHost ? "Start Without Devices" : "Join Without Devices"}{" "}
                  <ArrowRight size={18} />
                </button>
                <button
                  onClick={requestPermissions}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "10px",
                    background: "rgba(255,255,255,0.04)",
                    color: "rgba(255,255,255,0.6)",
                    fontWeight: 600,
                    fontSize: "0.85rem",
                    padding: "14px",
                    borderRadius: "14px",
                    border: "1px solid rgba(255,255,255,0.1)",
                    cursor: "pointer",
                    transition: "all 0.3s ease",
                  }}
                >
                  <ShieldCheck size={18} /> Retry Permissions
                </button>
              </>
            )}
            <button
              onClick={goBackToDashboard}
              style={{
                width: "100%",
                background: "transparent",
                border: "none",
                color: "rgba(255,255,255,0.3)",
                fontSize: "0.85rem",
                padding: "10px",
                cursor: "pointer",
                transition: "color 0.2s",
              }}
              onMouseEnter={(e) =>
                (e.target.style.color = "rgba(255,255,255,0.55)")
              }
              onMouseLeave={(e) =>
                (e.target.style.color = "rgba(255,255,255,0.3)")
              }
            >
              Go Back
            </button>
          </div>
        </div>

        {/* ── Keyframes ── */}
        <style>{`
          @keyframes lobbyFadeIn {
            from { opacity: 0; transform: translateY(20px) scale(0.97); }
            to { opacity: 1; transform: translateY(0) scale(1); }
          }
          @keyframes lobbyOrbFloat {
            0%, 100% { transform: translate(0, 0) scale(1); }
            33% { transform: translate(20px, -30px) scale(1.1); }
            66% { transform: translate(-15px, 15px) scale(0.95); }
          }
          @keyframes lobbyParticleRise {
            0% { opacity: 0; transform: translateY(0) scale(0.5); }
            15% { opacity: 0.8; }
            85% { opacity: 0.2; }
            100% { opacity: 0; transform: translateY(-100vh) scale(1.2); }
          }
          @keyframes lobbyLightStreak {
            0%, 100% { transform: translateX(-100%) rotate(25deg); }
            50% { transform: translateX(100%) rotate(25deg); }
          }
          @keyframes lobbyPulse {
            0%, 100% { opacity: 1; }
            50% { opacity: 0.4; }
          }
          @keyframes lobbySpin {
            to { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    );
  }

  // ════════════════════════════════════
  // ─── Meeting UI ───
  // ════════════════════════════════════

  return (
    <div
      ref={meetingContainerRef}
      className="h-screen w-full flex flex-col bg-dark-900 overflow-hidden font-[Inter]"
    >
      <TopBar
        isRecording={isRecording}
        recordingSeconds={recordingTime}
        meetingName={meetingName}
        activeFeature={activeFeature}
        setActiveFeature={handleSetActiveFeature}
        roomId={roomId}
        copyMeetingLink={copyMeetingLink}
        linkCopied={linkCopied}
        peerCount={peerCount}
        connected={connected}
        inclusiveMode={inclusiveMode}
        onToggleInclusive={() => {
          setInclusiveMode((prev) => {
            const next = !prev;
            setSignModeOn(next);
            return next;
          });
        }}
      />

      <div className="flex flex-1 min-h-0 relative">
        {activeFeature !== "Collaboration" && (
          <div
            className={`flex min-w-0 transition-all duration-300 ease-in-out z-10 ${
              activeFeature === "Rewind" && isRewindExpanded
                ? "w-[360px] flex-col shrink-0 border-r border-white/[0.04]"
                : "flex-1"
            }`}
          >
            <div className="flex-1 flex gap-4 min-w-0">
              <VideoGrid
                participants={participants}
                showSidebar={
                  showSidebar && !(activeFeature === "Rewind" && isRewindExpanded)
                }
                hostVideoRef={videoRef}
                isCameraOn={!isVideoOff}
                isHostMuted={isMuted}
                participantEmojis={participantEmojis}
              />
              {inclusiveMode && (
                <div className="w-80 flex flex-col gap-4 py-4 pr-4 shrink-0 overflow-y-auto">
                  {isUserInclusive ? (
                    <div className="flex-1 min-h-0">
                      <SignRecognition
                        roomCode={roomId}
                        sendMessage={sendMessage}
                        fallbackStream={localStream}
                        onPrediction={(text) => {
                          setSignMessages((prev) => {
                            const next = {
                              id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                              text: text,
                              sender: "You",
                              timestamp: Date.now(),
                            };
                            const updated = [...prev, next];
                            return updated.length > 20 ? updated.slice(updated.length - 20) : updated;
                          });
                        }}
                      />
                    </div>
                  ) : (
                    <div className="flex-1 min-h-0">
                      <AvatarPanel
                        incomingSpeech={incomingSpeech}
                        inclusiveMode={true}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
            {showSidebar &&
              !(activeFeature === "Rewind" && isRewindExpanded) && (
                <ParticipantsSidebar
                  participants={participants}
                  mutedParticipants={remoteAudioStates}
                  isHostMuted={isMuted}
                  isHostVideoOff={isVideoOff}
                  onToggleMute={() => {}}
                  onMuteAll={() => {}}
                  onAddParticipant={copyFullMeetingLink}
                />
              )}
          </div>
        )}

        {activeFeature === "Collaboration" && (
          <div className="flex-1 min-w-0 z-30 bg-dark-900 flex flex-col relative">
            <iframe
              src={`${COLLAB_APP_URL}/meetings/collaborate?roomId=${encodeURIComponent(roomId || "demo-room")}&userName=${encodeURIComponent(displayName)}&userId=${encodeURIComponent(userId)}&isHost=${isHost}`}
              className="w-full h-full border-none bg-black"
              title="Collaboration App"
              allow="camera; microphone; fullscreen; display-capture; clipboard-read; clipboard-write"
            />
            {/* Floating draggable PiP overlay */}
            <MeetingPiPOverlay
              participants={participants}
              localStream={streamRef.current}
              isCameraOn={!isVideoOff}
              isMuted={isMuted}
              onToggleMute={toggleAudio}
              onToggleCamera={toggleVideo}
              onLeave={handleLeave}
              duration={recordingTime}
            />
          </div>
        )}

        {activeFeature === "AI Assistant" && (
          <AIAssistantPanel
            meetingTranscript={meetingTranscript}
            onClose={() => setActiveFeature(null)}
            onMuteMic={() => {
              if (streamRef.current) {
                streamRef.current.getAudioTracks().forEach((t) => {
                  t.enabled = false;
                });
                setIsMuted(true);
              }
            }}
          />
        )}

        {/* ── Rewind Panel ── */}
        {activeFeature === "Rewind" && (
          <div
            className={`transition-all duration-300 ease-in-out flex flex-col bg-[#0A0A0A] ${
              isRewindExpanded
                ? "flex-1 z-20"
                : "w-[360px] shrink-0 border-l border-white/[0.04]"
            }`}
          >
            <RewindPanel
              localStream={(() => {
                // Ensure canvas capture is running when Rewind opens (even for guests)
                if (!canvasStreamRef.current) startCapture();
                return canvasStreamRef.current || streamRef.current;
              })()}
              onClose={() => setActiveFeature(null)}
              isExpanded={isRewindExpanded}
              onToggleExpand={() => setIsRewindExpanded((prev) => !prev)}
            />
          </div>
        )}

        {/* ── Chat Panel ── */}
        {showChat && (
          <ChatPanel
            messages={chatMessages}
            onSend={handleSendChat}
            onClose={() => setShowChat(false)}
            displayName={displayName}
          />
        )}
      </div>

      {/* ── Host: Join Request Notifications ── */}
      {isHost && joinRequests.length > 0 && (
        <div
          style={{
            position: "fixed",
            top: 72,
            right: 20,
            zIndex: 9999,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            maxHeight: "calc(100vh - 160px)",
            overflowY: "auto",
            padding: "4px",
          }}
        >
          {joinRequests.map((req) => (
            <div
              key={req.user_id}
              style={{
                background:
                  "linear-gradient(135deg, rgba(15,15,30,0.95) 0%, rgba(20,20,40,0.95) 100%)",
                backdropFilter: "blur(20px)",
                WebkitBackdropFilter: "blur(20px)",
                border: "1px solid rgba(59,130,246,0.2)",
                borderRadius: 16,
                padding: "16px 20px",
                boxShadow:
                  "0 8px 32px rgba(0,0,0,0.5), 0 0 20px rgba(59,130,246,0.1)",
                width: 310,
                animation: "joinReqSlideIn 0.3s ease-out both",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 12,
                }}
              >
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background:
                      req.mode === "inclusive"
                        ? "linear-gradient(135deg, #8b5cf6, #a855f7)"
                        : "linear-gradient(135deg, #3b82f6, #6366f1)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <UserPlus size={18} style={{ color: "#fff" }} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "0.82rem",
                      fontWeight: 600,
                      color: "#fff",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {req.name}
                  </p>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "0.68rem",
                      color: "rgba(255,255,255,0.4)",
                    }}
                  >
                    wants to join •{" "}
                    <span
                      style={{
                        color:
                          req.mode === "inclusive"
                            ? "#a78bfa"
                            : "rgba(255,255,255,0.5)",
                      }}
                    >
                      {req.mode === "inclusive"
                        ? "♿ Inclusive Mode"
                        : "🖥️ Normal Mode"}
                    </span>
                  </p>
                </div>
              </div>
              <div
                style={{
                  display: "flex",
                  gap: 8,
                }}
              >
                <button
                  onClick={() => handleApproveJoin(req.user_id)}
                  style={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "8px 12px",
                    borderRadius: 10,
                    border: "none",
                    background:
                      "linear-gradient(135deg, #059669 0%, #10b981 100%)",
                    color: "#fff",
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    transition: "all 0.2s",
                    boxShadow: "0 2px 10px rgba(16,185,129,0.3)",
                  }}
                >
                  <CheckCircle2 size={15} /> Admit
                </button>
                <button
                  onClick={() => handleRejectJoin(req.user_id)}
                  style={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "8px 12px",
                    borderRadius: 10,
                    border: "1px solid rgba(239,68,68,0.3)",
                    background: "rgba(239,68,68,0.08)",
                    color: "#f87171",
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    transition: "all 0.2s",
                  }}
                >
                  <XCircle size={15} /> Deny
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Join request notification keyframes */}
      {isHost && joinRequests.length > 0 && (
        <style>{`
          @keyframes joinReqSlideIn {
            from { opacity: 0; transform: translateX(40px) scale(0.95); }
            to { opacity: 1; transform: translateX(0) scale(1); }
          }
        `}</style>
      )}

      <BottomBar
        isMuted={isMuted}
        isVideoOff={isVideoOff}
        onToggleMute={toggleAudio}
        onToggleVideo={toggleVideo}
        showSidebar={showSidebar}
        onToggleSidebar={handleToggleSidebar}
        showChat={showChat}
        onToggleChat={handleToggleChat}
        unreadChat={unreadChat}
        onReaction={handleReaction}
        onLeave={handleLeave}
        onOpenSettings={() => alert("Settings panel will open here!")}
      />

      {/* Sign Ticker overlay */}
      {inclusiveMode && <SignTicker messages={signMessages} />}

      {/* Emoji Rain overlay */}
      <EmojiRain bursts={emojiBursts} />

      {showSaveModal && (
        <SaveMeetingModal
          isSaving={isSaving}
          onSave={handleSaveMeeting}
          onDiscard={handleDiscard}
          onCancel={() => setShowSaveModal(false)}
        />
      )}
    </div>
  );
}
