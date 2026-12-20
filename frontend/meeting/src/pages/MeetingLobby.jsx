import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useSearchParams, useNavigate } from "react-router-dom";
import { CheckCircle, XCircle, ArrowLeft, Sun, Moon } from "lucide-react";
import { BACKEND_URL, LOGIN_APP_URL } from "../config/networkConfig";
import { buildAudioCaptureConstraints } from "../hooks/webrtcHelpers";
import { roomFetch, saveGuestCredential } from "../features/identity/roomSession";
import { receiveLockerToken, getStoredLockerToken, clearLockerSession } from "../features/locker/session";
import { useTheme } from "../features/theme.jsx";
import ConnectVeeLoader, { ConnectVeeEmblem } from "../components/ConnectVeeLoader";
import PreJoinStudio from "../components/PreJoinStudio";

export default function MeetingLobby() {
  const { roomId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const themeRef = useRef(theme);
  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    document.title = "ConnectVee · Meeting Lobby";
  }, []);

  const inviteToken = (searchParams.get("invite") || "").trim();
  const initialUserName = (() => {
    const fromUname = (searchParams.get("uname") || "").trim();
    if (fromUname) return fromUname;
    try {
      const stored = JSON.parse(localStorage.getItem("connectvee_user") || "{}");
      if (stored?.displayName && stored.displayName.trim()) return stored.displayName.trim();
    } catch { /* ignore */ }
    return "";
  })();
  const [displayNameInput, setDisplayNameInput] = useState(
    initialUserName === "Guest" ? "" : initialUserName,
  );
  const [nameError, setNameError] = useState("");
  const [joinError, setJoinError] = useState("");
  const userName = displayNameInput.trim() || "Guest";

  const [step, setStep] = useState("loading"); // "loading" | "mode-select" | "waiting" | "approved" | "rejected" | "not-found" | "expired"
  const [meetingName, setMeetingName] = useState(
    (searchParams.get("meetingName") || "").trim(),
  );
  const [hostName, setHostName] = useState("");
  const [selectedMode, setSelectedMode] = useState(
    searchParams.get("mode") === "inclusive" ? "inclusive" : "normal",
  );
  const [recordingPreference, setRecordingPreference] = useState(null);

  // Studio device preview state
  const previewRef = useRef(null);
  const previewStreamRef = useRef(null);
  const [previewStream, setPreviewStream] = useState(null);
  const [cameraAllowed, setCameraAllowed] = useState(null);
  const [micAllowed, setMicAllowed] = useState(null);
  const [enableCamera, setEnableCamera] = useState(true);
  const [enableMic, setEnableMic] = useState(true);
  const [permissionLoading, setPermissionLoading] = useState(false);
  const [audioDevices, setAudioDevices] = useState([]);
  const [videoDevices, setVideoDevices] = useState([]);
  const [selectedAudioId, setSelectedAudioId] = useState(
    () => localStorage.getItem("connectvee_audio_device") || "",
  );
  const [selectedVideoId, setSelectedVideoId] = useState(
    () => localStorage.getItem("connectvee_video_device") || "",
  );
  const mediaAvailable = Boolean(navigator.mediaDevices?.getUserMedia);

  const pollRef = useRef(null);

  const stopPreview = useCallback(() => {
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach((t) => t.stop());
      previewStreamRef.current = null;
    }
    setPreviewStream(null);
    if (previewRef.current) previewRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    return () => stopPreview();
  }, [stopPreview]);

  useEffect(() => {
    receiveLockerToken();
    const uemail = searchParams.get("uemail") || "";
    const uname = searchParams.get("uname") || "";
    const uinitials = searchParams.get("uinitials") || "";
    if (uname || uemail || uinitials) {
      try {
        localStorage.setItem(
          "connectvee_user",
          JSON.stringify({ displayName: uname, email: uemail, initials: uinitials }),
        );
      } catch { /* ignore */ }
    }
    let active = true;
    (async () => {
      try {
        const res = await fetch(
          `${BACKEND_URL}/room/${encodeURIComponent(roomId)}${inviteToken ? `?invite=${encodeURIComponent(inviteToken)}` : ""}`,
        );
        const data = await res.json();
        if (!active) return;
        if (!data.exists) {
          setStep("not-found");
          return;
        }
        setMeetingName(data.meeting_name || "Meeting");
        setHostName(data.host || "Host");
        if (data.expired) {
          setStep("expired");
          return;
        }
        if (inviteToken && data.invite_valid === false) {
          setJoinError("This invitation link is invalid or no longer active.");
          setStep("rejected");
          return;
        }
        if (data.requires_auth) {
          const redirectToSignIn = () => {
            const authParams = new URLSearchParams({
              redirect: "meeting",
              room: roomId,
              theme: themeRef.current,
            });
            if (data.meeting_name) authParams.set("meetingName", data.meeting_name);
            if (inviteToken) authParams.set("invite", inviteToken);
            window.location.replace(`${LOGIN_APP_URL}/signin?${authParams.toString()}`);
          };
          const token = getStoredLockerToken();
          if (!token) {
            redirectToSignIn();
            return;
          }
          try {
            const idRes = await fetch(`${BACKEND_URL}/meeting-identity`, {
              headers: { Authorization: `Bearer ${token}` },
              cache: "no-store",
            });
            if (!active) return;
            if (!idRes.ok) {
              await clearLockerSession().catch(() => {});
              redirectToSignIn();
              return;
            }
          } catch {
            if (!active) return;
            redirectToSignIn();
            return;
          }
        }
        setStep("mode-select");
      } catch {
        if (active) setStep("not-found");
      }
    })();
    return () => { active = false; };
  }, [roomId, inviteToken, searchParams]);

  const requestLobbyPreview = useCallback(async (audioId = selectedAudioId, videoId = selectedVideoId) => {
    if (!mediaAvailable) {
      setCameraAllowed(false);
      setMicAllowed(false);
      setEnableCamera(false);
      setEnableMic(false);
      return;
    }
    setPermissionLoading(true);
    try {
      stopPreview();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoId ? { deviceId: { exact: videoId } } : true,
        audio: buildAudioCaptureConstraints(audioId),
      });
      previewStreamRef.current = stream;
      setPreviewStream(stream);
      setCameraAllowed(stream.getVideoTracks().length > 0);
      setMicAllowed(stream.getAudioTracks().length > 0);
      if (previewRef.current && stream.getVideoTracks().length > 0) {
        previewRef.current.srcObject = stream;
        previewRef.current.play().catch(() => {});
      }
      const list = (await navigator.mediaDevices.enumerateDevices?.()) || [];
      setAudioDevices(list.filter((d) => d.kind === "audioinput"));
      setVideoDevices(list.filter((d) => d.kind === "videoinput"));
    } catch {
      let gotAudio = false;
      let gotVideo = false;
      let fallbackStream = null;
      try {
        const vs = await navigator.mediaDevices.getUserMedia({
          video: videoId ? { deviceId: { exact: videoId } } : true,
          audio: false,
        });
        gotVideo = vs.getVideoTracks().length > 0;
        fallbackStream = vs;
      } catch {
        if (videoId) {
          try {
            const vs = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
            gotVideo = vs.getVideoTracks().length > 0;
            fallbackStream = vs;
          } catch { /* ignore */ }
        }
      }
      try {
        const as = await navigator.mediaDevices.getUserMedia({
          video: false,
          audio: buildAudioCaptureConstraints(audioId),
        });
        gotAudio = as.getAudioTracks().length > 0;
        as.getTracks().forEach((t) => t.stop());
      } catch {
        if (audioId) {
          try {
            const as = await navigator.mediaDevices.getUserMedia({
              video: false,
              audio: buildAudioCaptureConstraints(),
            });
            gotAudio = as.getAudioTracks().length > 0;
            as.getTracks().forEach((t) => t.stop());
          } catch { /* ignore */ }
        }
      }
      setCameraAllowed(gotVideo);
      setMicAllowed(gotAudio);
      if (!gotVideo) setEnableCamera(false);
      if (!gotAudio) setEnableMic(false);
      if (fallbackStream) {
        previewStreamRef.current = fallbackStream;
        setPreviewStream(fallbackStream);
        if (previewRef.current) {
          previewRef.current.srcObject = fallbackStream;
          previewRef.current.play().catch(() => {});
        }
      }
      try {
        const list = (await navigator.mediaDevices.enumerateDevices?.()) || [];
        setAudioDevices(list.filter((d) => d.kind === "audioinput"));
        setVideoDevices(list.filter((d) => d.kind === "videoinput"));
      } catch { /* ignore */ }
    } finally {
      setPermissionLoading(false);
    }
  }, [mediaAvailable, selectedAudioId, selectedVideoId, stopPreview]);

  useEffect(() => {
    if (
      cameraAllowed &&
      enableCamera &&
      previewStreamRef.current &&
      previewRef.current &&
      previewRef.current.srcObject !== previewStreamRef.current
    ) {
      previewRef.current.srcObject = previewStreamRef.current;
      previewRef.current.play().catch(() => {});
    }
  }, [cameraAllowed, enableCamera, step]);

  const buildLobbyHandoff = useCallback(() => {
    const permissionsCompleted = cameraAllowed !== null || micAllowed !== null;
    if (!permissionsCompleted) return null;
    return {
      lobbyAdmitted: true,
      roomId,
      cameraAllowed: Boolean(cameraAllowed),
      micAllowed: Boolean(micAllowed),
      enableCamera: Boolean(cameraAllowed && enableCamera),
      enableMic: Boolean(micAllowed && enableMic),
      audioDeviceId: selectedAudioId || "",
      videoDeviceId: selectedVideoId || "",
    };
  }, [cameraAllowed, micAllowed, enableCamera, enableMic, selectedAudioId, selectedVideoId, roomId]);

  const startPolling = (lobbyUserId, confirmedName, modeToUse, handoffState) => {
    if (pollRef.current) clearInterval(pollRef.current);
    const allParams = new URLSearchParams(searchParams);
    allParams.delete("name");
    if (confirmedName) allParams.set("uname", confirmedName);
    if (meetingName) allParams.set("meetingName", meetingName);
    allParams.set("mode", modeToUse);
    allParams.set("theme", theme);
    if (recordingPreference !== null) {
      allParams.set("recConsent", recordingPreference ? "1" : "0");
    }
    pollRef.current = setInterval(async () => {
      try {
        const res = await roomFetch(roomId, `check-approval/${encodeURIComponent(lobbyUserId)}`);
        if (res.status === 403 || res.status === 404) {
          clearInterval(pollRef.current);
          setStep("rejected");
          return;
        }
        const data = await res.json();
        if (data.status === "approved") {
          clearInterval(pollRef.current);
          setStep("approved");
          setTimeout(() => {
            stopPreview();
            navigate(`/join/${roomId}?${allParams.toString()}`, {
              replace: true,
              state: handoffState,
            });
          }, 600);
        } else if (data.status === "rejected") {
          clearInterval(pollRef.current);
          setStep("rejected");
        }
      } catch {
        // retry on next tick
      }
    }, 2000);
  };

  const handleRequestJoin = async () => {
    const trimmedName = displayNameInput.trim();
    if (trimmedName.length < 2) {
      setNameError("Please enter your display name (at least 2 characters).");
      return;
    }
    setNameError("");
    setJoinError("");
    const modeToUse = selectedMode || "normal";
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("name");
    nextParams.set("uname", trimmedName);
    if (meetingName) nextParams.set("meetingName", meetingName);
    nextParams.set("mode", modeToUse);
    nextParams.set("theme", theme);
    if (recordingPreference !== null) {
      nextParams.set("recConsent", recordingPreference ? "1" : "0");
    }
    try {
      const res = await roomFetch(roomId, "request-join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_name: trimmedName,
          mode: modeToUse,
          invite_token: inviteToken || undefined,
          rejoin: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        const authParams = new URLSearchParams({
          redirect: "meeting",
          room: roomId,
          theme,
        });
        if (meetingName) authParams.set("meetingName", meetingName);
        if (inviteToken) authParams.set("invite", inviteToken);
        window.location.replace(`${LOGIN_APP_URL}/signin?${authParams.toString()}`);
        return;
      }
      if (res.status === 410) {
        setStep("expired");
        return;
      }
      if (!res.ok) {
        setJoinError(data.detail || "You do not have permission to join this meeting.");
        setStep("rejected");
        return;
      }
      const handoffState = buildLobbyHandoff();
      saveGuestCredential(roomId, data.guest_credential);
      if (data.status === "approved") {
        stopPreview();
        navigate(`/join/${roomId}?${nextParams.toString()}`, {
          replace: true,
          state: handoffState,
        });
      } else if (data.status === "pending") {
        setStep("waiting");
        startPolling(data.user_id, trimmedName, modeToUse, handoffState);
      } else if (data.status === "rejected") {
        setStep("rejected");
      } else if (data.status === "room_not_found") {
        setStep("not-found");
      }
    } catch {
      setStep("not-found");
    }
  };

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const goBack = () => {
    stopPreview();
    window.location.href = `${LOGIN_APP_URL}/dashboard`;
  };

  if (step === "loading") {
    return (
      <ConnectVeeLoader
        fullscreen
        size="lg"
        message="Verifying meeting room..."
        submessage="Checking room availability and admission settings"
      />
    );
  }

  if (step === "mode-select") {
    const checked = cameraAllowed !== null || micAllowed !== null;
    return (
      <PreJoinStudio
        roleLabel="Pre-Join Lobby"
        meetingName={meetingName}
        roomId={roomId}
        hostName={hostName}
        isHost={false}
        displayName={displayNameInput}
        onDisplayNameChange={(val) => {
          setDisplayNameInput(val);
          if (nameError) setNameError("");
        }}
        nameError={nameError}
        inclusiveMode={selectedMode === "inclusive"}
        onSelectMode={(inc) => setSelectedMode(inc ? "inclusive" : "normal")}
        modeSelected={true}
        previewRef={previewRef}
        previewStream={previewStream}
        cameraAllowed={cameraAllowed}
        micAllowed={micAllowed}
        enableCamera={enableCamera}
        enableMic={enableMic}
        onToggleCamera={() => {
          if (!cameraAllowed) return;
          const next = !enableCamera;
          setEnableCamera(next);
          previewStreamRef.current?.getVideoTracks().forEach((t) => { t.enabled = next; });
        }}
        onToggleMic={() => {
          if (!micAllowed) return;
          const next = !enableMic;
          setEnableMic(next);
          previewStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = next; });
        }}
        onRequestPermissions={!checked ? () => requestLobbyPreview() : undefined}
        permissionLoading={permissionLoading}
        insecureContext={!mediaAvailable}
        mediaAvailable={mediaAvailable}
        audioDevices={audioDevices}
        videoDevices={videoDevices}
        selectedAudioId={selectedAudioId}
        selectedVideoId={selectedVideoId}
        onSelectAudioDevice={(id) => {
          setSelectedAudioId(id);
          try { localStorage.setItem("connectvee_audio_device", id); } catch { /* ignore */ }
          void requestLobbyPreview(id, selectedVideoId);
        }}
        onSelectVideoDevice={(id) => {
          setSelectedVideoId(id);
          try { localStorage.setItem("connectvee_video_device", id); } catch { /* ignore */ }
          void requestLobbyPreview(selectedAudioId, id);
        }}
        primaryButtonLabel="Join Meeting"
        onPrimaryAction={handleRequestJoin}
        secondaryRetryLabel={checked && !cameraAllowed && !micAllowed ? "Retry Permissions" : ""}
        onRetryPermissions={() => requestLobbyPreview()}
        onGoBack={goBack}
        backLabel="Dashboard"
        recordingPreference={recordingPreference}
        onSelectRecordingPreference={setRecordingPreference}
      />
    );
  }

  return (
    <div
      data-theme={theme}
      className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 transition-colors duration-250"
      style={{ background: "var(--cv-bg)", color: "var(--cv-text)" }}
    >
      <div className="fixed top-4 inset-x-4 sm:inset-x-8 flex items-center justify-between pointer-events-none z-40">
        <div className="pointer-events-auto">
          <ConnectVeeEmblem darkSurface={isDark} size={26} />
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${isDark ? "light" : "dark"} theme`}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer transition-colors"
          style={{
            background: "var(--cv-surface)",
            borderColor: "var(--cv-border-strong)",
            color: "var(--cv-text)",
          }}
        >
          {isDark ? <Sun size={14} style={{ color: "var(--cv-accent)" }} /> : <Moon size={14} />}
          <span>{isDark ? "Light" : "Dark"}</span>
        </button>
      </div>

      {step === "not-found" && (
        <div
          className="w-full max-w-md rounded-[24px] border p-8 text-center space-y-4"
          style={{
            background: "var(--cv-surface)",
            borderColor: "var(--cv-border-strong)",
            boxShadow: "var(--cv-shadow)",
          }}
        >
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ background: "rgba(239, 68, 68, 0.14)", color: "var(--cv-danger)" }}
          >
            <XCircle size={26} />
          </div>
          <h2 className="cv-display text-xl font-bold tracking-tight">Meeting Not Found</h2>
          <p className="text-sm leading-relaxed" style={{ color: "var(--cv-text-muted)" }}>
            Room code{" "}
            <code
              className="cv-mono px-2 py-0.5 rounded-md text-xs font-semibold"
              style={{ background: "var(--cv-accent-soft)", color: "var(--cv-accent)" }}
            >
              {roomId}
            </code>{" "}
            does not exist or has already ended.
          </p>
          <button
            type="button"
            onClick={goBack}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full text-sm font-semibold cursor-pointer"
            style={{ background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }}
          >
            <ArrowLeft size={16} /> Go Back to Dashboard
          </button>
        </div>
      )}

      {step === "waiting" && (
        <div
          className="w-full max-w-md rounded-[24px] border p-8 text-center space-y-4"
          style={{
            background: "var(--cv-surface)",
            borderColor: "var(--cv-border-strong)",
            boxShadow: "var(--cv-shadow)",
          }}
        >
          <ConnectVeeLoader
            size="md"
            message="Waiting for host admission..."
            submessage="The host will admit you into the meeting shortly"
            className="py-2"
          />
          <div
            className="rounded-2xl border p-4 text-left space-y-2 text-xs"
            style={{ background: "var(--cv-surface-muted)", borderColor: "var(--cv-border)" }}
          >
            <div className="flex justify-between">
              <span style={{ color: "var(--cv-text-subtle)" }}>Meeting</span>
              <span className="font-semibold">{meetingName}</span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: "var(--cv-text-subtle)" }}>Mode</span>
              <span className="font-semibold capitalize" style={{ color: "var(--cv-accent)" }}>
                {selectedMode} Mode
              </span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: "var(--cv-text-subtle)" }}>Joining as</span>
              <span className="font-semibold">{userName}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (pollRef.current) clearInterval(pollRef.current);
              void roomFetch(roomId, "cancel-join", { method: "POST" }).catch(() => {});
              setStep("mode-select");
            }}
            className="w-full py-2.5 rounded-full border text-xs font-semibold cursor-pointer"
            style={{
              background: "var(--cv-surface-muted)",
              borderColor: "var(--cv-border-strong)",
              color: "var(--cv-text-muted)",
            }}
          >
            Cancel Request
          </button>
        </div>
      )}

      {step === "approved" && (
        <div
          className="w-full max-w-md rounded-[24px] border p-8 text-center space-y-4"
          style={{
            background: "var(--cv-surface)",
            borderColor: "var(--cv-border-strong)",
            boxShadow: "var(--cv-shadow)",
          }}
        >
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ background: "rgba(16, 185, 129, 0.14)", color: "var(--cv-emerald)" }}
          >
            <CheckCircle size={26} />
          </div>
          <h2 className="cv-display text-xl font-bold" style={{ color: "var(--cv-emerald)" }}>
            You&apos;re Admitted
          </h2>
          <p className="text-sm" style={{ color: "var(--cv-text-muted)" }}>
            Connecting you to the meeting room...
          </p>
        </div>
      )}

      {step === "expired" && (
        <div
          className="w-full max-w-md rounded-[24px] border p-8 text-center space-y-4"
          style={{
            background: "var(--cv-surface)",
            borderColor: "var(--cv-border-strong)",
            boxShadow: "var(--cv-shadow)",
          }}
        >
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ background: "rgba(239, 68, 68, 0.14)", color: "var(--cv-danger)" }}
          >
            <XCircle size={26} />
          </div>
          <h2 className="cv-display text-xl font-bold tracking-tight">Meeting Time Has Passed</h2>
          <p className="text-sm leading-relaxed" style={{ color: "var(--cv-text-muted)" }}>
            This scheduled invitation has expired. Ask the host to reschedule or share an updated link.
          </p>
          <button
            type="button"
            onClick={goBack}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full text-sm font-semibold cursor-pointer"
            style={{ background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }}
          >
            <ArrowLeft size={16} /> Back to Dashboard
          </button>
        </div>
      )}

      {step === "rejected" && (
        <div
          className="w-full max-w-md rounded-[24px] border p-8 text-center space-y-4"
          style={{
            background: "var(--cv-surface)",
            borderColor: "var(--cv-border-strong)",
            boxShadow: "var(--cv-shadow)",
          }}
        >
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ background: "rgba(239, 68, 68, 0.14)", color: "var(--cv-danger)" }}
          >
            <XCircle size={26} />
          </div>
          <h2 className="cv-display text-xl font-bold">
            {joinError ? "Access Denied" : "Request Declined"}
          </h2>
          <p className="text-sm" style={{ color: "var(--cv-text-muted)" }}>
            {joinError || "The host declined your request to join this meeting."}
          </p>
          <button
            type="button"
            onClick={goBack}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full text-sm font-semibold cursor-pointer"
            style={{ background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }}
          >
            <ArrowLeft size={16} /> Back to Dashboard
          </button>
        </div>
      )}
    </div>
  );
}
