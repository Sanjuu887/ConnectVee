import { UploadCloud, Lock, ShieldCheck, FileText, Video, Sparkles, Download, AlertCircle } from "lucide-react";
import ConnectVeeLoader from "./ConnectVeeLoader";
import { useTheme } from "../features/theme.jsx";

export default function SaveMeetingModal({
  isSaving,
  hasRecording = true,
  transcriptCount = 0,
  recordingBytes = 0,
  meetingName = "",
  saveError = "",
  lockerLocked = false,
  lockerHasPassword = false,
  unlockPassword = "",
  forgotPasswordUrl = "",
  onUnlockPasswordChange,
  onUnlockAndSave,
  onDownloadLocal,
  onSave,
  onDiscard,
  onCancel,
}) {
  const { theme } = useTheme();
  const mb = recordingBytes > 0 ? `${(recordingBytes / (1024 * 1024)).toFixed(1)} MB` : "";

  return (
    <div
      data-theme={theme}
      className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Save meeting to Smart Locker"
    >
      <div
        className="border rounded-[26px] p-6 sm:p-7 max-w-md w-full shadow-2xl space-y-5"
        style={{
          background: "var(--cv-surface)",
          borderColor: "var(--cv-border-strong)",
          color: "var(--cv-text)",
          boxShadow: "var(--cv-shadow)",
        }}
      >
        {isSaving ? (
          <ConnectVeeLoader
            size="md"
            message="Saving to your Smart Meeting Locker..."
            submessage="Uploading recording and queuing AI summary"
            className="py-4"
          />
        ) : (
          <>
            <div className="text-center space-y-2">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center border mx-auto"
                style={{
                  background: "var(--cv-accent-soft)",
                  borderColor: "var(--cv-border-strong)",
                  color: "var(--cv-accent)",
                }}
              >
                <UploadCloud size={22} />
              </div>
              <h2 className="cv-display text-xl font-semibold tracking-tight">
                Your meeting has ended.
              </h2>
              <p className="text-xs leading-relaxed" style={{ color: "var(--cv-text-muted)" }}>
                Would you like to save{" "}
                {meetingName ? (
                  <strong style={{ color: "var(--cv-text)" }}>{meetingName}</strong>
                ) : (
                  "this meeting"
                )}{" "}
                to your Smart Meeting Locker?
              </p>
            </div>

            {/* Truthful Asset Availability Summary */}
            <div
              className="rounded-2xl border p-3.5 space-y-2 text-xs"
              style={{
                background: "var(--cv-surface-muted)",
                borderColor: "var(--cv-border)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2" style={{ color: "var(--cv-text-muted)" }}>
                  <Video size={13} style={{ color: "var(--cv-accent)" }} />
                  Recording
                </span>
                <span
                  className="cv-mono text-[11px] font-semibold"
                  style={{ color: hasRecording ? "var(--cv-emerald)" : "var(--cv-text-subtle)" }}
                >
                  {hasRecording ? `Ready${mb ? ` (${mb})` : ""}` : "Unavailable"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2" style={{ color: "var(--cv-text-muted)" }}>
                  <FileText size={13} style={{ color: "var(--cv-accent)" }} />
                  Transcript
                </span>
                <span
                  className="cv-mono text-[11px] font-semibold"
                  style={{ color: transcriptCount > 0 ? "var(--cv-emerald)" : "var(--cv-text-subtle)" }}
                >
                  {transcriptCount > 0 ? `${transcriptCount} lines captured` : "Generated from audio"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2" style={{ color: "var(--cv-text-muted)" }}>
                  <Sparkles size={13} style={{ color: "var(--cv-accent)" }} />
                  AI Summary
                </span>
                <span className="cv-mono text-[11px]" style={{ color: "var(--cv-text-muted)" }}>
                  Processes after save
                </span>
              </div>
            </div>

            {saveError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs"
                style={{
                  background: "rgba(239, 68, 68, 0.1)",
                  borderColor: "rgba(239, 68, 68, 0.3)",
                  color: "var(--cv-danger)",
                }}
              >
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{saveError}</span>
              </div>
            )}

            {lockerLocked && onUnlockAndSave && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onUnlockAndSave();
                }}
                className="space-y-2.5 rounded-2xl border p-3.5"
                style={{
                  background: "var(--cv-surface-muted)",
                  borderColor: "var(--cv-border-strong)",
                }}
              >
                <p className="text-[11px] leading-relaxed" style={{ color: "var(--cv-text-muted)" }}>
                  Your Smart Meeting Locker is locked. Unlock it to save this recording.
                </p>
                {lockerHasPassword && (
                  <input
                    type="password"
                    value={unlockPassword}
                    onChange={(e) => onUnlockPasswordChange?.(e.target.value)}
                    placeholder="Enter Smart Locker password"
                    aria-label="Smart Locker password"
                    className="cv-input w-full rounded-xl px-3 py-2 text-xs"
                    autoFocus
                  />
                )}
                <div className="flex items-center justify-between gap-2">
                  {lockerHasPassword && forgotPasswordUrl ? (
                    <a
                      href={forgotPasswordUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] hover:underline"
                      style={{ color: "var(--cv-accent)" }}
                    >
                      Forgot Locker password?
                    </a>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    disabled={isSaving || (lockerHasPassword && !unlockPassword)}
                    className="px-4 py-1.5 rounded-full text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    style={{
                      background: "var(--cv-accent)",
                      color: "var(--cv-accent-contrast)",
                    }}
                  >
                    Unlock &amp; Save
                  </button>
                </div>
              </form>
            )}

            {/* Privacy Notice */}
            <div className="flex items-start gap-2 text-[11px] px-1" style={{ color: "var(--cv-text-muted)" }}>
              <ShieldCheck size={14} className="shrink-0 mt-0.5" style={{ color: "var(--cv-emerald)" }} />
              <span>
                Saved copies are private by default. Controlled sharing is managed inside Smart Meeting Locker.
              </span>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={onSave}
                disabled={isSaving}
                className="w-full flex items-center justify-center gap-2 disabled:opacity-40 font-semibold py-3 rounded-full text-sm transition-all cursor-pointer"
                style={{
                  background: "var(--cv-accent)",
                  color: "var(--cv-accent-contrast)",
                }}
              >
                <Lock size={15} />
                <span>{saveError ? "Retry Save to Locker" : "Save to Locker"}</span>
              </button>

              {saveError && hasRecording && onDownloadLocal && (
                <button
                  type="button"
                  onClick={onDownloadLocal}
                  disabled={isSaving}
                  className="w-full flex items-center justify-center gap-2 font-medium py-2.5 rounded-full text-xs border transition-all cursor-pointer"
                  style={{
                    borderColor: "var(--cv-border-strong)",
                    color: "var(--cv-text)",
                    background: "var(--cv-surface-muted)",
                  }}
                >
                  <Download size={13} />
                  <span>Download Recording Locally</span>
                </button>
              )}

              <button
                type="button"
                onClick={onDiscard}
                disabled={isSaving}
                className="w-full font-medium py-2.5 rounded-full text-xs transition-all cursor-pointer"
                style={{ background: "rgba(239, 68, 68, 0.12)", color: "var(--cv-danger)" }}
              >
                Discard
              </button>

              <button
                type="button"
                onClick={onCancel}
                disabled={isSaving}
                className="w-full bg-transparent font-medium py-2 rounded-full text-xs transition-all cursor-pointer hover:opacity-80"
                style={{ color: "var(--cv-text-muted)" }}
              >
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
