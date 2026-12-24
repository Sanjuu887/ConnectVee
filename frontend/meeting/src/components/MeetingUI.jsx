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
  Sun,
  Moon,
  ExternalLink,
  RefreshCw,
  Lock,
  Sparkles,
  RotateCcw,
  MessageSquare,
  Users,
  Accessibility,
  FileText,
  X,
} from "lucide-react";
import TopBar from "./TopBar";
import VideoGrid from "./VideoGrid";
import RemoteAudioPlayer from "./RemoteAudioPlayer";
import ParticipantsSidebar from "./ParticipantsSidebar";
import BottomBar from "./BottomBar";
import SaveMeetingModal from "./SaveMeetingModal";
import AIAssistantPanel from "./AIAssistantPanel";
import MeetingPiPOverlay from "./MeetingPiPOverlay";
import RewindPanel from "./RewindPanel";
import MeetingSettingsModal from "./MeetingSettingsModal";
import LiveCaptionsBar from "./LiveCaptionsBar";
import PreJoinStudio from "./PreJoinStudio";
import ConnectVeeLoader from "./ConnectVeeLoader";
import { useTheme } from "../features/theme.jsx";
import { createMeetingAudioMix } from "../features/meetingAudioMix";
import { resolveInitialMeetingMode } from "../features/meetingMode";
import { rewindMimeType } from "../features/rewindBuffer";
import ChatPanel from "./ChatPanel";
import EmojiRain from "./EmojiRain";
import useWebRTC from "../hooks/useWebRTC";
import { buildAudioCaptureConstraints } from "../hooks/webrtcHelpers";
import useCanvasCapture from "../hooks/useCanvasCapture";
import { useAnimatedPresence } from "../hooks/useAnimatedPresence";
import { getStoredLockerToken, lockerFetch, receiveLockerToken } from "../features/locker/session";
import { roomFetch, getRoomTicket } from "../features/identity/roomSession";
import InclusivePanel from "../features/inclusive/InclusivePanel";
import SignedSpeechSpeaker from "../features/inclusive/SignedSpeechSpeaker";
import { startWavSpeechFallback } from "../features/inclusive/wavSpeechFallback";
import { syncMeetingMicrophone } from "../features/meetingMicrophone";
import {
  detectCaptionLanguage,
  isSupportedRecognitionLanguage,
  normalizeCaptionText,
  resolveRecognitionLocale,
  upsertCaptionEntry,
} from "../features/captions/captionEngine";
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
  const { roomId: paramRoomId } = useParams();
  const params = new URLSearchParams(location.search);
  const roomId = paramRoomId || params.get("room") || params.get("roomId") || location.state?.roomId;
  const [admission, setAdmission] = useState(null);
  useEffect(() => {
    receiveLockerToken();
    const uemail = params.get("uemail") || "";
    const uname = params.get("uname") || "";
    const uinitials = params.get("uinitials") || "";
    if (uname || uemail || uinitials) {
      try {
        localStorage.setItem(
          "connectvee_user",
          JSON.stringify({ displayName: uname, email: uemail, initials: uinitials }),
        );
      } catch { /* ignore */ }
    }
    let active = true;
    setAdmission(null);
    if (!roomId) {
      window.location.href = LOGIN_APP_URL;
      return;
    }
    roomFetch(roomId, "membership").then(async response => {
      if (!active) return;
      if (response.ok) {
        const member = await response.json();
        if (active) setAdmission({ roomId, member });
      } else {
        navigate(`/lobby/${encodeURIComponent(roomId)}${location.search}`, { replace: true });
      }
    }).catch(() => {
      if (active) navigate(`/lobby/${encodeURIComponent(roomId)}${location.search}`, { replace: true });
    });
    return () => { active = false; };
  }, [roomId, navigate, location.search]);
  if (!admission || admission.roomId !== roomId) {
    return (
      <ConnectVeeLoader
        fullscreen
        size="lg"
        message="Connecting to meeting..."
        submessage="Verifying room admission and identity"
      />
    );
  }
  return <AdmittedMeeting key={roomId + ":" + admission.member.user_id} admission={admission.member} authorizedRoom={roomId} />;
}

function AdmittedMeeting({ admission, authorizedRoom }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { roomId: paramRoomId } = useParams(); // from /join/:roomId

  // Read from query params (Dashboard redirect) or location.state or URL params
  const searchParams = new URLSearchParams(location.search);
  const meetingNameFromState =
    location.state?.meetingName || searchParams.get("meetingName") || searchParams.get("name") || "";
  const roomId = authorizedRoom;
  const isHost = admission.role === "host";
  const { theme, toggleTheme } = useTheme();

  const goBackToDashboard = useCallback(() => {
    window.location.href = `${LOGIN_APP_URL}/dashboard`;
  }, []);

  const lobbyHandoff =
    location.state?.lobbyAdmitted && location.state?.roomId === authorizedRoom
      ? location.state
      : null;

  // ── Permission states ──
  const [permissionsGranted, setPermissionsGranted] = useState(() => Boolean(lobbyHandoff));
  const [cameraAllowed, setCameraAllowed] = useState(() =>
    lobbyHandoff ? Boolean(lobbyHandoff.cameraAllowed) : null,
  );
  const [micAllowed, setMicAllowed] = useState(() =>
    lobbyHandoff ? Boolean(lobbyHandoff.micAllowed) : null,
  );
  const [insecureContext, setInsecureContext] = useState(!isMediaAvailable());
  const [permissionLoading, setPermissionLoading] = useState(false);
  const [enableCamera, setEnableCamera] = useState(() =>
    lobbyHandoff ? Boolean(lobbyHandoff.enableCamera) : true,
  );
  const [enableMic, setEnableMic] = useState(() =>
    lobbyHandoff ? Boolean(lobbyHandoff.enableMic) : true,
  );
  const [preJoinAudioDevices, setPreJoinAudioDevices] = useState([]);
  const [preJoinVideoDevices, setPreJoinVideoDevices] = useState([]);
  const [preJoinAudioId, setPreJoinAudioId] = useState(
    () => lobbyHandoff?.audioDeviceId || localStorage.getItem("connectvee_audio_device") || "",
  );
  const [preJoinVideoId, setPreJoinVideoId] = useState(
    () => lobbyHandoff?.videoDeviceId || localStorage.getItem("connectvee_video_device") || "",
  );
  const previewRef = useRef(null);
  const previewStreamRef = useRef(null);
  const handoffStreamRef = useRef(null);
  const [preJoinPreviewStream, setPreJoinPreviewStream] = useState(null);

  // ── Meeting & Independent Feature Panel states ──
  const [showAssistant, setShowAssistant] = useState(false);
  const [showRewind, setShowRewind] = useState(false);
  const [showCollaboration, setShowCollaboration] = useState(false);
  const [collapsedPanels, setCollapsedPanels] = useState({});
  const [mobilePanelTab, setMobilePanelTab] = useState(null);
  const [isMuted, setIsMuted] = useState(() => (lobbyHandoff ? !lobbyHandoff.enableMic : false));
  const [isVideoOff, setIsVideoOff] = useState(() => (lobbyHandoff ? !lobbyHandoff.enableCamera : false));
  const [showSidebar, setShowSidebar] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [meetingName, setMeetingName] = useState(
    meetingNameFromState || "Meeting",
  );
  const initialMode = resolveInitialMeetingMode(admission, searchParams.get("mode"));
  const [sessionMode, setSessionMode] = useState(initialMode);
  const inclusiveMode = sessionMode === "inclusive";
  const [inclusivePanelOpen, setInclusivePanelOpen] = useState(
    initialMode === "inclusive",
  );
  const [showModeLockedModal, setShowModeLockedModal] = useState(false);
  const [admittingIds, setAdmittingIds] = useState({});
  const [confirmedDisplayName, setConfirmedDisplayName] = useState(() => {
    const fromUname = (searchParams.get("uname") || "").trim();
    if (fromUname) return fromUname;
    const fromAdmission = (admission.name || "").trim();
    if (fromAdmission && fromAdmission !== "Host" && fromAdmission !== "Guest") return fromAdmission;
    try {
      const stored = JSON.parse(localStorage.getItem("connectvee_user") || "{}");
      if (stored?.displayName?.trim()) return stored.displayName.trim();
    } catch { /* ignore */ }
    return fromAdmission;
  });
  const [preJoinNameError, setPreJoinNameError] = useState("");
  const [showCaptions, setShowCaptions] = useState(() => {
    try {
      return localStorage.getItem("connectvee_captions") !== "false";
    } catch {
      return true;
    }
  });
  const toggleCaptions = useCallback(() => {
    setShowCaptions((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("connectvee_captions", next ? "true" : "false");
      } catch {}
      return next;
    });
  }, []);
  const [localStream, setLocalStream] = useState(null);
  const [remoteInclusiveStates, setRemoteInclusiveStates] = useState({});
  const [signedCaption, setSignedCaption] = useState(null);
  const [signedAudioStatus, setSignedAudioStatus] = useState("Audible to peers · Active");
  const [avatarSpeech, setAvatarSpeech] = useState([]);
  const [speechLanguage, setSpeechLanguageState] = useState(() => {
    try {
      const saved = localStorage.getItem("connectvee_speech_language");
      return saved && isSupportedRecognitionLanguage(saved) ? saved : "en-US";
    } catch {
      return "en-US";
    }
  });
  const [activeRecognitionLang, setActiveRecognitionLang] = useState(() =>
    resolveRecognitionLocale("en-US", "en-US", typeof navigator !== "undefined" ? navigator.language : ""),
  );
  const [translationTarget, setTranslationTargetState] = useState(() => {
    try {
      return localStorage.getItem("connectvee_caption_translate") || "";
    } catch {
      return "";
    }
  });
  const [translationStatus, setTranslationStatus] = useState("");
  const lastReliableLangRef = useRef(activeRecognitionLang);
  const finalizedCaptionKeysRef = useRef(new Set());
  const setSpeechLanguage = useCallback((nextLang) => {
    if (!isSupportedRecognitionLanguage(nextLang)) {
      setSpeechStatus(`Unsupported speech language: ${nextLang}`);
      return;
    }
    setSpeechLanguageState(nextLang);
    if (nextLang !== "auto") {
      lastReliableLangRef.current = nextLang;
      setActiveRecognitionLang(nextLang);
    }
    try {
      localStorage.setItem("connectvee_speech_language", nextLang);
    } catch { /* ignore */ }
  }, []);
  const setTranslationTarget = useCallback((nextTarget) => {
    setTranslationTargetState(nextTarget);
    setTranslationStatus("");
    try {
      localStorage.setItem("connectvee_caption_translate", nextTarget);
    } catch { /* ignore */ }
  }, []);
  const [speechStatus, setSpeechStatus] = useState("Waiting for microphone");
  const speechSequence = useRef(0);
  const speechControlRef = useRef(null);
  const signedAudioPlaying = useRef(false);
  const mutedPreference = useRef(isMuted);
  mutedPreference.current = isMuted;
  const speechInProgress = useRef(false);

  const refreshMicrophone = useCallback(() => {
    syncMeetingMicrophone(streamRef.current, {
      muted: mutedPreference.current,
      replaying: replayingRef.current,
      signedPlayback: signedAudioPlaying.current,
    });
  }, []);
  const applyPlayback = useCallback((reason, playing) => {
    const wasSuppressed = signedAudioPlaying.current || replayingRef.current;
    if (reason === "sign") signedAudioPlaying.current = playing;
    else replayingRef.current = playing;
    const suppressed = signedAudioPlaying.current || replayingRef.current;
    refreshMicrophone();
    if (wasSuppressed !== suppressed) speechControlRef.current?.(suppressed);
  }, [refreshMicrophone]);

  const handleSignedPlayback = useCallback((playing) => {
    applyPlayback("sign", playing);
  }, [applyPlayback]);
  const handleReplayPlayback = useCallback((playing) => {
    applyPlayback("rewind", playing);
  }, [applyPlayback]);
  const canReadSign = useCallback(() => !speechInProgress.current && !replayingRef.current, []);

  // ── Chat state ──
  const [chatMessages, setChatMessages] = useState([]);
  const [showChat, setShowChat] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const chatVisibleRef = useRef(false);
  chatVisibleRef.current = Boolean(showChat && !collapsedPanels.chat);

  // ── Layout state ──
  const [isRewindExpanded, setIsRewindExpanded] = useState(true);
  const [assistantSession, setAssistantSession] = useState(0);
  const [videoGridWidth, setVideoGridWidth] = useState(null);
  const handleVideoGridWidthChange = useCallback((nextWidth) => {
    setVideoGridWidth((prev) => (prev === nextWidth ? prev : nextWidth));
  }, []);

  // ── Mode Lock Handling (Lobby selection stays locked throughout active meeting) ──
  const handleToggleInclusive = useCallback(() => {
    if (!permissionsGranted) {
      setSessionMode((prev) => {
        const next = prev === "inclusive" ? "normal" : "inclusive";
        setInclusivePanelOpen(next === "inclusive");
        return next;
      });
      return;
    }
    setShowModeLockedModal(true);
  }, [permissionsGranted]);

  // ── Independent Feature Panel Toggles (opening one preserves all other open panels) ──
  const handleSetActiveFeature = useCallback((featureAction) => {
    const resolved = typeof featureAction === "function" ? featureAction(null) : featureAction;
    if (resolved === "AI Assistant") {
      setShowAssistant((prev) => {
        const next = !prev;
        if (next) {
          setAssistantSession((s) => s + 1);
          setCollapsedPanels((c) => ({ ...c, assistant: false }));
          setMobilePanelTab("assistant");
        }
        return next;
      });
    } else if (resolved === "Rewind") {
      setShowRewind((prev) => {
        const next = !prev;
        if (next) {
          setCollapsedPanels((c) => ({ ...c, rewind: false }));
          setIsRewindExpanded(true);
          setMobilePanelTab("rewind");
        }
        return next;
      });
    } else if (resolved === "Collaboration") {
      setShowCollaboration((prev) => !prev);
    }
  }, []);

  const handleToggleSidebar = useCallback(() => {
    setShowSidebar((prev) => {
      const next = !prev;
      if (next) {
        setCollapsedPanels((c) => ({ ...c, people: false }));
        setMobilePanelTab("people");
      }
      return next;
    });
  }, []);

  const handleToggleChat = useCallback(() => {
    setShowChat((prev) => {
      const next = !prev;
      if (next) {
        setCollapsedPanels((c) => ({ ...c, chat: false }));
        setMobilePanelTab("chat");
      }
      setUnreadChat(0);
      return next;
    });
  }, []);

  const activeFeature = showCollaboration
    ? "Collaboration"
    : showRewind
      ? "Rewind"
      : showAssistant
        ? "AI Assistant"
        : null;

  // ── Emoji reaction state ──
  const [emojiBursts, setEmojiBursts] = useState([]);
  const [participantEmojis, setParticipantEmojis] = useState({}); // { participantId: { emoji, ts } }

  // ── Lobby / Join Request state (host only) ──
  const [joinRequests, setJoinRequests] = useState([]); // [{ user_id, name, mode, requested_at }]
  const joinRequestPollRef = useRef(null);

  // Server-verified peerId + immutable host role; confirmedDisplayName is purely presentational
  const peerId = admission.user_id;
  const resolvedName = confirmedDisplayName.trim() || admission.name || (isHost ? "Host" : "Participant");
  const displayName = isHost ? (resolvedName === "Host" ? "You (Host)" : resolvedName) : resolvedName;
  const [collabStatus, setCollabStatus] = useState("idle"); // "idle" | "loading" | "ready" | "error"
  const [collabRetryKey, setCollabRetryKey] = useState(0);
  const [collaborationTicket, setCollaborationTicket] = useState(null);
  const [collabInvite, setCollabInvite] = useState(null);
  const [collabRespondBusy, setCollabRespondBusy] = useState("");
  const [collabPresenceNotice, setCollabPresenceNotice] = useState(null);
  const collabPresenceTimerRef = useRef(null);
  const collabPresenceSentRef = useRef(false);
  const collabPresenceSeenRef = useRef(new Map());
  const collabInviteRef = useRef(null);
  const collabIframeRef = useRef(null);

  useEffect(() => {
    collabInviteRef.current = collabInvite;
    const win = collabIframeRef.current?.contentWindow;
    if (win && collabInvite) {
      try {
        const targetOrigin = new URL(COLLAB_APP_URL, window.location.href).origin;
        win.postMessage({ type: "cv-collab-room-state", roomId, state: collabInvite }, targetOrigin);
      } catch { /* ignore */ }
    }
  }, [collabInvite, roomId]);

  useEffect(() => {
    if (!roomId) return;
    let active = true;
    roomFetch(roomId, "collaboration-state")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setCollabInvite((prev) =>
          prev && prev.revision > data.revision ? prev : data,
        );
      })
      .catch(() => {});
    return () => { active = false; };
  }, [roomId]);

  useEffect(() => {
    const collabOrigin = new URL(COLLAB_APP_URL, window.location.href).origin;
    const onMessage = async (event) => {
      if (event.origin !== collabOrigin || event.data?.roomId !== roomId) return;
      const msgType = event.data?.type;
      if (msgType === "cv-collab-request-state") {
        if (event.source && collabInviteRef.current) {
          try {
            event.source.postMessage(
              { type: "cv-collab-room-state", roomId, state: collabInviteRef.current },
              event.origin,
            );
          } catch { /* ignore */ }
        }
      } else if (msgType === "cv-collab-doc-shared" && isHost) {
        try {
          await roomFetch(roomId, "collaboration-share", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              document_title: event.data?.documentTitle || "Shared Collaboration Document",
              file_id: event.data?.fileId || null,
              share_type: "document",
            }),
          });
        } catch { /* ignore */ }
      } else if (msgType === "cv-collab-whiteboard-shared" && isHost) {
        try {
          await roomFetch(roomId, "collaboration-share", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              document_title: event.data?.documentTitle || "Shared Whiteboard",
              share_type: "whiteboard",
            }),
          });
        } catch { /* ignore */ }
      } else if (msgType === "cv-collab-access-action" && isHost) {
        try {
          const res = await roomFetch(roomId, "collaboration-access", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              member_id: event.data?.targetMemberId,
              action: event.data?.action,
            }),
          });
          if (res.ok) {
            const updated = await res.json().catch(() => null);
            if (updated?.members && collabInviteRef.current) {
              setCollabInvite((prev) => (prev ? { ...prev, members: updated.members } : prev));
            }
          }
        } catch { /* ignore */ }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [roomId, isHost]);

  const handleCollabRespond = useCallback(async (action) => {
    setCollabRespondBusy(action);
    try {
      const res = await roomFetch(roomId, "collaboration-respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setCollabInvite((prev) => (prev && prev.revision > data.revision ? prev : data));
        if (action === "accept") {
          setShowCollaboration(true);
        }
      } else if (res.status === 403) {
        setMeetingNotice(data?.detail || "Collaboration access was revoked by the host.");
        setTimeout(() => setMeetingNotice(""), 4000);
      }
    } finally {
      setCollabRespondBusy("");
    }
  }, [roomId]);

  useEffect(() => {
    if (!showCollaboration) {
      setCollaborationTicket(null);
      setCollabStatus("idle");
      return;
    }
    let active = true;
    setCollabStatus("loading");
    getRoomTicket(roomId, "collaboration-ticket")
      .then((ticket) => {
        if (active) setCollaborationTicket(ticket);
      })
      .catch(() => {
        if (active) {
          setCollaborationTicket(null);
          setCollabStatus("error");
        }
      });
    return () => {
      active = false;
    };
  }, [showCollaboration, roomId, collabRetryKey]);

  useEffect(() => {
    if (!showCollaboration || !collaborationTicket || collabStatus !== "loading") return;
    const timer = setTimeout(() => {
      setCollabStatus((prev) => (prev === "loading" ? "error" : prev));
    }, 10000);
    return () => clearTimeout(timer);
  }, [showCollaboration, collaborationTicket, collabStatus]);

  // Remote media state
  const [remoteVideoStates, setRemoteVideoStates] = useState({});
  const [remoteAudioStates, setRemoteAudioStates] = useState({});

  const [recordingConsent, setRecordingConsent] = useState(null);
  const recordingConsentRef = useRef(null);
  const excludeUnconsentedRef = useRef(false);
  const consentedTranscriptRef = useRef([]);
  const [preJoinRecPref, setPreJoinRecPref] = useState(() => {
    const param = new URLSearchParams(window.location.search).get("recConsent");
    if (param === "1") return true;
    if (param === "0") return false;
    return null;
  });
  const preJoinRecAppliedRef = useRef(false);
  const recordingGrantRef = useRef(null);
  const recordingTranscriptStart = useRef(0);
  const finishedTranscript = useRef([]);
  const leavingRef = useRef(false);
  const [isRecording, setIsRecording] = useState(false);
  const [personalRewindStream, setPersonalRewindStream] = useState(null);
  const personalRewindMixRef = useRef(null);
  const recordingMixRef = useRef(null);
  const replayingRef = useRef(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveLockerLocked, setSaveLockerLocked] = useState(false);
  const [saveLockerHasPassword, setSaveLockerHasPassword] = useState(false);
  const [saveUnlockPassword, setSaveUnlockPassword] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showLockerChoiceModal, setShowLockerChoiceModal] = useState(false);
  const [openLockerAfterMeeting, setOpenLockerAfterMeeting] = useState(false);
  const [meetingNotice, setMeetingNotice] = useState("");
  const [participantNames, setParticipantNames] = useState({});
  const [speakingPeers, setSpeakingPeers] = useState({});
  const [captionsList, setCaptionsList] = useState([]);
  const [activeDeviceIds, setActiveDeviceIds] = useState({ audio: "", video: "" });
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const screenTrackRef = useRef(null);
  const [pinnedParticipantId, setPinnedParticipantId] = useState(null);
  const [meetingSeconds, setMeetingSeconds] = useState(0);
  const [showEndConfirmModal, setShowEndConfirmModal] = useState(false);
  const [meetingEndedState, setMeetingEndedState] = useState(false);
  const [audioSpeakingPeers, setAudioSpeakingPeers] = useState({});

  useEffect(() => {
    if (showCollaboration) {
      document.title = "ConnectVee · Collaboration";
    } else if (!permissionsGranted) {
      document.title = "ConnectVee · Join Meeting";
    } else if (meetingEndedState) {
      document.title = "ConnectVee · Meeting Ended";
    } else {
      document.title = "ConnectVee · Meeting";
    }
  }, [showCollaboration, permissionsGranted, meetingEndedState]);

  // ── AI Assistant transcript (reactive state for AIAssistantPanel) ──
  const [meetingTranscript, setMeetingTranscript] = useState([]);

  const videoRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const mediaStopTimerRef = useRef(null);
  const pendingMediaRef = useRef(null);
  const meetingContainerRef = useRef(null); // ref for canvas capture of the meeting UI
  const chunksRef = useRef([]);
  const canvasRef = useRef(null); // kept for any external usage

  // Canvas-based full-screen capture for recording + Rewind (captures entire meeting UI, excluding non-consenting tiles)
  const { startCapture, stopCapture } =
    useCanvasCapture(meetingContainerRef, { excludeUnconsentedRef });

  const transcriptLinesRef = useRef([]);
  useEffect(() => {
    transcriptLinesRef.current = [];
    finalizedCaptionKeysRef.current.clear();
    setMeetingTranscript([]);
    setChatMessages([]);
    setCaptionsList([]);
  }, [roomId]);

  const translateCaptionEntry = useCallback(
    async (entryId, text, sourceLang, targetLang) => {
      if (!targetLang || !roomId || !text) return;
      const sourceBase = String(sourceLang || "auto").split("-")[0].toLowerCase();
      if (sourceBase === targetLang) return;
      try {
        const res = await roomFetch(roomId, "translate-caption", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: text.slice(0, 1000),
            source_language: sourceBase || "auto",
            target_language: targetLang,
          }),
        });
        if (!res.ok) {
          if (res.status === 503) {
            setTranslationStatus("Translation unavailable (server translation key not configured). Showing original captions.");
          } else if (res.status === 400) {
            setTranslationStatus("Selected translation language pair is not supported. Showing original captions.");
          }
          return;
        }
        const data = await res.json();
        const translatedText = typeof data?.translated_text === "string" ? data.translated_text.trim() : "";
        if (!translatedText) return;
        setTranslationStatus("");
        setCaptionsList((prev) =>
          prev.map((item) =>
            item.id === entryId
              ? { ...item, translatedText, translatedLang: targetLang.toUpperCase() }
              : item,
          ),
        );
      } catch {
        setTranslationStatus("Translation temporarily unavailable. Showing original captions.");
      }
    },
    [roomId],
  );

  const appendTranscript = useCallback(
    (senderId, rawText, name, direction = "speech", meta = {}) => {
      if (typeof senderId !== "string" || typeof rawText !== "string") return;
      const text = normalizeCaptionText(rawText);
      if (!text) return;
      const isFinal = meta.isFinal !== false;
      const utteranceId = meta.utteranceId ? String(meta.utteranceId) : null;
      const serverTs = typeof meta.serverTs === "number" ? meta.serverTs : Date.now();
      const language = meta.language || lastReliableLangRef.current || "en-US";
      const languageSource = meta.languageSource || "selected";

      let speakerName = name || senderId;
      if (senderId === peerId) {
        speakerName = displayName || (isHost ? "Host" : "Guest");
      }
      const displaySpeaker = direction === "sign" ? `${speakerName} (signed)` : speakerName;
      const now = new Date(serverTs);
      const timestamp = `[${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}]`;
      const timeDisplay = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

      const captionId = ++speechSequence.current;
      let shouldCommitFinal = isFinal;
      if (isFinal && utteranceId) {
        const key = `${senderId}:${utteranceId}`;
        if (finalizedCaptionKeysRef.current.has(key)) {
          shouldCommitFinal = false;
        }
      }

      setCaptionsList((prev) =>
        upsertCaptionEntry(
          prev,
          {
            id: captionId,
            senderId,
            speaker: speakerName,
            text,
            direction,
            time: timeDisplay,
            serverTs,
            isFinal,
            utteranceId,
            language,
            languageSource,
          },
          finalizedCaptionKeysRef.current,
        ),
      );

      if (!shouldCommitFinal) {
        // Interim captions update the live bar only and never pollute saved transcripts or sign queues.
        return;
      }

      const line = `${timestamp} ${displaySpeaker}: ${text}`;
      transcriptLinesRef.current.push(line);
      if (
        recordingConsentRef.current?.active &&
        recordingConsentRef.current?.votes?.[senderId] === true
      ) {
        consentedTranscriptRef.current.push(line);
      }
      setMeetingTranscript((prev) => [
        ...prev,
        { speaker: displaySpeaker, text, time: timeDisplay, language },
      ]);

      const speakerKey = senderId === peerId ? "host" : senderId;
      setSpeakingPeers((prev) => ({ ...prev, [speakerKey]: true }));
      setTimeout(() => {
        setSpeakingPeers((prev) => {
          if (!prev[speakerKey]) return prev;
          const copy = { ...prev };
          delete copy[speakerKey];
          return copy;
        });
      }, 2500);

      if (direction === "speech") {
        const caption = { id: captionId, text, speaker: speakerName, language };
        setAvatarSpeech((previous) => [...previous.slice(-11), caption]);
        if (translationTarget) {
          void translateCaptionEntry(captionId, text, language, translationTarget);
        }
      }
    },
    [peerId, isHost, displayName, translationTarget, translateCaptionEntry],
  );

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.mockSpeech = (text) => appendTranscript(peerId, text);
    return () => {
      delete window.mockSpeech;
    };
  }, [appendTranscript, peerId]);

  // ── WebRTC ──
  const getLocalStream = useCallback(() => streamRef.current, []);

  const handleAppMessage = useCallback(
    (message) => {
      if (message.appType === "room-recording-state") {
        setRecordingConsent((previous) =>
          previous && previous.revision > message.revision ? previous : message,
        );
      } else if (message.appType === "room-collaboration-state") {
        setCollabInvite((prev) =>
          prev && prev.revision > message.revision ? prev : message,
        );
        if (!isHost && message.myStatus === "revoked") {
          setShowCollaboration(false);
          setCollaborationTicket(null);
          setCollabStatus("idle");
          setMeetingNotice("Your collaboration access was revoked by the host.");
          setTimeout(() => setMeetingNotice(""), 4500);
        }
      } else if (message.appType === "room-collaboration-presence") {
        if (message.roomId && message.roomId !== roomId) return;
        if (!message.memberId || message.memberId === peerId) return;
        const action = message.action === "left" ? "left" : "joined";
        const memberName = (message.memberName || "A participant").trim();
        const dedupeKey = `${message.memberId}:${action}`;
        const now = Date.now();
        const lastSeen = collabPresenceSeenRef.current.get(dedupeKey) || 0;
        if (now - lastSeen < 4000) return;
        collabPresenceSeenRef.current.set(dedupeKey, now);
        const text =
          action === "joined"
            ? `${memberName} opened Collaboration`
            : `${memberName} left Collaboration`;
        setCollabPresenceNotice({ id: `${dedupeKey}:${now}`, memberName, action, text });
        if (collabPresenceTimerRef.current) clearTimeout(collabPresenceTimerRef.current);
        collabPresenceTimerRef.current = setTimeout(() => {
          setCollabPresenceNotice(null);
          collabPresenceTimerRef.current = null;
        }, 4500);
      } else if (message.appType === "media-update") {
        const {
          sender,
          senderName,
          isVideoOff: remoteVideoOff,
          isMuted: remoteMuted,
          inclusiveMode: remoteInclusiveMode,
        } = message;

        if (senderName) {
          setParticipantNames((prev) => ({ ...prev, [sender]: senderName }));
        }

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
      } else if (message.appType === "host-mute-all") {
        if (!isHost) {
          mutedPreference.current = true;
          refreshMicrophone();
          setIsMuted(true);
          setMeetingNotice(`${message.senderName || "Host"} muted participants`);
          setTimeout(() => setMeetingNotice(""), 3500);
        }
      } else if (message.appType === "media-state-request") {
        // A new peer is asking for our current media state — reply directly
        sendMessage("media-update", { isVideoOff, isMuted, inclusiveMode, senderName: displayName });
      } else if (message.appType === "speech") {
        appendTranscript(message.sender, message.text, message.senderName, "speech", {
          isFinal: message.isFinal !== false,
          utteranceId: message.utteranceId,
          language: message.language,
          languageSource: message.languageSource,
          serverTs: message.serverTs,
        });
      } else if (message.appType === "inclusive-sign-caption") {
        if (typeof message.id === "string" && typeof message.text === "string") {
          setSignedCaption(message);
          appendTranscript(message.sender, message.text, message.senderName, "sign");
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
        if (!chatVisibleRef.current) {
          setUnreadChat((prev) => prev + 1);
        }
      } else if (message.appType === "mode-locked-error") {
        setShowModeLockedModal(true);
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
              email: message.userEmail || null,
              meetingName: message.meetingName || meetingName,
              mode: message.mode || "normal",
              requested_at:
                message.requestedAt ||
                new Date().toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                }),
            },
          ];
        });
      } else if (message.type === "join-request-cancelled") {
        setJoinRequests((prev) => prev.filter((r) => r.user_id !== message.userId));
      }
    },
    [appendTranscript, displayName, inclusiveMode, isMuted, isVideoOff, meetingName],
  );

  // ── Host: Poll for pending join requests (syncs cancelled/expired too) ──
  useEffect(() => {
    if (!isHost || !roomId || !permissionsGranted) return;
    const poll = async () => {
      try {
        const res = await roomFetch(roomId, "pending");
        if (res.status === 404) {
          if (joinRequestPollRef.current) {
            clearInterval(joinRequestPollRef.current);
            joinRequestPollRef.current = null;
          }
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.requests)) {
          setJoinRequests(data.requests);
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
      setAdmittingIds((prev) => ({ ...prev, [userId]: "approving" }));
      try {
        const response = await roomFetch(roomId, `approve/${encodeURIComponent(userId)}`, {
          method: "POST",
        });
        if (!response.ok) throw new Error("Admission operation denied");
        setJoinRequests((prev) => prev.filter((r) => r.user_id !== userId));
      } catch (err) {
        console.error("Approve error:", err);
        setMeetingNotice("Could not admit participant. Please retry.");
        setTimeout(() => setMeetingNotice(""), 3500);
      } finally {
        setAdmittingIds((prev) => {
          const copy = { ...prev };
          delete copy[userId];
          return copy;
        });
      }
    },
    [roomId],
  );

  const handleRejectJoin = useCallback(
    async (userId) => {
      setAdmittingIds((prev) => ({ ...prev, [userId]: "declining" }));
      try {
        const response = await roomFetch(roomId, `reject/${encodeURIComponent(userId)}`, {
          method: "POST",
        });
        if (!response.ok) throw new Error("Admission operation denied");
        setJoinRequests((prev) => prev.filter((r) => r.user_id !== userId));
      } catch (err) {
        console.error("Reject error:", err);
        setMeetingNotice("Could not decline participant request. Please retry.");
        setTimeout(() => setMeetingNotice(""), 3500);
      } finally {
        setAdmittingIds((prev) => {
          const copy = { ...prev };
          delete copy[userId];
          return copy;
        });
      }
    },
    [roomId],
  );

  const {
    peers,
    connected,
    reconnecting,
    networkQuality,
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

  // Track meeting duration once connected
  useEffect(() => {
    if (!permissionsGranted || !connected) return;
    const iv = setInterval(() => setMeetingSeconds((s) => s + 1), 1000);
    return () => clearInterval(iv);
  }, [permissionsGranted, connected]);

  // Persistent active-speaker audio energy monitor (single AudioContext; never tears down active peer audio)
  const speakerCtxRef = useRef(null);
  const speakerAnalysersRef = useRef(new Map());

  useEffect(() => {
    const analysers = speakerAnalysersRef.current;
    return () => {
      for (const entry of analysers.values()) {
        try { entry.src.disconnect(); } catch { /* ignore */ }
      }
      analysers.clear();
      if (speakerCtxRef.current && speakerCtxRef.current.state !== "closed") {
        try { speakerCtxRef.current.close(); } catch { /* ignore */ }
      }
      speakerCtxRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!permissionsGranted) return undefined;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return undefined;

    const desired = new Map();
    if (localStream && !isMuted) {
      const localTrack = localStream.getAudioTracks?.().find((t) => t.readyState === "live" && t.enabled);
      if (localTrack) desired.set(userId, localTrack);
    }
    Object.entries(peers).forEach(([pid, peerData]) => {
      if (!remoteAudioStates[pid] && peerData?.stream) {
        const remoteTrack = peerData.stream.getAudioTracks?.().find((t) => t.readyState === "live" && t.enabled);
        if (remoteTrack) desired.set(pid, remoteTrack);
      }
    });

    const map = speakerAnalysersRef.current;

    // Remove stale or replaced entries only
    for (const [id, entry] of map.entries()) {
      const targetTrack = desired.get(id);
      if (!targetTrack || targetTrack.id !== entry.trackId) {
        try { entry.src.disconnect(); } catch { /* ignore */ }
        map.delete(id);
      }
    }

    if (desired.size > 0) {
      if (!speakerCtxRef.current || speakerCtxRef.current.state === "closed") {
        try {
          speakerCtxRef.current = new AudioCtx();
        } catch {
          return undefined;
        }
      }
      const ctx = speakerCtxRef.current;
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      for (const [id, track] of desired.entries()) {
        if (map.has(id)) continue;
        try {
          const src = ctx.createMediaStreamSource(new MediaStream([track]));
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          src.connect(analyser);
          map.set(id, {
            trackId: track.id,
            analyser,
            src,
            buf: new Uint8Array(analyser.frequencyBinCount),
          });
        } catch {
          // Ignore browser audio context restrictions for individual tracks
        }
      }
    }

    if (map.size === 0) {
      const clearRaf = requestAnimationFrame(() => setAudioSpeakingPeers({}));
      return () => cancelAnimationFrame(clearRaf);
    }

    const interval = setInterval(() => {
      const active = {};
      for (const [id, entry] of map.entries()) {
        entry.analyser.getByteFrequencyData(entry.buf);
        let sum = 0;
        for (let j = 0; j < entry.buf.length; j++) sum += entry.buf[j];
        const avg = entry.buf.length ? sum / entry.buf.length : 0;
        if (avg > 14) active[id] = true;
      }
      setAudioSpeakingPeers((prev) => {
        const prevKeys = Object.keys(prev).sort().join(",");
        const nextKeys = Object.keys(active).sort().join(",");
        return prevKeys === nextKeys ? prev : active;
      });
    }, 320);

    return () => clearInterval(interval);
  }, [permissionsGranted, localStream, isMuted, peers, remoteAudioStates, userId]);

  useEffect(() => {
    if (!connected) {
      setSignedCaption(null);
      setAvatarSpeech([]);
    }
  }, [connected, roomId]);

  // Update meeting name & participant names from room info
  useEffect(() => {
    if (roomInfo?.name && !meetingNameFromState) {
      setMeetingName(roomInfo.name);
    }
    if (roomInfo?.names) {
      setParticipantNames((prev) => ({ ...roomInfo.names, ...prev }));
    }
    if (roomInfo?.modes) {
      setRemoteInclusiveStates((prev) => {
        const next = { ...prev };
        for (const [uid, mode] of Object.entries(roomInfo.modes)) {
          next[uid] = mode === "inclusive";
        }
        return next;
      });
    }
    if (roomInfo?.mode === "inclusive" || roomInfo?.mode === "normal") {
      setSessionMode(roomInfo.mode);
      setInclusivePanelOpen(roomInfo.mode === "inclusive");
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
      sendMessage("media-update", { isVideoOff, isMuted, inclusiveMode, senderName: displayName });
    }
  }, [connected, isVideoOff, isMuted, inclusiveMode, displayName, sendMessage, peerCount]);

  // When we first connect, explicitly request media state from all existing peers
  // so we don't rely solely on broadcast timing
  useEffect(() => {
    if (connected) {
      sendMessage("media-state-request", {});
    }
  }, [connected, sendMessage]);

  // Announce Collaboration workspace join/leave to other participants in the room (deduplicated)
  useEffect(() => {
    if (!connected) return;
    if (showCollaboration && collabStatus === "ready") {
      if (!collabPresenceSentRef.current) {
        collabPresenceSentRef.current = true;
        sendMessage("collaboration-presence", { state: "joined" });
      }
    } else if (!showCollaboration && collabPresenceSentRef.current) {
      collabPresenceSentRef.current = false;
      sendMessage("collaboration-presence", { state: "left" });
    }
  }, [connected, showCollaboration, collabStatus, sendMessage]);

  useEffect(() => {
    return () => {
      if (collabPresenceTimerRef.current) {
        clearTimeout(collabPresenceTimerRef.current);
        collabPresenceTimerRef.current = null;
      }
    };
  }, []);

  // Connect to SpeechRecognition
  useEffect(() => {
    if (!permissionsGranted || !connected || isMuted) {
      setSpeechStatus(isMuted ? "Microphone muted" : "Waiting for microphone and room");
      return;
    }

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    let fallback = null;
    let stopped = false;
    const effectiveLocale = resolveRecognitionLocale(
      speechLanguage,
      lastReliableLangRef.current,
      typeof navigator !== "undefined" ? navigator.language : "",
    );
    const suppressed = () => signedAudioPlaying.current || replayingRef.current || mutedPreference.current;
    const sessionPrefix = `${Date.now().toString(36)}`;
    let utteranceCounter = 0;
    let activeInterimId = null;
    let lastInterimSentAt = 0;

    const resolveLanguageMeta = (text, isFinal) => {
      if (speechLanguage !== "auto") {
        return { language: effectiveLocale, languageSource: "selected" };
      }
      const detected = detectCaptionLanguage(text, lastReliableLangRef.current);
      if (isFinal && detected.source === "detected" && detected.language !== lastReliableLangRef.current) {
        lastReliableLangRef.current = detected.language;
        setActiveRecognitionLang(detected.language);
      }
      return { language: detected.language, languageSource: detected.source };
    };

    const commit = (text, { isFinal = true, utteranceId = null } = {}) => {
      if (stopped || suppressed()) return;
      const cleaned = normalizeCaptionText(text);
      if (!cleaned) return;
      const uid = utteranceId || `${sessionPrefix}-${++utteranceCounter}`;
      const { language, languageSource } = resolveLanguageMeta(cleaned, isFinal);
      const nowMs = Date.now();
      appendTranscript(peerId, cleaned, displayName, "speech", {
        isFinal,
        utteranceId: uid,
        language,
        languageSource,
        serverTs: nowMs,
      });
      if (isFinal || nowMs - lastInterimSentAt >= 250) {
        lastInterimSentAt = nowMs;
        sendMessage("speech", {
          text: cleaned,
          isFinal,
          utteranceId: uid,
          language,
          languageSource,
        });
      }
    };
    const startFallback = () => {
      if (fallback || stopped) return;
      const track = streamRef.current?.getAudioTracks().find(t => t.readyState === "live");
      if (!track) { setSpeechStatus("Waiting for microphone"); return; }
      try {
        fallback = startWavSpeechFallback(track, {
          suppressed,
          request: (bytes, signal) => roomFetch(roomId, "speech-audio?language=" + encodeURIComponent(effectiveLocale), {
            method: "POST", headers: { "Content-Type": "audio/wav" }, body: bytes, signal,
          }),
          onText: (t) => commit(t, { isFinal: true }),
          onStatus: setSpeechStatus,
          onVoice: (active) => { speechInProgress.current = active; },
        });
      } catch { setSpeechStatus("Microphone fallback unavailable"); }
    };
    if (!SpeechRecognition) {
      startFallback();
      speechControlRef.current = (playing) => { if (playing) fallback?.cancel(); };
      return () => {
        stopped = true; fallback?.stop(); speechControlRef.current = null;
        speechInProgress.current = false;
      };
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = effectiveLocale;

    const startRecognition = () => {
      const track = streamRef.current?.getAudioTracks().find((audio) => audio.readyState === "live" && audio.enabled);
      if (!track) {
        setSpeechStatus("Waiting for microphone");
        return;
      }
      if (signedAudioPlaying.current || replayingRef.current) return;
      try {
        recognition.start(track);
      } catch (error) {
        if (!(error instanceof TypeError) && error.name !== "NotSupportedError") throw error;
        recognition.start();
      }
    };

    let isStopped = false;
    let restartAllowed = true;
    let restartTimer = null;
    let restartDelayMs = 200;
    let backoffNextRestart = false;

    const scheduleRestart = () => {
      if (isStopped || !restartAllowed || signedAudioPlaying.current || replayingRef.current || restartTimer !== null) return;
      const delay = backoffNextRestart ? restartDelayMs : 200;
      if (backoffNextRestart) {
        restartDelayMs = Math.min(restartDelayMs * 2, 8000);
        backoffNextRestart = false;
      }

      restartTimer = window.setTimeout(() => {
        restartTimer = null;
        if (isStopped || !restartAllowed) return;
        try {
          startRecognition();
        } catch (error) {
          console.warn("Speech recognition restart failed:", error);
          scheduleRestart();
        }
      }, delay);
    };

    recognition.onstart = () => setSpeechStatus("Listening");
    recognition.onspeechstart = () => { speechInProgress.current = true; };
    recognition.onspeechend = () => { speechInProgress.current = false; };
    recognition.onresult = (event) => {
      if (isStopped || signedAudioPlaying.current || replayingRef.current) return;
      restartDelayMs = 200;
      backoffNextRestart = false;
      let interimBuf = "";
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const result = event.results[i];
        const transcript = result?.[0]?.transcript || "";
        if (result.isFinal) {
          const text = transcript.trim();
          const finalUid = activeInterimId || `${sessionPrefix}-r${i}`;
          activeInterimId = null;
          if (text) {
            commit(text, { isFinal: true, utteranceId: finalUid });
          }
        } else {
          interimBuf += transcript;
        }
      }
      const trimmedInterim = interimBuf.trim();
      if (trimmedInterim) {
        if (!activeInterimId) {
          activeInterimId = `${sessionPrefix}-i${++utteranceCounter}`;
        }
        commit(trimmedInterim, { isFinal: false, utteranceId: activeInterimId });
      }
    };

    recognition.onerror = (event) => {
      if (event.error === "aborted" || event.error === "no-speech") {
        backoffNextRestart = false;
        return;
      }
      setSpeechStatus("Recognition error · " + event.error);
      console.error("Speech recognition error:", event.error);
      if (["not-allowed", "service-not-allowed", "network", "audio-capture"].includes(event.error)) {
        restartAllowed = false;
        clearTimeout(restartTimer);
        restartTimer = null;
        speechInProgress.current = false;
        try { recognition.abort(); } catch {}
        startFallback();
      }
    };

    recognition.onend = () => {
      speechInProgress.current = false;
      if (connected && !isMuted) scheduleRestart();
    };

    speechControlRef.current = (playing) => {
      if (playing) {
        fallback?.cancel();
        speechInProgress.current = false;
        clearTimeout(restartTimer);
        restartTimer = null;
        setSpeechStatus("Paused during sign read-aloud");
        try { recognition.abort(); } catch { /* already stopped */ }
      } else {
        scheduleRestart();
      }
    };

    setSpeechStatus("Starting");
    try {
      startRecognition();
    } catch (error) {
      console.error("Speech recognition start failed:", error);
      scheduleRestart();
    }

    return () => {
      stopped = true;
      fallback?.stop();
      isStopped = true;
      restartAllowed = false;
      if (restartTimer !== null) {
        clearTimeout(restartTimer);
        restartTimer = null;
      }
      speechControlRef.current = null;
      recognition.onend = null;
      recognition.onstart = null;
      recognition.onspeechstart = null;
      recognition.onspeechend = null;
      speechInProgress.current = false;
      recognition.onresult = null;
      recognition.onerror = null;
      try {
        recognition.abort();
      } catch (error) {
        console.debug("Speech recognition stop ignored:", error);
      }
    };
  }, [
    permissionsGranted,
    connected,
    isMuted,
    appendTranscript,
    sendMessage,
    peerId,
    localStream,
    speechLanguage,
    activeRecognitionLang,
    displayName,
    roomId,
  ]);

  // Clear pinned participant automatically if they leave the meeting
  useEffect(() => {
    if (!pinnedParticipantId) return;
    if (pinnedParticipantId === userId) return;
    if (!(pinnedParticipantId in peers)) {
      const clearRaf = requestAnimationFrame(() => setPinnedParticipantId(null));
      return () => cancelAnimationFrame(clearRaf);
    }
    return undefined;
  }, [peers, pinnedParticipantId, userId]);

  // Build participants list from real peers
  const participants = [
    {
      id: userId,
      name: displayName,
      label: isHost ? "YOU (HOST)" : displayName.toUpperCase(),
      isHost,
      isLocal: true,
      initials: displayName.charAt(0).toUpperCase(),
      inclusiveMode,
    },
    ...Object.entries(peers).map(([pid, peerData]) => {
      const resolvedName = participantNames[pid] || (pid.startsWith("host-") ? "Host" : pid);
      const parts = resolvedName.trim().split(/\s+/);
      const pInitials = ((parts[0]?.[0] || "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "P";
      return {
        id: pid,
        name: resolvedName,
        label: resolvedName.toUpperCase(),
        isHost: pid.startsWith("host-"),
        isLocal: false,
        initials: pInitials,
        stream: peerData.stream,
        trackVersion: peerData.trackVersion || 0,
        isCameraOn:
          pid in remoteVideoStates ? remoteVideoStates[pid] !== false : true,
        isMuted: remoteAudioStates[pid] === true,
        inclusiveMode: remoteInclusiveStates[pid] === true,
      };
    }),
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
        previewStreamRef.current?.getTracks().forEach((t) => t.stop());
        previewStreamRef.current = stream;
        setPreJoinPreviewStream(stream);
        previewRef.current.srcObject = stream;
        previewRef.current.play().catch(console.error);
      } else {
        previewStreamRef.current = stream;
        setPreJoinPreviewStream(stream);
      }
      try {
        const devList = (await navigator.mediaDevices?.enumerateDevices?.()) || [];
        setPreJoinAudioDevices(devList.filter((d) => d.kind === "audioinput"));
        setPreJoinVideoDevices(devList.filter((d) => d.kind === "videoinput"));
      } catch {
        // Ignore enumerate errors
      }
    } catch (err) {
      if (
        (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") &&
        !/denied by system/i.test(err.message)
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
              previewStreamRef.current?.getTracks().forEach((track) => track.stop());
              previewStreamRef.current = videoStream;
              previewRef.current.srcObject = videoStream;
              previewRef.current.play().catch(console.error);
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

  const switchPreJoinDevice = useCallback(async (kind, deviceId) => {
    if (!deviceId || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const storageKey = kind === "audio" ? "connectvee_audio_device" : "connectvee_video_device";
      localStorage.setItem(storageKey, deviceId);
    } catch {}
    if (kind === "audio") setPreJoinAudioId(deviceId);
    else setPreJoinVideoId(deviceId);

    try {
      const stream = await safeGetUserMedia({
        video: kind === "video" ? { deviceId: { exact: deviceId } } : (cameraAllowed ? { facingMode: "user" } : false),
        audio: kind === "audio" ? { deviceId: { exact: deviceId } } : micAllowed,
      });
      if (!stream) return;
      previewStreamRef.current?.getTracks().forEach((t) => t.stop());
      previewStreamRef.current = stream;
      setPreJoinPreviewStream(stream);
      if (previewRef.current && stream.getVideoTracks().length > 0) {
        previewRef.current.srcObject = stream;
        previewRef.current.play().catch(() => {});
      }
    } catch {
      // Keep current stream if device switch fails
    }
  }, [cameraAllowed, micAllowed]);

  const handleStartMeeting = useCallback(async () => {
    const trimmed = confirmedDisplayName.trim();
    if (trimmed.length < 2) {
      setPreJoinNameError("Please enter your display name (at least 2 characters).");
      return;
    }
    setPreJoinNameError("");
    if (previewStreamRef.current) {
      const preview = previewStreamRef.current;
      previewStreamRef.current = null;
      const keptTracks = [];
      for (const track of preview.getTracks()) {
        const shouldKeep =
          track.readyState === "live" &&
          ((track.kind === "video" && enableCamera) ||
            (track.kind === "audio" && enableMic));
        if (shouldKeep) {
          track.enabled = true;
          keptTracks.push(track);
        } else {
          track.stop();
        }
      }
      if (keptTracks.length > 0) {
        handoffStreamRef.current = new MediaStream(keptTracks);
      }
    }
    setPreJoinPreviewStream(null);
    if (previewRef.current) previewRef.current.srcObject = null;

    try {
      const modeRes = await roomFetch(roomId, "mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: sessionMode, lock: true }),
      });
      if (modeRes.ok) {
        const locked = await modeRes.json();
        if (locked?.mode === "inclusive" || locked?.mode === "normal") {
          setSessionMode(locked.mode);
          setInclusivePanelOpen(locked.mode === "inclusive");
        }
      }
    } catch {
      // Backend also locks mode at WebSocket admission
    }

    setIsVideoOff(!enableCamera);
    setIsMuted(!enableMic);
    setPermissionsGranted(true);
  }, [confirmedDisplayName, enableCamera, enableMic, roomId, sessionMode]);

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
      if (handoffStreamRef.current)
        handoffStreamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // ─────────────────────────────────
  // MEETING LOGIC
  // ─────────────────────────────────

  const acquireMeetingMedia = useCallback(async (wantVideo, wantAudio) => {
    // If they don't have or disabled both, just create an empty media stream
    if (!wantVideo && !wantAudio) return new MediaStream();
    if (!isMediaAvailable()) return new MediaStream();

    const videoConstraint = wantVideo
      ? (preJoinVideoId ? { deviceId: { exact: preJoinVideoId } } : { facingMode: "user" })
      : false;
    const audioConstraint = wantAudio
      ? buildAudioCaptureConstraints(preJoinAudioId)
      : false;

    try {
      const stream = await safeGetUserMedia({
        video: videoConstraint,
        audio: audioConstraint,
      });
      if (stream) return stream;
    } catch (err) {
      console.warn("[Meeting] Combined media acquisition failed:", err.name);
    }

    // Preserve working mic or camera if only one device/permission failed
    // (also retry without exact deviceId in case a saved device was disconnected)
    const fallbackTracks = [];
    if (wantVideo) {
      let vs = null;
      try {
        vs = await safeGetUserMedia({ video: videoConstraint, audio: false });
      } catch (err) {
        console.warn("[Meeting] Video acquisition failed:", err.name);
        if (preJoinVideoId) {
          try {
            vs = await safeGetUserMedia({ video: { facingMode: "user" }, audio: false });
          } catch (fallbackErr) {
            console.warn("[Meeting] Default video fallback failed:", fallbackErr.name);
          }
        }
      }
      if (vs) fallbackTracks.push(...vs.getVideoTracks());
    }
    if (wantAudio) {
      let as = null;
      try {
        as = await safeGetUserMedia({ video: false, audio: audioConstraint });
      } catch (err) {
        console.warn("[Meeting] Audio acquisition failed:", err.name);
        if (preJoinAudioId) {
          try {
            as = await safeGetUserMedia({ video: false, audio: buildAudioCaptureConstraints() });
          } catch (fallbackErr) {
            console.warn("[Meeting] Default audio fallback failed:", fallbackErr.name);
          }
        }
      }
      if (as) fallbackTracks.push(...as.getAudioTracks());
    }
    return new MediaStream(fallbackTracks);
  }, [preJoinAudioId, preJoinVideoId]);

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
    (localStream) => {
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

        consentedTranscriptRef.current = [];
        const mix = createMeetingAudioMix();
        recordingMixRef.current = mix;
        const currentVotes = recordingConsentRef.current?.votes || {};
        mix.update(currentVotes[peerId] === true && localStream ? [localStream] : []);
        void mix.resume().catch((error) => console.warn("Recording audio unavailable:", error));
        recStream.addTrack(mix.track);

        const mimeType = rewindMimeType(recStream) ||
          (MediaRecorder.isTypeSupported("video/webm") ? "video/webm" : "video/mp4");

        const mediaRecorder = new MediaRecorder(recStream, { mimeType, videoKeyFrameIntervalDuration: 1000 });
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
        mediaRecorder.start(500);
        setIsRecording(true);
        setRecordingTime(0);
        return true;
      } catch (err) {
        console.error("Recording error:", err);
        return false;
      }
    },
    [startCapture, peerId],
  );

  useEffect(() => {
    if (connected) {
      preJoinRecAppliedRef.current = false;
      sendMessage("recording-status-request", {});
    } else {
      setRecordingConsent(null);
    }
  }, [connected, sendMessage]);

  const discardCapture = useCallback((stopAll = false) => {
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    recordingGrantRef.current = null;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
    }
    recordingMixRef.current?.close();
    recordingMixRef.current = null;
    chunksRef.current = [];
    finishedTranscript.current = [];
    setRecordedBlob(null);
    setIsRecording(false);
    if (stopAll || !personalRewindMixRef.current) {
      stopCapture();
    }
  }, [stopCapture]);

  const recordingActive = connected && recordingConsent?.active === true;
  const grant = connected ? recordingConsent?.grant : null;
  const recordingSession = recordingActive ? recordingConsent.session : null;

  useEffect(() => {
    recordingConsentRef.current = recordingConsent;
    excludeUnconsentedRef.current = recordingActive;
  }, [recordingConsent, recordingActive]);

  // Apply explicit pre-join recording consent preference once on room connect (without interrupting active meeting)
  useEffect(() => {
    if (
      connected &&
      recordingConsent &&
      preJoinRecPref !== null &&
      !preJoinRecAppliedRef.current &&
      recordingConsent.votes?.[peerId] == null
    ) {
      preJoinRecAppliedRef.current = true;
      sendMessage("recording-vote", { allowed: preJoinRecPref });
    }
  }, [connected, recordingConsent, preJoinRecPref, peerId, sendMessage]);

  // Host automatically starts recording once at least one participant consents (participant-wise)
  useEffect(() => {
    if (
      recordingConsent?.canStart &&
      recordingConsent?.eligible &&
      !recordingConsent?.active &&
      localStream &&
      !leavingRef.current
    ) {
      sendMessage("recording-start", {});
    }
  }, [
    recordingConsent?.canStart,
    recordingConsent?.eligible,
    recordingConsent?.active,
    localStream,
    sendMessage,
  ]);

  // Independent personal Rewind DVR stream (never requires recording consent)
  useEffect(() => {
    if (!permissionsGranted || !connected || !localStream || leavingRef.current) {
      personalRewindMixRef.current?.close();
      personalRewindMixRef.current = null;
      const clearRaf = requestAnimationFrame(() => setPersonalRewindStream(null));
      return () => cancelAnimationFrame(clearRaf);
    }
    const canvasStream = startCapture();
    const videoTracks = canvasStream?.getVideoTracks()?.length
      ? canvasStream.getVideoTracks()
      : localStream.getVideoTracks();
    const mix = createMeetingAudioMix();
    personalRewindMixRef.current = mix;
    mix.update([localStream]);
    void mix.resume().catch((error) => console.warn("Rewind audio unavailable:", error));
    const stream = new MediaStream([...videoTracks, mix.track]);
    const setRaf = requestAnimationFrame(() => setPersonalRewindStream(stream));
    return () => {
      cancelAnimationFrame(setRaf);
      personalRewindMixRef.current?.close();
      personalRewindMixRef.current = null;
    };
  }, [permissionsGranted, connected, localStream, startCapture]);

  // Keep personal Rewind audio mix synced with all peer audio streams
  useEffect(() => {
    const mix = personalRewindMixRef.current;
    if (!personalRewindStream || !mix) return;
    const streams = [...new Set([localStream, ...Object.values(peers).map((peer) => peer.stream)].filter(Boolean))];
    const refresh = () => mix.update(streams);
    refresh();
    streams.forEach((stream) => {
      stream.addEventListener("addtrack", refresh);
      stream.addEventListener("removetrack", refresh);
    });
    return () => streams.forEach((stream) => {
      stream.removeEventListener("addtrack", refresh);
      stream.removeEventListener("removetrack", refresh);
    });
  }, [personalRewindStream, localStream, peers]);

  useEffect(() => {
    if (!recordingActive) {
      if (leavingRef.current && grant && recordingGrantRef.current === grant) return;
      discardCapture();
      if (leavingRef.current) setShowSaveModal(true);
      return;
    }
    if (!localStream || leavingRef.current) return;
    if (grant && recordingGrantRef.current !== grant) {
      discardCapture();
      recordingGrantRef.current = grant;
      recordingTranscriptStart.current = transcriptLinesRef.current.length;
      if (!startCompositeRecording(localStream)) {
        discardCapture();
        sendMessage("recording-cancel", {});
      }
    }
  }, [recordingActive, recordingSession, grant, localStream, discardCapture, startCompositeRecording, sendMessage]);

  useEffect(() => {
    const mix = recordingMixRef.current;
    if (!recordingActive || !mix) return;
    const votes = recordingConsent?.votes || {};
    const consentedStreams = [];
    if (votes[peerId] === true && localStream) {
      consentedStreams.push(localStream);
    }
    for (const [id, peer] of Object.entries(peers)) {
      if (votes[id] === true && peer?.stream) {
        consentedStreams.push(peer.stream);
      }
    }
    const streams = [...new Set(consentedStreams)];
    const refresh = () => mix.update(streams);
    refresh();
    streams.forEach((stream) => {
      stream.addEventListener("addtrack", refresh);
      stream.addEventListener("removetrack", refresh);
    });
    return () => streams.forEach((stream) => {
      stream.removeEventListener("addtrack", refresh);
      stream.removeEventListener("removetrack", refresh);
    });
  }, [recordingActive, recordingSession, recordingConsent?.votes, localStream, peers, peerId]);

  useEffect(() => {
    setRecordingTime(0);
    if (!recordingActive) return;
    const interval = setInterval(() => setRecordingTime((time) => time + 1), 1000);
    return () => clearInterval(interval);
  }, [recordingActive]);

  // Init meeting + connect to room
  useEffect(() => {
    if (!permissionsGranted) return;

    if (mediaStopTimerRef.current) {
      clearTimeout(mediaStopTimerRef.current);
      mediaStopTimerRef.current = null;
    }

    let mounted = true;
    if (roomId) connect();
    const init = async () => {
      let stream = streamRef.current;
      if (!stream && handoffStreamRef.current) {
        stream = handoffStreamRef.current;
        handoffStreamRef.current = null;
      }

      const missingVideo =
        enableCamera && !stream?.getVideoTracks().some((t) => t.readyState === "live");
      const missingAudio =
        enableMic && !stream?.getAudioTracks().some((t) => t.readyState === "live");

      if (!stream || missingVideo || missingAudio) {
        if (!pendingMediaRef.current) {
          const baseStream = stream;
          pendingMediaRef.current = (async () => {
            let acquired = await acquireMeetingMedia(missingVideo, missingAudio);
            const stillMissingVideo =
              missingVideo && !acquired.getVideoTracks().some((t) => t.readyState === "live");
            const stillMissingAudio =
              missingAudio && !acquired.getAudioTracks().some((t) => t.readyState === "live");
            if (stillMissingVideo || stillMissingAudio) {
              await new Promise((r) => setTimeout(r, 250));
              const retry = await acquireMeetingMedia(stillMissingVideo, stillMissingAudio);
              for (const t of acquired.getTracks().filter((tr) => tr.readyState === "ended")) {
                acquired.removeTrack(t);
              }
              for (const t of retry.getTracks()) {
                if (t.readyState === "live") acquired.addTrack(t);
              }
            }
            const merged = baseStream || new MediaStream();
            for (const t of acquired.getTracks()) {
              if (t.readyState === "live" && !merged.getTracks().some((m) => m.id === t.id)) {
                merged.addTrack(t);
              }
            }
            return merged;
          })().finally(() => {
            pendingMediaRef.current = null;
          });
        }
        stream = await pendingMediaRef.current;
      }

      if (!mounted) {
        if (!mediaStopTimerRef.current) {
          stream?.getTracks().forEach((track) => track.stop());
        }
        return;
      }

      // Remove any tracks that ended during hardware handoff so we never publish dead tracks
      for (const dead of stream.getTracks().filter((t) => t.readyState === "ended")) {
        stream.removeTrack(dead);
      }

      streamRef.current = stream;
      setLocalStream(stream);
      const hasLiveVideo = stream.getVideoTracks().some((t) => t.readyState === "live");
      const hasLiveAudio = stream.getAudioTracks().some((t) => t.readyState === "live");
      setIsVideoOff(!hasLiveVideo);
      mutedPreference.current = !hasLiveAudio;
      refreshMicrophone();
      setIsMuted(mutedPreference.current);
      for (const track of stream.getTracks()) {
        if (track.readyState === "live") {
          replaceTrack(track, track.kind);
        }
      }
      if (videoRef.current && hasLiveVideo) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(console.error);
      }
    };
    init();

    return () => {
      mounted = false;
      discardCapture();
      disconnect();
      if (mediaStopTimerRef.current) clearTimeout(mediaStopTimerRef.current);
      mediaStopTimerRef.current = setTimeout(() => {
        mediaStopTimerRef.current = null;
        stopCamera();
      }, 150);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permissionsGranted, roomId]);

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
      mutedPreference.current = !isMuted;
      refreshMicrophone();
      setIsMuted(!isMuted);
    } else {
      try {
        const newStream = await safeGetUserMedia({
          audio: buildAudioCaptureConstraints(preJoinAudioId),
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
          mutedPreference.current = false;
          refreshMicrophone();
          setIsMuted(false);
          replaceTrack(newAudioTrack, "audio");
        }
      } catch (err) {
        console.error("Audio restart error:", err);
        setMeetingNotice("Cannot find or access a microphone. Check browser permissions.");
        setTimeout(() => setMeetingNotice(""), 4000);
      }
    }
  }, [replaceTrack, isMuted, refreshMicrophone, preJoinAudioId]);

  const selectMediaDevice = useCallback(async (kind, deviceId) => {
    if (!deviceId) return;
    try {
      const constraint = kind === "audio"
        ? { audio: buildAudioCaptureConstraints(deviceId), video: false }
        : { video: { deviceId: { exact: deviceId } }, audio: false };
      const picked = await safeGetUserMedia(constraint);
      if (!picked) return;
      const newTrack = picked.getTracks()[0];
      if (!newTrack) return;
      if (!streamRef.current) streamRef.current = new MediaStream();
      for (const old of kind === "audio" ? streamRef.current.getAudioTracks() : streamRef.current.getVideoTracks()) {
        old.stop();
        streamRef.current.removeTrack(old);
      }
      streamRef.current.addTrack(newTrack);
      if (kind === "audio") {
        mutedPreference.current = false;
        refreshMicrophone();
        setIsMuted(false);
        setActiveDeviceIds((prev) => ({ ...prev, audio: deviceId }));
      } else {
        setIsVideoOff(false);
        if (videoRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
        }
        setActiveDeviceIds((prev) => ({ ...prev, video: deviceId }));
      }
      replaceTrack(newTrack, kind);
    } catch (err) {
      console.error(`Switch ${kind} device error:`, err);
      setMeetingNotice(`Unable to switch ${kind === "audio" ? "microphone" : "camera"} device.`);
      setTimeout(() => setMeetingNotice(""), 3500);
    }
  }, [replaceTrack, refreshMicrophone]);

  const stopScreenShare = useCallback(async () => {
    const screenTrack = screenTrackRef.current;
    screenTrackRef.current = null;
    if (screenTrack) {
      screenTrack.onended = null;
      screenTrack.stop();
      if (streamRef.current) {
        streamRef.current.removeTrack(screenTrack);
      }
    }
    setIsScreenSharing(false);
    // Restore webcam if user had camera enabled
    if (!isVideoOff && navigator.mediaDevices?.getUserMedia) {
      try {
        const cam = await safeGetUserMedia({ video: { facingMode: "user" }, audio: false });
        const camTrack = cam?.getVideoTracks()[0];
        if (camTrack && streamRef.current) {
          streamRef.current.addTrack(camTrack);
          if (videoRef.current) {
            videoRef.current.srcObject = streamRef.current;
            videoRef.current.play().catch(() => {});
          }
          replaceTrack(camTrack, "video");
          return;
        }
      } catch {}
    }
    replaceTrack(null, "video");
  }, [isVideoOff, replaceTrack]);

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharing) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMeetingNotice("Screen sharing requires localhost or HTTPS.");
      setTimeout(() => setMeetingNotice(""), 3500);
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenTrackRef.current = screenTrack;
      if (!streamRef.current) streamRef.current = new MediaStream();
      for (const old of streamRef.current.getVideoTracks()) {
        old.stop();
        streamRef.current.removeTrack(old);
      }
      streamRef.current.addTrack(screenTrack);
      if (videoRef.current) {
        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch(() => {});
      }
      setIsScreenSharing(true);
      setIsVideoOff(false);
      screenTrack.onended = () => {
        void stopScreenShare();
      };
      replaceTrack(screenTrack, "video");
    } catch (err) {
      if (err?.name !== "AbortError" && err?.name !== "NotAllowedError") {
        setMeetingNotice("Could not start screen sharing.");
        setTimeout(() => setMeetingNotice(""), 3500);
      }
    }
  }, [isScreenSharing, stopScreenShare, replaceTrack]);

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

  const copyMeetingLink = useCallback(async () => {
    const copyParams = new URLSearchParams({
      redirect: "meeting",
      room: roomId,
    });
    if (meetingName) copyParams.set("meetingName", meetingName);
    const cleanInvite = `${LOGIN_APP_URL}/signin?${copyParams.toString()}`;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(cleanInvite);
        ok = true;
      }
    } catch {}
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = cleanInvite;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {}
    }
    if (ok) {
      setLinkCopied(true);
      setMeetingNotice("Invite link copied — sign-in and host approval required.");
      setTimeout(() => setLinkCopied(false), 2500);
      setTimeout(() => setMeetingNotice(""), 3500);
    }
  }, [roomId, meetingName]);

  const copyFullMeetingLink = useCallback(() => {
    copyMeetingLink();
  }, [copyMeetingLink]);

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

  const completeLeave = useCallback(() => {
    setShowEndConfirmModal(false);
    disconnect();
    stopCapture();
    stopCamera();
    if (isHost && grant && recordedBlob && recordedBlob.size > 0) {
      setShowSaveModal(true);
    } else if (isHost) {
      setMeetingEndedState(true);
    } else {
      goBackToDashboard();
    }
  }, [disconnect, stopCapture, stopCamera, isHost, grant, recordedBlob, goBackToDashboard]);

  const handleEndMeetingForAll = useCallback(async () => {
    setShowEndConfirmModal(false);
    try {
      await lockerFetch(`${BACKEND_URL}/room/${encodeURIComponent(roomId)}`, {
        method: "DELETE",
      });
    } catch {
      // Fall back cleanly if room already closed
    }
    disconnect();
    stopCapture();
    stopCamera();
    setMeetingEndedState(true);
  }, [roomId, disconnect, stopCapture, stopCamera]);

  const handleLeave = () => {
    if (leavingRef.current) return;
    const recorder = mediaRecorderRef.current;
    if (!grant || !recorder || recorder.state === "inactive") {
      if (isHost && peerCount > 0) {
        setShowEndConfirmModal(true);
        return;
      }
      completeLeave();
      return;
    }
    leavingRef.current = true;
    finishedTranscript.current = [...consentedTranscriptRef.current];
    recorder.onstop = () => {
      if (recordingGrantRef.current !== grant) return;
      setRecordedBlob(new Blob(chunksRef.current, {
        type: recorder.mimeType || chunksRef.current[0]?.type || "video/webm",
      }));
      // MediaRecorder's final dataavailable is delivered before stop. Keep
      // both input tracks alive until that final multiplexed fragment arrives.
      recordingMixRef.current?.close();
      recordingMixRef.current = null;
      setIsRecording(false);
      setPersonalRewindStream(null);
      stopCapture();
      stopCamera();
      sendMessage("recording-finish", {});
      setShowSaveModal(true);
    };
    recorder.stop();
  };

  const handleDownloadRecordingLocally = () => {
    if (!recordedBlob || recordedBlob.size === 0) return;
    const ext = recordedBlob.type.startsWith("video/mp4") ? "mp4" : "webm";
    const safeName = (meetingName || "meeting").replace(/[^a-z0-9_-]+/gi, "_").slice(0, 48);
    const url = URL.createObjectURL(recordedBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeName}_${Date.now()}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleSaveMeeting = async ({ retryCount = 0 } = {}) => {
    if (!grant || !recordedBlob || recordedBlob.size === 0) {
      setSaveError("No recording data found. The meeting cannot be saved.");
      return;
    }
    if (recordingConsent?.active && retryCount === 0) {
      sendMessage("recording-finish", {});
      setSaveError("Waiting for recording finalization. Retrying...");
      setIsSaving(true);
      await new Promise((resolve) => setTimeout(resolve, 600));
      return handleSaveMeeting({ retryCount: 1 });
    }
    setSaveError("");
    setSaveLockerLocked(false);
    setIsSaving(true);
    try {
      const formData = new FormData();
      formData.append(
        "file",
        new File([recordedBlob], `meeting_${Date.now()}.${recordedBlob.type.startsWith("video/mp4") ? "mp4" : "webm"}`, {
          type: recordedBlob.type || "video/webm",
        }),
      );
      formData.append("meeting_name", meetingName);
      formData.append("room_id", roomId);
      formData.append("recording_grant", grant);
      const recordedTranscript = finishedTranscript.current;
      if (recordedTranscript.length > 0) {
        formData.append(
          "client_transcript",
          recordedTranscript.join("\n"),
        );
      }
      const res = await lockerFetch(`${BACKEND_URL}/save-meeting`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const errPayload = await res.json().catch(() => ({}));
        const detail =
          (typeof errPayload?.detail === "string" && errPayload.detail) ||
          (typeof errPayload?.error === "string" && errPayload.error) ||
          `Could not save meeting (HTTP ${res.status}).`;
        if (res.status === 403 && /finish the consented recording/i.test(detail) && retryCount < 2) {
          sendMessage("recording-finish", {});
          await new Promise((resolve) => setTimeout(resolve, 650));
          return handleSaveMeeting({ retryCount: retryCount + 1 });
        }
        if (res.status === 423) {
          const statusRes = await lockerFetch(`${BACKEND_URL}/locker/status`).catch(() => null);
          const statusData = statusRes?.ok ? await statusRes.json().catch(() => ({})) : {};
          setSaveLockerHasPassword(Boolean(statusData.has_password));
          setSaveLockerLocked(true);
        }
        throw new Error(detail);
      }
      if (openLockerAfterMeeting) {
        openSmartLockerAfterMeeting();
      } else {
        goBackToDashboard();
      }
    } catch (err) {
      console.error("[save-meeting]", err);
      setSaveError(
        err?.message || "Failed to save meeting. Please try again or download a local copy.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleUnlockAndSave = async () => {
    setSaveError("");
    if (saveLockerHasPassword && !saveUnlockPassword) {
      setSaveError("Enter your Smart Locker password to unlock and save.");
      return;
    }
    setIsSaving(true);
    try {
      const res = await lockerFetch(`${BACKEND_URL}/locker/unlock`, {
        method: "POST",
        ...(saveLockerHasPassword
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ password: saveUnlockPassword }),
            }
          : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Incorrect Smart Locker password.");
      }
      setSaveUnlockPassword("");
      setSaveLockerLocked(false);
      await handleSaveMeeting({ retryCount: 0 });
    } catch (err) {
      setSaveError(err?.message || "Could not unlock Smart Locker.");
      setIsSaving(false);
    }
  };

  const handleDiscard = () => {
    discardCapture();
    disconnect();
    goBackToDashboard();
  };

  const handleLeaveAndReturnToLobby = useCallback(() => {
    setShowModeLockedModal(false);
    discardCapture(true);
    disconnect();
    stopCamera();
    const lobbyParams = new URLSearchParams();
    if (resolvedName) lobbyParams.set("uname", resolvedName);
    if (meetingName) lobbyParams.set("meetingName", meetingName);
    lobbyParams.set("mode", sessionMode === "inclusive" ? "normal" : "inclusive");
    lobbyParams.set("theme", theme);
    navigate(`/lobby/${encodeURIComponent(roomId)}?${lobbyParams.toString()}`, {
      replace: true,
    });
  }, [
    discardCapture,
    disconnect,
    stopCamera,
    resolvedName,
    meetingName,
    sessionMode,
    theme,
    navigate,
    roomId,
  ]);

  const openSmartLockerAfterMeeting = useCallback(() => {
    if (getStoredLockerToken()) {
      navigate(`/locker?theme=${encodeURIComponent(theme)}`, { replace: true });
      return;
    }
    window.location.href = `${LOGIN_APP_URL}/signin?redirect=locker&theme=${encodeURIComponent(theme)}`;
  }, [navigate, theme]);

  // Auto-open Smart Meeting Locker if user queued "View After Meeting"
  useEffect(() => {
    if (meetingEndedState && openLockerAfterMeeting) {
      openSmartLockerAfterMeeting();
    }
  }, [meetingEndedState, openLockerAfterMeeting, openSmartLockerAfterMeeting]);

  const inclusiveOpen = Boolean(inclusiveMode && inclusivePanelOpen && !collapsedPanels.inclusive);
  const assistantOpen = Boolean(connected && showAssistant && !collapsedPanels.assistant);
  const chatOpen = Boolean(showChat && !collapsedPanels.chat);
  const peopleOpen = Boolean(showSidebar && !collapsedPanels.people);
  const rewindVisible = Boolean(showRewind && !collapsedPanels.rewind);

  const assistantPresence = useAnimatedPresence(assistantOpen, 200);
  const chatPresence = useAnimatedPresence(chatOpen, 200);
  const peoplePresence = useAnimatedPresence(peopleOpen, 200);
  const rewindPresence = useAnimatedPresence(rewindVisible, 200);
  const collabPresence = useAnimatedPresence(showCollaboration, 200);
  const captionsPresence = useAnimatedPresence(showCaptions, 180);

  useEffect(() => {
    if (!showModeLockedModal && !showEndConfirmModal && !showLockerChoiceModal) return;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (showLockerChoiceModal) setShowLockerChoiceModal(false);
      else if (showEndConfirmModal) setShowEndConfirmModal(false);
      else if (showModeLockedModal) setShowModeLockedModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showModeLockedModal, showEndConfirmModal, showLockerChoiceModal]);

  const handleStageEmptyClick = useCallback((event) => {
    if (
      event.target.closest(
        "[data-participant-id], video, button, a, input, select, textarea, summary, [role='button'], [role='dialog'], [role='menu'], [aria-label='Live Captions']",
      )
    ) {
      return;
    }
    if (assistantOpen) setShowAssistant(false);
    if (chatOpen) setShowChat(false);
    if (peopleOpen) setShowSidebar(false);
    if (rewindVisible && !isRewindExpanded) setShowRewind(false);
    if (inclusiveOpen) setCollapsedPanels((c) => ({ ...c, inclusive: true }));
  }, [assistantOpen, chatOpen, peopleOpen, rewindVisible, isRewindExpanded, inclusiveOpen]);

  // ════════════════════════════════════
  // ─── Pre-Join Studio Screen ───
  // ════════════════════════════════════
  if (!permissionsGranted) {
    const hasAnyPermission = cameraAllowed || micAllowed;
    const permissionsChecked = cameraAllowed !== null || micAllowed !== null;
    const primaryLabel = hasAnyPermission
      ? isHost
        ? "Start Meeting"
        : "Join Meeting"
      : isHost
        ? "Start Without Devices"
        : "Join Without Devices";

    return (
      <PreJoinStudio
        roleLabel={isHost ? "Host Setup" : "Participant Setup"}
        meetingName={meetingName}
        roomId={roomId}
        isHost={isHost}
        displayName={confirmedDisplayName}
        onDisplayNameChange={(val) => {
          setConfirmedDisplayName(val);
          if (preJoinNameError) setPreJoinNameError("");
        }}
        nameError={preJoinNameError}
        inclusiveMode={inclusiveMode}
        onSelectMode={(inc) => {
          setSessionMode(inc ? "inclusive" : "normal");
          setInclusivePanelOpen(inc);
        }}
        modeSelected={true}
        previewRef={previewRef}
        previewStream={preJoinPreviewStream}
        cameraAllowed={cameraAllowed}
        micAllowed={micAllowed}
        enableCamera={enableCamera}
        enableMic={enableMic}
        onToggleCamera={() => {
          if (!cameraAllowed) return;
          const n = !enableCamera;
          setEnableCamera(n);
          const vt = previewStreamRef.current?.getVideoTracks?.()[0];
          if (vt) vt.enabled = n;
        }}
        onToggleMic={() => {
          if (!micAllowed) return;
          const n = !enableMic;
          setEnableMic(n);
          const at = previewStreamRef.current?.getAudioTracks?.()[0];
          if (at) at.enabled = n;
        }}
        onRequestPermissions={!permissionsChecked ? requestPermissions : undefined}
        permissionLoading={permissionLoading}
        insecureContext={insecureContext}
        mediaAvailable={isMediaAvailable()}
        audioDevices={preJoinAudioDevices}
        videoDevices={preJoinVideoDevices}
        selectedAudioId={preJoinAudioId}
        selectedVideoId={preJoinVideoId}
        onSelectAudioDevice={(id) => switchPreJoinDevice("audio", id)}
        onSelectVideoDevice={(id) => switchPreJoinDevice("video", id)}
        primaryButtonLabel={primaryLabel}
        onPrimaryAction={handleStartMeeting}
        secondaryRetryLabel={permissionsChecked && !hasAnyPermission ? "Retry Permissions" : ""}
        onRetryPermissions={requestPermissions}
        onGoBack={goBackToDashboard}
        backLabel="Dashboard"
        recordingPreference={preJoinRecPref}
        onSelectRecordingPreference={setPreJoinRecPref}
      />
    );
  }

  // ════════════════════════════════════
  // ─── Meeting UI ───
  // ════════════════════════════════════

  // Merged active speakers: audio analyser levels + active speech captions
  const combinedSpeakingPeers = { ...audioSpeakingPeers, ...speakingPeers };

  if (meetingEndedState) {
    return (
      <div
        data-theme={theme}
        className="min-h-screen w-full flex flex-col items-center justify-center p-6 transition-colors duration-250"
        style={{ background: "var(--cv-bg)", color: "var(--cv-text)" }}
      >
        <div
          className="max-w-md w-full rounded-[28px] border p-8 text-center space-y-5"
          style={{
            background: "var(--cv-surface)",
            borderColor: "var(--cv-border-strong)",
            boxShadow: "var(--cv-shadow)",
          }}
        >
          <div className="flex justify-center">
            <ConnectVeeLoader size="sm" message="" className="py-1" />
          </div>
          <div className="space-y-2">
            <h1 className="cv-display text-2xl font-semibold tracking-tight">
              Your meeting has ended.
            </h1>
            <p className="text-sm" style={{ color: "var(--cv-text-muted)" }}>
              Thank you for connecting with ConnectVee. Return to your workspace or open Smart Meeting Locker.
            </p>
          </div>
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={goBackToDashboard}
              className="w-full py-3 px-5 rounded-full text-sm font-semibold cursor-pointer"
              style={{
                background: "var(--cv-accent)",
                color: "var(--cv-accent-contrast)",
              }}
            >
              Return to Dashboard
            </button>
            <button
              type="button"
              onClick={openSmartLockerAfterMeeting}
              className="w-full py-2.5 px-5 rounded-full border text-xs font-semibold cursor-pointer"
              style={{
                background: "var(--cv-surface-muted)",
                borderColor: "var(--cv-border-strong)",
                color: "var(--cv-text)",
              }}
            >
              Open Smart Meeting Locker
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={meetingContainerRef}
      data-theme={theme}
      className="h-screen w-full flex flex-col bg-[var(--cv-bg)] text-[var(--cv-text)] overflow-hidden font-[Inter] transition-colors duration-250"
    >
      <TopBar
        isRecording={recordingActive && !leavingRef.current && (isRecording || !grant)}
        recordingActive={recordingActive}
        recordingConsent={recordingConsent}
        peerId={peerId}
        participantNames={participantNames}
        onRecordingVote={(allowed) => sendMessage("recording-vote", { allowed })}
        meetingSeconds={meetingSeconds}
        recordingSeconds={recordingTime}
        meetingName={meetingName}
        roomId={roomId}
        copyMeetingLink={copyMeetingLink}
        linkCopied={linkCopied}
        peerCount={peerCount}
        connected={connected}
        reconnecting={reconnecting}
        networkQuality={networkQuality}
        inclusiveMode={inclusiveMode}
        inclusiveActive={inclusiveMode}
        onToggleInclusive={handleToggleInclusive}
        activeFeature={activeFeature}
        rewindOpen={showRewind}
        openPanels={{
          assistant: showAssistant,
          rewind: showRewind,
          collaboration: showCollaboration,
        }}
        onSelectFeature={handleSetActiveFeature}
        themeOverride={theme}
        onToggleThemeOverride={toggleTheme}
        onOpenSettings={() => setShowSettings(true)}
        onOpenLockerOptions={() => setShowLockerChoiceModal(true)}
        openLockerAfterMeeting={openLockerAfterMeeting}
      />

      <RemoteAudioPlayer peers={peers} />

      {(reconnecting || (connected && networkQuality?.level === "poor")) && (
        <div
          role="status"
          className="fixed top-[66px] left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded-full border text-[11px] font-medium shadow-md"
          style={{
            background: "var(--cv-surface)",
            borderColor: reconnecting ? "rgba(217, 119, 6, 0.45)" : "rgba(239, 68, 68, 0.45)",
            color: reconnecting ? "var(--cv-amber)" : "var(--cv-danger)",
          }}
        >
          {reconnecting
            ? "Connection interrupted — reconnecting automatically…"
            : "Unstable network detected — prioritizing voice quality."}
        </div>
      )}

      {connected && (
        <SignedSpeechSpeaker
          caption={signedCaption}
          peerId={peerId}
          userId={userId}
          onPlayback={handleSignedPlayback}
          canReadSign={canReadSign}
          onStatusChange={setSignedAudioStatus}
        />
      )}

      {meetingNotice && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[var(--cv-surface)] border border-[var(--cv-border-strong)] text-xs font-medium text-[var(--cv-text)] shadow-lg"
        >
          {meetingNotice}
        </div>
      )}

      <div className="flex flex-1 flex-col md:flex-row min-h-0 relative overflow-hidden">
        {inclusiveMode && (
          <InclusivePanel
            key={roomId}
            open={inclusiveOpen}
            connected={connected}
            stream={localStream}
            cameraOn={!isVideoOff}
            micOn={!isMuted && Boolean(localStream?.getAudioTracks().some((track) => track.readyState === "live" && track.enabled))}
            speechStatus={speechStatus}
            speechLanguage={speechLanguage}
            onSpeechLanguageChange={setSpeechLanguage}
            speech={avatarSpeech}
            caption={signedCaption}
            userId={userId}
            sendMessage={sendMessage}
            signedAudioStatus={signedAudioStatus}
            onClose={() => setCollapsedPanels((c) => ({ ...c, inclusive: true }))}
            onEnableCamera={isVideoOff ? toggleVideo : undefined}
            onEnableMic={isMuted ? toggleAudio : undefined}
            onLocalSpeechTest={(text) => {
              appendTranscript(peerId, text);
              if (connected) sendMessage("speech", { text });
            }}
          />
        )}

        {!showCollaboration && !(rewindVisible && isRewindExpanded) && (
          <div
            onClick={handleStageEmptyClick}
            className="flex-1 flex flex-col min-w-0 min-h-0 relative transition-all duration-300 z-10"
          >
            {/* Collapsed Open Panels Quick Restore Tray */}
            {(
              (inclusiveMode && collapsedPanels.inclusive) ||
              (showAssistant && collapsedPanels.assistant) ||
              (showRewind && collapsedPanels.rewind) ||
              (showChat && collapsedPanels.chat) ||
              (showSidebar && collapsedPanels.people)
            ) && (
              <div className="px-3 sm:px-5 pt-2 flex flex-wrap items-center gap-1.5 shrink-0">
                <span className="cv-mono text-[9.5px] uppercase tracking-wider mr-1" style={{ color: "var(--cv-text-subtle)" }}>
                  Minimized:
                </span>
                {inclusiveMode && collapsedPanels.inclusive && (
                  <button
                    type="button"
                    onClick={() => setCollapsedPanels((c) => ({ ...c, inclusive: false }))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold cursor-pointer"
                    style={{ background: "var(--cv-surface)", borderColor: "var(--cv-border-strong)", color: "var(--cv-accent)" }}
                  >
                    <Accessibility size={12} /> Inclusive Mode
                  </button>
                )}
                {showAssistant && collapsedPanels.assistant && (
                  <button
                    type="button"
                    onClick={() => setCollapsedPanels((c) => ({ ...c, assistant: false }))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold cursor-pointer"
                    style={{ background: "var(--cv-surface)", borderColor: "var(--cv-border-strong)", color: "var(--cv-accent)" }}
                  >
                    <Sparkles size={12} /> AI Assistant
                  </button>
                )}
                {showRewind && collapsedPanels.rewind && (
                  <button
                    type="button"
                    onClick={() => setCollapsedPanels((c) => ({ ...c, rewind: false }))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold cursor-pointer"
                    style={{ background: "var(--cv-surface)", borderColor: "var(--cv-border-strong)", color: "var(--cv-accent)" }}
                  >
                    <RotateCcw size={12} /> Rewind
                  </button>
                )}
                {showChat && collapsedPanels.chat && (
                  <button
                    type="button"
                    onClick={() => {
                      setCollapsedPanels((c) => ({ ...c, chat: false }));
                      setUnreadChat(0);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold cursor-pointer"
                    style={{ background: "var(--cv-surface)", borderColor: "var(--cv-border-strong)", color: "var(--cv-accent)" }}
                  >
                    <MessageSquare size={12} /> Chat
                  </button>
                )}
                {showSidebar && collapsedPanels.people && (
                  <button
                    type="button"
                    onClick={() => setCollapsedPanels((c) => ({ ...c, people: false }))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold cursor-pointer"
                    style={{ background: "var(--cv-surface)", borderColor: "var(--cv-border-strong)", color: "var(--cv-accent)" }}
                  >
                    <Users size={12} /> People
                  </button>
                )}
              </div>
            )}

            <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
              <VideoGrid
                participants={participants}
                hostVideoRef={videoRef}
                isCameraOn={!isVideoOff}
                isHostMuted={isMuted}
                participantEmojis={participantEmojis}
                speakingPeers={combinedSpeakingPeers}
                isScreenSharing={isScreenSharing}
                pinnedId={pinnedParticipantId}
                onPinParticipant={setPinnedParticipantId}
                recordingVotes={recordingConsent?.votes || null}
                localPeerId={peerId}
                recordingActive={recordingActive}
                onGridWidthChange={handleVideoGridWidthChange}
                peerQuality={networkQuality?.perPeer}
              />
              {captionsPresence.rendered && (
                <div
                  className={`px-3 sm:px-5 pb-1.5 shrink-0 w-full flex justify-center transition-all duration-200 ease-out ${
                    captionsPresence.visible
                      ? "opacity-100 translate-y-0"
                      : "opacity-0 translate-y-2 pointer-events-none"
                  }`}
                >
                  <LiveCaptionsBar
                    captions={captionsList}
                    maxWidth={videoGridWidth}
                    speechLanguage={speechLanguage}
                    activeRecognitionLanguage={activeRecognitionLang}
                    onSpeechLanguageChange={setSpeechLanguage}
                    translationTarget={translationTarget}
                    onTranslationTargetChange={setTranslationTarget}
                    translationStatus={translationStatus}
                    speechStatus={speechStatus}
                    onClear={() => {
                      finalizedCaptionKeysRef.current.clear();
                      setCaptionsList([]);
                    }}
                    onClose={() => {
                      setShowCaptions(false);
                      try { localStorage.setItem("connectvee_captions", "false"); } catch { /* ignore */ }
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {collabPresence.rendered && (
          <div
            className={`flex-1 min-w-0 z-20 bg-[var(--cv-bg)] flex flex-col relative transition-all duration-200 ease-out ${
              collabPresence.visible
                ? "opacity-100 scale-100"
                : "opacity-0 scale-[0.985] pointer-events-none"
            }`}
          >
            <div
              className="flex items-center justify-between px-4 py-2 border-b shrink-0"
              style={{
                background: "var(--cv-surface)",
                borderColor: "var(--cv-border)",
                color: "var(--cv-text)",
              }}
            >
              <span className="cv-display text-xs font-semibold tracking-wide">
                Collaboration Workspace
              </span>
              <button
                type="button"
                onClick={() => setShowCollaboration(false)}
                aria-label="Close collaboration"
                title="Close collaboration"
                className="cv-close-btn"
              >
                <X size={14} />
              </button>
            </div>
            <div className="flex-1 min-h-0 flex flex-col relative">
            {collabStatus === "loading" && (
              <div className="absolute inset-0 flex items-center justify-center bg-[var(--cv-bg)]/85 backdrop-blur-sm pointer-events-none z-10">
                <ConnectVeeLoader
                  size="md"
                  message="Connecting to collaboration..."
                  submessage="Authenticating shared workspace session"
                />
              </div>
            )}
            {collabStatus === "error" && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-[var(--cv-bg)]/90 backdrop-blur-sm p-6">
                <div className="cv-modal-enter relative max-w-md w-full rounded-2xl bg-[var(--cv-surface)] border border-[var(--cv-border-strong)] p-6 text-center shadow-xl">
                  <button
                    type="button"
                    onClick={() => setShowCollaboration(false)}
                    aria-label="Close collaboration panel"
                    title="Close collaboration panel"
                    className="cv-close-btn absolute top-3.5 right-3.5"
                  >
                    <X size={14} />
                  </button>
                  <h3 className="text-sm font-semibold text-[var(--cv-text)] mb-2">
                    Collaboration workspace unreachable
                  </h3>
                  <p className="text-xs text-[var(--cv-text-muted)] mb-4 leading-relaxed">
                    Start the Collaboration app on {COLLAB_APP_URL} or retry once the service is ready.
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCollabRetryKey((k) => k + 1)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--cv-accent)] text-white hover:bg-[var(--cv-accent-hover)] cursor-pointer"
                    >
                      <RefreshCw size={13} /> Retry
                    </button>
                    <a
                      href={`${COLLAB_APP_URL}/meetings/collaborate?roomId=${encodeURIComponent(roomId)}&theme=${encodeURIComponent(searchParams.get("ctheme") || theme)}${collaborationTicket ? "#ticket=" + encodeURIComponent(collaborationTicket) : ""}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--cv-surface-muted)] text-[var(--cv-text)] border border-[var(--cv-border)] hover:bg-[var(--cv-surface-hover)]"
                    >
                      <ExternalLink size={13} /> Open in new tab
                    </a>
                  </div>
                </div>
              </div>
            )}
            {collaborationTicket && (
              <iframe
                ref={collabIframeRef}
                key={`${collaborationTicket}-${collabRetryKey}`}
                src={`${COLLAB_APP_URL}/meetings/collaborate?roomId=${encodeURIComponent(roomId)}&theme=${encodeURIComponent(searchParams.get("ctheme") || theme)}#ticket=${encodeURIComponent(collaborationTicket)}`}
                onLoad={() => {
                  setCollabStatus("ready");
                  const win = collabIframeRef.current?.contentWindow;
                  if (win && collabInviteRef.current) {
                    try {
                      const targetOrigin = new URL(COLLAB_APP_URL, window.location.href).origin;
                      win.postMessage({ type: "cv-collab-room-state", roomId, state: collabInviteRef.current }, targetOrigin);
                    } catch { /* ignore */ }
                  }
                }}
                onError={() => setCollabStatus("error")}
                className="w-full h-full border-none bg-[var(--cv-bg)]"
                title="Collaboration App"
                allow="camera; microphone; fullscreen; display-capture; clipboard-read; clipboard-write"
              />
            )}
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
          </div>
        )}

        {/* ── Independent Full-View / Docked Rewind Panel ── */}
        {(rewindPresence.rendered || Boolean(personalRewindStream)) && (
          <div
            hidden={!rewindPresence.rendered}
            style={rewindPresence.rendered ? undefined : { display: "none" }}
            data-exclude-meeting-capture
            className={`transition-all duration-200 ease-out flex flex-col min-h-0 bg-[var(--cv-bg-elevated)] ${
              rewindPresence.visible
                ? "opacity-100 translate-x-0"
                : "opacity-0 translate-x-3 pointer-events-none"
            } ${
              isRewindExpanded
                ? "flex-1 min-w-0 z-20"
                : "w-full md:w-[360px] shrink-0 border-l border-[var(--cv-border-strong)]"
            }`}
          >
            {personalRewindStream && !leavingRef.current ? (
              <RewindPanel
                key={roomId}
                localStream={personalRewindStream}
                recorder={null}
                chunksRef={chunksRef}
                visible={rewindVisible}
                onReplayPlayback={handleReplayPlayback}
                onCollapse={() => setCollapsedPanels((c) => ({ ...c, rewind: true }))}
                onClose={() => setShowRewind(false)}
                isExpanded={isRewindExpanded}
                onToggleExpand={() => setIsRewindExpanded((prev) => !prev)}
              />
            ) : (
              <ConnectVeeLoader
                size="sm"
                message="Preparing personal rewind buffer..."
                className="p-6"
              />
            )}
          </div>
        )}

        {/* ── Independent Side Workspace Dock (AI Assistant, Chat, People) ── */}
        {(() => {
          const openDockKeys = [
            assistantPresence.rendered ? "assistant" : null,
            chatPresence.rendered ? "chat" : null,
            peoplePresence.rendered ? "people" : null,
          ].filter(Boolean);
          if (openDockKeys.length === 0) return null;
          const activeMobileKey = openDockKeys.includes(mobilePanelTab)
            ? mobilePanelTab
            : openDockKeys[0];

          const anyDockVisible =
            (assistantPresence.rendered && assistantPresence.visible) ||
            (chatPresence.rendered && chatPresence.visible) ||
            (peoplePresence.rendered && peoplePresence.visible);

          const onlyAssistant = openDockKeys.length === 1 && openDockKeys[0] === "assistant";

          return (
            <div
              className={`flex flex-col md:flex-row shrink-0 min-h-0 max-h-[48vh] md:max-h-none z-20 transition-all duration-200 ease-out ${
                onlyAssistant
                  ? "bg-transparent"
                  : "border-t md:border-t-0 md:border-l border-[var(--cv-border-strong)] bg-[var(--cv-surface)]"
              } ${
                anyDockVisible
                  ? "opacity-100 translate-x-0"
                  : "opacity-0 translate-x-3 pointer-events-none"
              }`}
            >
              {openDockKeys.length > 1 && (
                <div
                  className="flex md:hidden items-center gap-1.5 px-3 py-1.5 border-b overflow-x-auto shrink-0"
                  style={{ borderColor: "var(--cv-border)" }}
                >
                  {openDockKeys.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setMobilePanelTab(key)}
                      className="px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize cursor-pointer transition-all duration-150"
                      style={
                        activeMobileKey === key
                          ? { background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }
                          : { background: "var(--cv-surface-muted)", color: "var(--cv-text-muted)" }
                      }
                    >
                      {key === "assistant" ? "AI Assistant" : key === "people" ? "People" : "Chat"}
                    </button>
                  ))}
                </div>
              )}

              {assistantPresence.rendered && (
                <div
                  className={`${
                    activeMobileKey === "assistant" ? "flex" : "hidden md:flex"
                  } w-full md:w-[356px] xl:w-[384px] min-h-0 h-[44vh] md:h-full p-2.5 sm:p-3 md:pl-1.5 bg-transparent transition-all duration-200 ease-out ${
                    assistantPresence.visible ? "opacity-100 translate-x-0" : "opacity-0 translate-x-3 pointer-events-none"
                  }`}
                >
                  <AIAssistantPanel
                    key={`${roomId}-${assistantSession}`}
                    open={assistantOpen}
                    connected={connected}
                    meetingTranscript={meetingTranscript}
                    onShareAnswer={connected ? (text) => handleSendChat(text) : undefined}
                    onClose={() => setShowAssistant(false)}
                    onMuteMic={() => {
                      if (streamRef.current) {
                        streamRef.current.getAudioTracks().forEach((t) => {
                          t.enabled = false;
                        });
                        mutedPreference.current = true;
                        setIsMuted(true);
                      }
                    }}
                  />
                </div>
              )}

              {chatPresence.rendered && (
                <div
                  className={`${
                    activeMobileKey === "chat" ? "flex" : "hidden md:flex"
                  } w-full md:w-[300px] xl:w-[330px] min-h-0 h-full border-r border-[var(--cv-border)] last:border-r-0 transition-all duration-200 ease-out ${
                    chatPresence.visible ? "opacity-100 translate-x-0" : "opacity-0 translate-x-3 pointer-events-none"
                  }`}
                >
                  <ChatPanel
                    messages={chatMessages}
                    onSend={handleSendChat}
                    onCollapse={() => setCollapsedPanels((c) => ({ ...c, chat: true }))}
                    onClose={() => setShowChat(false)}
                    displayName={displayName}
                  />
                </div>
              )}

              {peoplePresence.rendered && (
                <div
                  className={`${
                    activeMobileKey === "people" ? "flex" : "hidden md:flex"
                  } w-full md:w-[290px] xl:w-[320px] min-h-0 h-full transition-all duration-200 ease-out ${
                    peoplePresence.visible ? "opacity-100 translate-x-0" : "opacity-0 translate-x-3 pointer-events-none"
                  }`}
                >
                  <ParticipantsSidebar
                    participants={participants}
                    mutedParticipants={remoteAudioStates}
                    isHost={isHost}
                    isHostMuted={isMuted}
                    isHostVideoOff={isVideoOff}
                    onToggleMute={toggleAudio}
                    onMuteAll={() => {
                      if (!isHost) return;
                      sendMessage("host-mute-all", {});
                      setMeetingNotice("Mute request sent to all participants");
                      setTimeout(() => setMeetingNotice(""), 3000);
                    }}
                    onAddParticipant={copyFullMeetingLink}
                    joinRequests={joinRequests}
                    onApproveJoin={handleApproveJoin}
                    onRejectJoin={handleRejectJoin}
                    onCollapse={() => setCollapsedPanels((c) => ({ ...c, people: true }))}
                    onClose={() => setShowSidebar(false)}
                  />
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* ── Host: Branded Join Request, Collaboration Presence & Invite Notifications ── */}
      {((isHost && joinRequests.length > 0) ||
        Boolean(collabPresenceNotice) ||
        (!isHost && collabInvite?.active && collabInvite.myStatus === "pending" && !showCollaboration)) && (
        <div
          aria-label="Meeting notifications"
          className="fixed top-[72px] right-4 z-[9999] flex flex-col gap-2.5 max-h-[calc(100vh-160px)] overflow-y-auto p-1"
        >
          {collabPresenceNotice && (
            <div
              key={collabPresenceNotice.id}
              role="status"
              aria-live="polite"
              className="w-[310px] rounded-2xl border px-3.5 py-3 shadow-2xl backdrop-blur-xl flex items-center gap-2.5"
              style={{
                background: "var(--cv-surface)",
                borderColor: "var(--cv-border-strong)",
                color: "var(--cv-text)",
              }}
            >
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: "var(--cv-accent-soft)", color: "var(--cv-accent)" }}
              >
                <FileText size={15} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold truncate">{collabPresenceNotice.text}</p>
                <p className="text-[10.5px] truncate" style={{ color: "var(--cv-text-muted)" }}>
                  {collabPresenceNotice.action === "joined"
                    ? "Active in shared workspace"
                    : "Closed shared workspace"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCollabPresenceNotice(null)}
                aria-label="Dismiss notification"
                className="cv-close-btn shrink-0"
              >
                <X size={12} />
              </button>
            </div>
          )}
          {!isHost && collabInvite?.active && collabInvite.myStatus === "pending" && !showCollaboration && (
            <div
              role="status"
              aria-label="Collaboration invitation"
              className="w-[330px] rounded-2xl border p-4 shadow-2xl backdrop-blur-xl transition-all"
              style={{
                background: "var(--cv-surface)",
                borderColor: "var(--cv-border-strong)",
                color: "var(--cv-text)",
              }}
            >
              <div className="flex items-start gap-3 mb-3">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: "var(--cv-accent-soft)", color: "var(--cv-accent)" }}
                >
                  <FileText size={17} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold truncate">
                      {collabInvite.shareType === "whiteboard"
                        ? "Whiteboard Sharing"
                        : "Collaboration Invitation"}
                    </p>
                    <span
                      className="cv-mono text-[9px] uppercase px-2 py-0.5 rounded-full shrink-0"
                      style={{ background: "var(--cv-accent-soft)", color: "var(--cv-accent)" }}
                    >
                      View Only
                    </span>
                  </div>
                  <p className="text-[11px] mt-0.5 truncate" style={{ color: "var(--cv-text-muted)" }}>
                    {collabInvite.shareType === "whiteboard"
                      ? `${collabInvite.hostName || "Host"} started updating the whiteboard`
                      : `${collabInvite.hostName || "Host"} opened a shared document`}
                  </p>
                  <p className="text-xs font-semibold mt-1 truncate">
                    {collabInvite.documentTitle ||
                      (collabInvite.shareType === "whiteboard" ? "Shared Whiteboard" : "Shared Document")}
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={Boolean(collabRespondBusy)}
                  onClick={() => void handleCollabRespond("accept")}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50 transition-opacity"
                  style={{ background: "var(--cv-accent)" }}
                >
                  <CheckCircle2 size={14} />{" "}
                  {collabRespondBusy === "accept"
                    ? "Opening..."
                    : collabInvite.shareType === "whiteboard"
                      ? "Open Whiteboard"
                      : "Accept"}
                </button>
                <button
                  type="button"
                  disabled={Boolean(collabRespondBusy)}
                  onClick={() => void handleCollabRespond("decline")}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50 transition-opacity"
                  style={{
                    background: "var(--cv-surface-muted)",
                    borderColor: "var(--cv-border-strong)",
                    color: "var(--cv-text-muted)",
                  }}
                >
                  <XCircle size={14} /> {collabRespondBusy === "decline" ? "Declining..." : "Decline"}
                </button>
              </div>
            </div>
          )}
          {isHost && joinRequests.map((req) => {
            const busyState = admittingIds[req.user_id];
            return (
              <div
                key={req.user_id}
                role="status"
                className="w-[320px] rounded-2xl border p-4 shadow-2xl backdrop-blur-xl transition-all"
                style={{
                  background: "var(--cv-surface)",
                  borderColor: "var(--cv-border-strong)",
                  color: "var(--cv-text)",
                }}
              >
                <div className="flex items-start gap-3 mb-3">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{ background: "var(--cv-accent-soft)", color: "var(--cv-accent)" }}
                  >
                    <UserPlus size={17} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold truncate">{req.name}</p>
                      <span
                        className="cv-mono text-[9px] uppercase px-2 py-0.5 rounded-full shrink-0"
                        style={{ background: "var(--cv-accent-soft)", color: "var(--cv-accent)" }}
                      >
                        Pending
                      </span>
                    </div>
                    <p className="text-[11px] truncate" style={{ color: "var(--cv-text-muted)" }}>
                      {req.email ? req.email : "Lobby guest verification"}
                    </p>
                    <p className="text-[10.5px] mt-0.5 truncate" style={{ color: "var(--cv-text-subtle)" }}>
                      {req.meetingName || meetingName} ·{" "}
                      <span style={{ color: req.mode === "inclusive" ? "var(--cv-accent)" : "var(--cv-text-muted)" }}>
                        {req.mode === "inclusive" ? "Inclusive Mode" : "Normal Mode"}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busyState)}
                    onClick={() => handleApproveJoin(req.user_id)}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50 transition-opacity"
                    style={{ background: "var(--cv-emerald)" }}
                  >
                    <CheckCircle2 size={14} /> {busyState === "approving" ? "Admitting..." : "Admit"}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyState)}
                    onClick={() => handleRejectJoin(req.user_id)}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50 transition-opacity"
                    style={{
                      background: "rgba(224, 82, 82, 0.12)",
                      borderColor: "rgba(224, 82, 82, 0.3)",
                      color: "var(--cv-danger)",
                    }}
                  >
                    <XCircle size={14} /> {busyState === "declining" ? "Declining..." : "Decline"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BottomBar
        isMuted={isMuted}
        isVideoOff={isVideoOff}
        isScreenSharing={isScreenSharing}
        onToggleMute={toggleAudio}
        onToggleVideo={toggleVideo}
        onToggleScreenShare={toggleScreenShare}
        showCaptions={showCaptions}
        onToggleCaptions={toggleCaptions}
        showSidebar={showSidebar}
        onToggleSidebar={handleToggleSidebar}
        showChat={showChat}
        onToggleChat={handleToggleChat}
        unreadChat={unreadChat}
        pendingJoinCount={joinRequests.length}
        onReaction={handleReaction}
        onLeave={handleLeave}
        onOpenSettings={() => setShowSettings(true)}
      />

      {/* Emoji Rain overlay */}
      <EmojiRain bursts={emojiBursts} />

      <MeetingSettingsModal
        open={showSettings}
        onClose={() => setShowSettings(false)}
        inclusiveMode={inclusiveMode}
        modeLocked={true}
        onToggleInclusive={handleToggleInclusive}
        showCaptions={showCaptions}
        onToggleCaptions={toggleCaptions}
        speechLanguage={speechLanguage}
        onSpeechLanguageChange={setSpeechLanguage}
        onSelectDevice={selectMediaDevice}
        activeAudioDeviceId={activeDeviceIds.audio}
        activeVideoDeviceId={activeDeviceIds.video}
        themeOverride={theme}
        onToggleThemeOverride={toggleTheme}
      />

      {showModeLockedModal && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[10000] flex items-center justify-center p-4"
          onClick={() => setShowModeLockedModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Meeting mode locked"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="cv-modal-enter relative w-full max-w-sm rounded-[24px] border p-6 space-y-4 shadow-2xl"
            style={{
              background: "var(--cv-surface)",
              borderColor: "var(--cv-border-strong)",
              color: "var(--cv-text)",
            }}
          >
            <button
              type="button"
              onClick={() => setShowModeLockedModal(false)}
              aria-label="Close modal"
              title="Close"
              className="cv-close-btn absolute top-4 right-4"
            >
              <X size={14} />
            </button>
            <div className="flex items-center gap-3 pr-7">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: "var(--cv-accent-soft)", color: "var(--cv-accent)" }}
              >
                <Lock size={18} />
              </div>
              <div>
                <h2 className="cv-display text-base font-semibold">
                  {inclusiveMode ? "Inclusive Mode Active" : "Normal Mode Active"}
                </h2>
                <p className="text-[11px]" style={{ color: "var(--cv-text-muted)" }}>
                  Session mode is locked while in this room
                </p>
              </div>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: "var(--cv-text-muted)" }}>
              To change your meeting mode, leave this meeting and rejoin through the lobby.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={handleLeaveAndReturnToLobby}
                className="w-full py-2.5 px-4 rounded-full text-xs font-semibold cursor-pointer"
                style={{ background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }}
              >
                Leave &amp; Return to Lobby
              </button>
              <button
                type="button"
                onClick={() => setShowModeLockedModal(false)}
                className="w-full py-2 px-4 rounded-full border text-xs font-medium cursor-pointer"
                style={{
                  background: "var(--cv-surface-muted)",
                  borderColor: "var(--cv-border)",
                  color: "var(--cv-text)",
                }}
              >
                Stay in Meeting
              </button>
            </div>
          </div>
        </div>
      )}

      {showEndConfirmModal && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setShowEndConfirmModal(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="cv-modal-enter relative w-full max-w-sm rounded-[24px] border p-6 space-y-4 shadow-2xl"
            style={{
              background: "var(--cv-surface)",
              borderColor: "var(--cv-border-strong)",
              color: "var(--cv-text)",
            }}
          >
            <button
              type="button"
              onClick={() => setShowEndConfirmModal(false)}
              aria-label="Close modal"
              title="Close"
              className="cv-close-btn absolute top-4 right-4"
            >
              <X size={14} />
            </button>
            <h2 className="cv-display text-lg font-semibold pr-7">End or Leave Meeting?</h2>
            <p className="text-xs leading-relaxed" style={{ color: "var(--cv-text-muted)" }}>
              Participants are still in this room. You can leave without closing the call or end the session for everyone.
            </p>
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleEndMeetingForAll}
                className="w-full py-2.5 px-4 rounded-full text-xs font-semibold text-white cursor-pointer"
                style={{ background: "var(--cv-danger)" }}
              >
                End Meeting for Everyone
              </button>
              <button
                type="button"
                onClick={completeLeave}
                className="w-full py-2.5 px-4 rounded-full border text-xs font-semibold cursor-pointer"
                style={{
                  background: "var(--cv-surface-muted)",
                  borderColor: "var(--cv-border-strong)",
                  color: "var(--cv-text)",
                }}
              >
                Leave Meeting Only
              </button>
              <button
                type="button"
                onClick={() => setShowEndConfirmModal(false)}
                className="w-full py-2 text-xs font-medium cursor-pointer hover:opacity-80"
                style={{ color: "var(--cv-text-muted)" }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {showLockerChoiceModal && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[80] flex items-center justify-center p-4"
          onClick={() => setShowLockerChoiceModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Smart Meeting Locker options"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="cv-modal-enter relative w-full max-w-sm rounded-[24px] border p-6 space-y-4 shadow-2xl"
            style={{
              background: "var(--cv-surface)",
              borderColor: "var(--cv-border-strong)",
              color: "var(--cv-text)",
            }}
          >
            <button
              type="button"
              onClick={() => setShowLockerChoiceModal(false)}
              aria-label="Close modal"
              title="Close"
              className="cv-close-btn absolute top-4 right-4"
            >
              <X size={14} />
            </button>
            <h2 className="cv-display text-lg font-semibold pr-7">Smart Meeting Locker</h2>
            <p className="text-xs leading-relaxed" style={{ color: "var(--cv-text-muted)" }}>
              Choose how to access your Smart Meeting Locker while in an active meeting.
            </p>
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowLockerChoiceModal(false);
                  const tok = getStoredLockerToken();
                  const dest = `/locker?theme=${encodeURIComponent(theme)}${tok ? `#locker_token=${encodeURIComponent(tok)}` : ""}`;
                  window.open(dest, "_blank", "noopener,noreferrer");
                }}
                className="w-full py-2.5 px-4 rounded-full text-xs font-semibold cursor-pointer text-white"
                style={{ background: "var(--cv-accent)" }}
              >
                Open Smart Meeting Locker
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenLockerAfterMeeting(true);
                  setShowLockerChoiceModal(false);
                  setMeetingNotice("Smart Meeting Locker will open automatically when your meeting ends.");
                  setTimeout(() => setMeetingNotice(""), 3500);
                }}
                className="w-full py-2.5 px-4 rounded-full border text-xs font-semibold cursor-pointer"
                style={{
                  background: "var(--cv-surface-muted)",
                  borderColor: "var(--cv-border-strong)",
                  color: "var(--cv-text)",
                }}
              >
                View After Meeting (Stay in Call)
              </button>
              <button
                type="button"
                onClick={() => setShowLockerChoiceModal(false)}
                className="w-full py-2 text-xs font-medium cursor-pointer hover:opacity-80"
                style={{ color: "var(--cv-text-muted)" }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {showSaveModal && (
        <SaveMeetingModal
          isSaving={isSaving}
          hasRecording={Boolean(recordedBlob && recordedBlob.size > 0)}
          transcriptCount={finishedTranscript.current.length}
          recordingBytes={recordedBlob?.size || 0}
          meetingName={meetingName}
          saveError={saveError}
          lockerLocked={saveLockerLocked}
          lockerHasPassword={saveLockerHasPassword}
          unlockPassword={saveUnlockPassword}
          forgotPasswordUrl={`${LOGIN_APP_URL}/dashboard?lockerAction=reset-password&theme=${encodeURIComponent(theme)}`}
          onUnlockPasswordChange={setSaveUnlockPassword}
          onUnlockAndSave={handleUnlockAndSave}
          onDownloadLocal={handleDownloadRecordingLocally}
          onSave={() => handleSaveMeeting()}
          onDiscard={handleDiscard}
          onCancel={handleDiscard}
        />
      )}
    </div>
  );
}
