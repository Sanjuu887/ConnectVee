import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { BACKEND_URL } from "../../config/networkConfig";
import { useAnimatedPresence } from "../../hooks/useAnimatedPresence";
import { CAPTION_LANGUAGES } from "../captions/captionEngine";
import "./inclusive.css";

const api = BACKEND_URL;
const trackerModule = api + "/inclusive/tracker/adapter.js";
const idleAvatar = { status: "Waiting for speech", text: "", speaker: "", frame: "", gloss: "", glosses: [] };

function pause(ms, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}

async function prepareFrame(url, signal) {
  for (let attempts = 0; attempts < 24; attempts++) {
    const response = await fetch(api + url, { signal });
    if (response.status === 202) {
      await pause(500, signal);
      continue;
    }
    if (!response.ok) throw new Error("Avatar animation unavailable");
    const frame = URL.createObjectURL(await response.blob());
    try {
      const image = new Image();
      image.src = frame;
      await image.decode();
      return frame;
    } catch (error) {
      URL.revokeObjectURL(frame);
      throw error;
    }
  }
  throw new Error("Avatar animation is taking too long");
}

function useAvatar(speech) {
  const [avatar, setAvatar] = useState(idleAvatar);
  const player = useRef(null);
  const cursor = useRef(speech.at(-1)?.id ?? 0);

  useEffect(() => {
    const controller = new AbortController();
    player.current = { controller, queue: [], running: false };
    return () => {
      controller.abort();
      player.current = null;
    };
  }, []);

  useEffect(() => {
    const active = player.current;
    const entries = speech.filter((item) => item.id > cursor.current);
    cursor.current = speech.at(-1)?.id ?? cursor.current;
    if (!active || !entries.length) return;
    active.queue.push(...entries.slice(-4));
    if (active.queue.length > 4) active.queue.splice(0, active.queue.length - 4);
    if (active.running) return;

    active.running = true;
    const { signal } = active.controller;
    void (async () => {
      while (active.queue.length && !signal.aborted) {
        const { text, speaker = "" } = active.queue.shift();
        setAvatar({ ...idleAvatar, status: "Preparing signs", text, speaker });
        try {
          const response = await fetch(api + "/inclusive/translate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text }),
            signal,
          });
          if (!response.ok) throw new Error("Translation unavailable");
          const result = await response.json();
          const glosses = Array.isArray(result.glosses) ? result.glosses : [];
          for (const token of result.tokens) {
            if (signal.aborted) break;
            let frame = "";
            try {
              if (token.preview_url) frame = await prepareFrame(token.preview_url, signal);
              if (signal.aborted) break;
              const status = frame
                ? "Signing"
                : token.kind === "unknown" ? "Unsupported word" : "No animation for this sign";
              setAvatar({ status, text, speaker, frame, gloss: frame ? token.gloss : token.token, glosses });
              await pause(token.duration_ms, signal);
              if (!signal.aborted) setAvatar({ ...idleAvatar, text, speaker, glosses });
            } catch {
              if (!signal.aborted) {
                setAvatar({ ...idleAvatar, text, speaker, gloss: token.gloss, glosses, status: "Avatar clip unavailable" });
                await pause(1100, signal);
              }
            } finally {
              if (frame) URL.revokeObjectURL(frame);
            }
          }
          if (!signal.aborted) setAvatar({ ...idleAvatar, text, speaker, glosses });
        } catch {
          if (!signal.aborted) {
            setAvatar({ ...idleAvatar, text, speaker, status: "Speech-to-Avatar could not translate this caption" });
          }
        }
      }
      active.running = false;
    })();
  }, [speech]);

  return avatar;
}

function classifyStatusTone(text = "") {
  const lower = String(text).toLowerCase();
  if (/(unavailable|could not|error|denied|failed|unable)/.test(lower)) return "failed";
  if (/(waiting|loading|unsupported|no animation|turn on|uncertain|low confidence|recognizing|preparing|detecting)/.test(lower)) return "uncertain";
  return "ready";
}

function AvatarStage({ speech }) {
  const avatar = useAvatar(speech);
  const avatarTone = classifyStatusTone(avatar.status);
  return (
    <div className="inclusive-stage-wrap">
      <div className="inclusive-avatar">
        {avatar.frame ? (
          <img src={avatar.frame} alt={"Avatar signing " + avatar.gloss} />
        ) : (
          <div className="inclusive-avatar-empty">
            <span className="inclusive-avatar-placeholder">{avatar.gloss || avatar.status}</span>
            <small>3D sign avatar animates automatically from live meeting speech</small>
          </div>
        )}
      </div>

      <div className="inclusive-status-row">
        <span className={`inclusive-status-pill ${avatarTone}`} role="status">
          {avatar.status}
        </span>
        {avatar.gloss && <span className="inclusive-gloss-badge">{avatar.gloss}</span>}
      </div>

      {avatar.glosses?.length > 0 && (
        <div className="inclusive-gloss-list" aria-label="Sign gloss sequence">
          {avatar.glosses.map((g, i) => (
            <span key={`${g}-${i}`} className={`inclusive-gloss-chip ${g === avatar.gloss ? "active" : ""}`}>
              {g}
            </span>
          ))}
        </div>
      )}

      {avatar.text && (
        <p className="inclusive-caption">
          <strong>{avatar.speaker ? `Speech · ${avatar.speaker}` : "Speech"}</strong> {avatar.text}
        </p>
      )}
    </div>
  );
}

export default function InclusivePanel({
  open,
  connected,
  stream,
  cameraOn,
  micOn,
  speechStatus,
  speech,
  caption,
  userId,
  sendMessage,
  signedAudioStatus,
  speechLanguage,
  onSpeechLanguageChange,
  onClose,
  onLocalSpeechTest,
  onEnableCamera,
  onEnableMic,
}) {
  const [signStatus, setSignStatus] = useState("Camera sign tracking ready");
  const [signConfidence, setSignConfidence] = useState(null);
  const [trackLive, setTrackLive] = useState(false);
  const [capabilities, setCapabilities] = useState(null);
  const [showVocab, setShowVocab] = useState(false);
  const [manualText, setManualText] = useState("");
  const camera = useRef(null);
  const sendMessageRef = useRef(sendMessage);
  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  const cameraReady = cameraOn && trackLive;
  const detectSigns = open && connected && cameraReady;
  const { rendered, visible } = useAnimatedPresence(open, 200);

  useEffect(() => {
    if (!open || capabilities) return;
    const controller = new AbortController();
    fetch(api + "/inclusive/capabilities", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setCapabilities(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [open, capabilities]);

  useEffect(() => {
    if (!stream) {
      const raf = requestAnimationFrame(() => setTrackLive(false));
      return () => cancelAnimationFrame(raf);
    }
    const cleanups = new Set();
    const watchTrack = (track) => {
      for (const event of ["ended", "mute", "unmute"]) {
        track.addEventListener(event, sync);
      }
      cleanups.add(() => {
        for (const event of ["ended", "mute", "unmute"]) {
          track.removeEventListener(event, sync);
        }
      });
    };
    const sync = () => {
      const tracks = stream.getVideoTracks();
      tracks.forEach(watchTrack);
      setTrackLive(
        tracks.some((track) => track.readyState === "live" && track.enabled && !track.muted),
      );
    };
    const initRaf = requestAnimationFrame(sync);
    const onAddTrack = (e) => {
      if (e.track?.kind === "video") {
        watchTrack(e.track);
        sync();
      }
    };
    const onRemoveTrack = () => sync();
    stream.addEventListener("addtrack", onAddTrack);
    stream.addEventListener("removetrack", onRemoveTrack);

    return () => {
      cancelAnimationFrame(initRaf);
      stream.removeEventListener("addtrack", onAddTrack);
      stream.removeEventListener("removetrack", onRemoveTrack);
      cleanups.forEach((fn) => fn());
    };
  }, [cameraOn, stream]);

  // Automatic bidirectional operation while Inclusive Mode is enabled
  useEffect(() => {
    if (!detectSigns || !camera.current) return;
    const video = camera.current;
    let active = true;
    let stop;
    video.srcObject = stream;
    sendMessageRef.current("inclusive-sign-state", { enabled: true });
    setSignStatus("Loading trained sign recognition model...");
    setSignConfidence(null);
    void (async () => {
      try {
        await video.play();
        if (!active) return;
        const { startSignRecognition } = await import(/* @vite-ignore */ trackerModule);
        if (!active) return;
        stop = startSignRecognition(video, stream, {
          status: (text, info) => {
            if (!active) return;
            setSignStatus(text);
            if (typeof info?.score === "number") {
              setSignConfidence(Math.round(info.score * 100));
            }
          },
          publish: (text, meta) => {
            if (!active) return;
            if (typeof meta?.score === "number") {
              setSignConfidence(Math.round(meta.score * 100));
            }
            sendMessageRef.current("inclusive-sign-caption", { text });
          },
        });
      } catch {
        if (active) {
          setSignStatus("Sign recognition could not start. Verify camera access and tracker assets.");
        }
      }
    })();
    return () => {
      active = false;
      stop?.();
      video.srcObject = null;
      sendMessageRef.current("inclusive-sign-state", { enabled: false });
    };
  }, [detectSigns, stream]);

  if (!rendered) return null;

  const handleManualTranslate = (event) => {
    event.preventDefault();
    const trimmed = manualText.trim();
    if (!trimmed || !connected) return;
    if (onLocalSpeechTest) onLocalSpeechTest(trimmed);
    else sendMessage("speech", { text: trimmed });
    setManualText("");
  };

  return (
    <aside
      className={`inclusive-panel ${visible ? "" : "inclusive-panel-hidden"}`}
      aria-label="Inclusive Mode"
    >
      <header className="inclusive-header">
        <div>
          <h2>Inclusive Mode</h2>
          <p className="inclusive-conn-pill">
            <span className={`inclusive-dot ${connected ? "online" : ""}`} />
            {connected ? "Automatic two-way active" : "Waiting for room connection"}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            className="inclusive-close"
            onClick={onClose}
            aria-label="Close Inclusive Mode"
            title="Minimize Inclusive Mode"
          >
            <X size={14} />
          </button>
        )}
      </header>

      {/* Prominent Sign Avatar Stage (~top of workspace) */}
      {connected && <AvatarStage speech={speech} />}

      {/* Compact Two-Way Speech ↔ Sign Telemetry & Quick Actions */}
      <section className="inclusive-status-section">
        <div className="inclusive-media">
          <span className={micOn ? "active" : ""}>Microphone {micOn ? "on" : "off"}</span>
          <span className={cameraReady ? "active" : ""}>Camera {cameraReady ? "on" : "off"}</span>
          {!cameraReady && onEnableCamera && (
            <button
              type="button"
              onClick={onEnableCamera}
              className="inclusive-quick-fix"
            >
              Turn on camera
            </button>
          )}
          {!micOn && onEnableMic && (
            <button
              type="button"
              onClick={onEnableMic}
              className="inclusive-quick-fix"
            >
              Unmute mic
            </button>
          )}
        </div>

        <div className="inclusive-pipelines-grid">
          <div className="inclusive-pipeline-card">
            <span className="inclusive-pipeline-label">Speech → Sign</span>
            <p role="status" className="inclusive-subtext-compact">
              {speechStatus}
            </p>
          </div>

          <div className="inclusive-pipeline-card">
            <div className="flex items-center justify-between gap-2">
              <span className="inclusive-pipeline-label">Sign → Speech</span>
              {signConfidence !== null && detectSigns && (
                <span className="inclusive-conf-badge">{signConfidence}%</span>
              )}
            </div>
            <p
              role="status"
              className="inclusive-subtext-compact"
              style={{
                color:
                  classifyStatusTone(detectSigns ? signStatus : "waiting") === "failed"
                    ? "var(--cv-danger)"
                    : classifyStatusTone(detectSigns ? signStatus : "waiting") === "uncertain"
                      ? "var(--cv-amber)"
                      : "var(--cv-emerald)",
              }}
            >
              {detectSigns
                ? signStatus
                : !connected
                  ? "Waiting for room connection"
                  : "Turn on your meeting camera to recognize signs"}
            </p>
          </div>
        </div>

        {signedAudioStatus && (
          <p role="status" className="inclusive-subtext">
            <strong style={{ color: "var(--cv-text)" }}>Room Speech Output:</strong> {signedAudioStatus}
          </p>
        )}

        <video ref={camera} muted playsInline aria-hidden="true" className="inclusive-tracker-video" />

        {caption && (
          <p className="inclusive-caption" aria-live="polite">
            <strong>
              Signed · {caption.sender === userId ? "You" : caption.senderName || caption.sender}
            </strong>{" "}
            {caption.text}
          </p>
        )}
      </section>

      {/* Compact controls underneath */}
      <section>
        {connected && (
          <form className="inclusive-phrase-form" onSubmit={handleManualTranslate}>
            <input
              type="text"
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="Send phrase to sign avatar (e.g. hello)..."
              maxLength={200}
            />
            <button type="submit" disabled={!manualText.trim()}>
              Sign
            </button>
          </form>
        )}

        <label className="inclusive-select-label">
          <span>Speech recognition language</span>
          <select value={speechLanguage} onChange={(event) => onSpeechLanguageChange(event.target.value)}>
            <option value="auto">Auto-detect (multilingual)</option>
            {CAPTION_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label === lang.native ? lang.label : `${lang.label} (${lang.native})`}
              </option>
            ))}
          </select>
        </label>
      </section>

      {capabilities && (
        <section>
          <button
            type="button"
            className="inclusive-vocab-btn"
            onClick={() => setShowVocab((v) => !v)}
            aria-expanded={showVocab}
          >
            {showVocab ? "Hide" : "Show"} Sign Vocabulary ({capabilities.speech_signs?.length || 0} signs ·{" "}
            {capabilities.recognition_labels?.length || 0} camera signs)
          </button>
          {showVocab && (
            <div className="inclusive-vocab-box">
              <p className="inclusive-vocab-heading">Camera-Recognized Signs</p>
              <div className="inclusive-vocab-tags">
                {(capabilities.recognition_labels || []).map((label) => (
                  <span key={label}>{label}</span>
                ))}
              </div>
              <p className="inclusive-vocab-heading">Avatar Vocabulary</p>
              <div className="inclusive-vocab-tags">
                {(capabilities.speech_signs || []).map((sign) => (
                  <span key={sign}>{sign}</span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </aside>
  );
}
