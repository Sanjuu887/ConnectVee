import { useEffect, useState } from "react";
import { X, Sun, Moon, Accessibility, Captions, Mic, Video, Languages } from "lucide-react";
import { useTheme } from "../features/theme.jsx";
import { useAnimatedPresence } from "../hooks/useAnimatedPresence";
import { CAPTION_LANGUAGES } from "../features/captions/captionEngine";

export default function MeetingSettingsModal({
  open,
  onClose,
  inclusiveMode,
  modeLocked = false,
  onToggleInclusive,
  showCaptions,
  onToggleCaptions,
  speechLanguage,
  onSpeechLanguageChange,
  onSelectDevice,
  activeAudioDeviceId,
  activeVideoDeviceId,
  themeOverride,
  onToggleThemeOverride,
}) {
  const ctxTheme = useTheme();
  const theme = themeOverride ?? ctxTheme.theme;
  const toggleTheme = onToggleThemeOverride ?? ctxTheme.toggleTheme;
  const [audioInputs, setAudioInputs] = useState([]);
  const [videoInputs, setVideoInputs] = useState([]);
  const [selectedAudio, setSelectedAudio] = useState(activeAudioDeviceId || "");
  const [selectedVideo, setSelectedVideo] = useState(activeVideoDeviceId || "");
  const [deviceStatus, setDeviceStatus] = useState("");

  useEffect(() => {
    setSelectedAudio(activeAudioDeviceId || "");
    setSelectedVideo(activeVideoDeviceId || "");
  }, [activeAudioDeviceId, activeVideoDeviceId]);

  useEffect(() => {
    if (!open || !navigator.mediaDevices?.enumerateDevices) return;
    let active = true;
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        if (!active) return;
        setAudioInputs(devices.filter((d) => d.kind === "audioinput"));
        setVideoInputs(devices.filter((d) => d.kind === "videoinput"));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const { rendered, visible } = useAnimatedPresence(open, 180);

  if (!rendered) return null;

  const handleAudioChange = async (deviceId) => {
    setSelectedAudio(deviceId);
    setDeviceStatus("Switching microphone...");
    const ok = await onSelectDevice?.("audio", deviceId);
    setDeviceStatus(ok ? "Microphone updated" : "Could not switch microphone");
    setTimeout(() => setDeviceStatus(""), 2500);
  };

  const handleVideoChange = async (deviceId) => {
    setSelectedVideo(deviceId);
    setDeviceStatus("Switching camera...");
    const ok = await onSelectDevice?.("video", deviceId);
    setDeviceStatus(ok ? "Camera updated" : "Could not switch camera");
    setTimeout(() => setDeviceStatus(""), 2500);
  };

  return (
    <div
      className={`cv-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 ${
        visible ? "opacity-100" : "opacity-0 pointer-events-none"
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Meeting Settings"
    >
      <div
        className={`cv-modal-card w-full max-w-md rounded-2xl border p-6 shadow-2xl space-y-5 ${
          visible ? "opacity-100 translate-y-0 scale-100" : "opacity-0 translate-y-2 scale-[0.97]"
        }`}
        style={{
          background: "var(--cv-surface)",
          borderColor: "var(--cv-border-strong)",
          color: "var(--cv-text)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: "var(--cv-border)" }}>
          <div>
            <h2 className="text-base font-semibold">Meeting Settings</h2>
            <p className="text-xs" style={{ color: "var(--cv-text-muted)" }}>
              Audio, video, accessibility & appearance
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            title="Close settings"
            className="cv-close-btn"
          >
            <X size={15} />
          </button>
        </div>

        {/* Appearance */}
        <div className="flex items-center justify-between rounded-xl border p-3.5" style={{ borderColor: "var(--cv-border)", background: "var(--cv-surface-muted)" }}>
          <div className="flex items-center gap-3">
            {theme === "dark" ? <Moon size={17} className="text-indigo-400" /> : <Sun size={17} className="text-amber-500" />}
            <div>
              <p className="text-sm font-medium">Appearance</p>
              <p className="text-xs" style={{ color: "var(--cv-text-muted)" }}>
                {theme === "dark" ? "Dark theme active" : "Light theme active"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors"
            style={{
              background: "var(--cv-bg-elevated)",
              borderColor: "var(--cv-border-strong)",
              color: "var(--cv-text)",
            }}
          >
            Switch to {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>

        {/* Accessibility quick toggles */}
        <div className="space-y-2.5">
          <label className="flex items-center justify-between rounded-xl border p-3 cursor-pointer" style={{ borderColor: "var(--cv-border)" }}>
            <div>
              <span className="flex items-center gap-2.5 text-sm font-medium">
                <Accessibility size={16} style={{ color: "var(--cv-accent)" }} />
                Inclusive Communication Mode
              </span>
              {modeLocked && (
                <p className="text-[11px] pl-6 mt-0.5" style={{ color: "var(--cv-text-muted)" }}>
                  Locked as {inclusiveMode ? "Inclusive Mode" : "Normal Mode"} for this session
                </p>
              )}
            </div>
            <input
              type="checkbox"
              checked={inclusiveMode}
              onChange={onToggleInclusive}
              className="w-4 h-4"
              style={{ accentColor: "var(--cv-accent)" }}
            />
          </label>

          <label className="flex items-center justify-between rounded-xl border p-3 cursor-pointer" style={{ borderColor: "var(--cv-border)" }}>
            <span className="flex items-center gap-2.5 text-sm font-medium">
              <Captions size={16} className="text-emerald-500" />
              Live Captions Overlay
            </span>
            <input
              type="checkbox"
              checked={showCaptions}
              onChange={onToggleCaptions}
              className="w-4 h-4 accent-emerald-500"
            />
          </label>
        </div>

        {/* Speech Language */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--cv-text-muted)" }}>
            <Languages size={14} /> Speech Recognition Language
          </label>
          <select
            value={speechLanguage}
            onChange={(e) => onSpeechLanguageChange(e.target.value)}
            className="w-full rounded-xl px-3 py-2 text-sm cv-input"
          >
            <option value="auto">Auto-detect (multilingual)</option>
            {CAPTION_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label === lang.native ? lang.label : `${lang.label} (${lang.native})`}
              </option>
            ))}
          </select>
        </div>

        {/* Media Devices */}
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--cv-text-muted)" }}>
              <Mic size={14} /> Microphone
            </label>
            <select
              value={selectedAudio}
              onChange={(e) => handleAudioChange(e.target.value)}
              disabled={audioInputs.length === 0}
              className="w-full rounded-xl px-3 py-2 text-sm cv-input disabled:opacity-60"
            >
              {audioInputs.length === 0 ? (
                <option value="">Default / No microphone detected</option>
              ) : (
                audioInputs.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Microphone ${i + 1}`}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--cv-text-muted)" }}>
              <Video size={14} /> Camera
            </label>
            <select
              value={selectedVideo}
              onChange={(e) => handleVideoChange(e.target.value)}
              disabled={videoInputs.length === 0}
              className="w-full rounded-xl px-3 py-2 text-sm cv-input disabled:opacity-60"
            >
              {videoInputs.length === 0 ? (
                <option value="">Default / No camera detected</option>
              ) : (
                videoInputs.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))
              )}
            </select>
          </div>

          {deviceStatus && (
            <p className="text-xs font-medium text-emerald-500" role="status">
              {deviceStatus}
            </p>
          )}
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-white cursor-pointer"
            style={{ background: "var(--cv-accent)" }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
