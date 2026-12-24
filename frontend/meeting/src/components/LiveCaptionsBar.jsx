import { useEffect, useRef } from "react";
import { Captions, X, Trash2, Languages } from "lucide-react";
import {
  CAPTION_LANGUAGES,
  TRANSLATION_TARGET_LANGUAGES,
  getLanguageMeta,
} from "../features/captions/captionEngine";

const SPEAKER_COLORS = [
  "#38BDF8",
  "#10B981",
  "#A78BFA",
  "#F59E0B",
  "#F472B6",
  "#2DD4BF",
];

function speakerColor(name = "") {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return SPEAKER_COLORS[hash % SPEAKER_COLORS.length];
}

export default function LiveCaptionsBar({
  captions,
  onClear,
  onClose,
  maxWidth,
  speechLanguage = "auto",
  activeRecognitionLanguage = "en-US",
  onSpeechLanguageChange,
  translationTarget = "",
  onTranslationTargetChange,
  translationStatus = "",
  speechStatus = "",
}) {
  const recent = captions.slice(-16);
  const scrollRef = useRef(null);
  const isContained = maxWidth !== undefined;
  const activeMeta = getLanguageMeta(activeRecognitionLanguage);
  const lastCaptionText = recent.length > 0 ? recent[recent.length - 1].text : "";

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [captions.length, lastCaptionText]);

  return (
    <section
      aria-label="Live Captions"
      className={`${isContained ? "w-full" : "mx-3 sm:mx-4 mb-1.5"} rounded-xl border px-3 py-1.5 shadow-sm transition-colors shrink-0`}
      style={{
        background: "var(--cv-surface)",
        borderColor: "var(--cv-border-strong)",
        color: "var(--cv-text)",
        ...(maxWidth ? { maxWidth: `${maxWidth}px` } : {}),
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <Captions size={13} style={{ color: "var(--cv-accent)" }} className="shrink-0" />
          <span
            className="cv-mono text-[10px] font-semibold uppercase tracking-wider shrink-0"
            style={{ color: "var(--cv-text-muted)" }}
          >
            Live Captions
          </span>
          <span
            className="inline-block w-1.5 h-1.5 rounded-full animate-pulse shrink-0"
            style={{ background: "var(--cv-emerald)" }}
          />
          <span
            className="cv-mono text-[9.5px] font-medium px-1.5 py-0.5 rounded border shrink-0"
            style={{
              background: "var(--cv-surface-muted)",
              borderColor: "var(--cv-border)",
              color: "var(--cv-text-muted)",
            }}
            title={`Active recognition locale: ${activeMeta.label}`}
          >
            {speechLanguage === "auto" ? `AUTO · ${activeMeta.short}` : activeMeta.short}
          </span>
          {speechStatus && (
            <span
              className="hidden md:inline text-[10px] truncate max-w-[180px]"
              style={{ color: "var(--cv-text-subtle)" }}
              title={speechStatus}
            >
              {speechStatus}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {onSpeechLanguageChange && (
            <select
              aria-label="Caption spoken language"
              value={speechLanguage}
              onChange={(e) => onSpeechLanguageChange(e.target.value)}
              className="h-6 rounded-md border px-1.5 text-[10.5px] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--cv-accent)]"
              style={{
                background: "var(--cv-surface-muted)",
                borderColor: "var(--cv-border)",
                color: "var(--cv-text)",
              }}
              title="Spoken speech recognition language"
            >
              <option value="auto">Auto-detect</option>
              {CAPTION_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label === lang.native ? lang.label : `${lang.label} (${lang.native})`}
                </option>
              ))}
            </select>
          )}

          {onTranslationTargetChange && (
            <label className="hidden sm:inline-flex items-center gap-1" title="Optional text caption translation (original preserved)">
              <Languages size={11} style={{ color: "var(--cv-text-muted)" }} />
              <select
                aria-label="Translate captions to"
                value={translationTarget}
                onChange={(e) => onTranslationTargetChange(e.target.value)}
                className="h-6 rounded-md border px-1.5 text-[10.5px] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--cv-accent)]"
                style={{
                  background: "var(--cv-surface-muted)",
                  borderColor: "var(--cv-border)",
                  color: "var(--cv-text)",
                }}
              >
                <option value="">Original only</option>
                {TRANSLATION_TARGET_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {captions.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              title="Clear captions"
              aria-label="Clear captions"
              className="p-1 rounded-md hover:opacity-80 cursor-pointer"
              style={{ color: "var(--cv-text-muted)" }}
            >
              <Trash2 size={12} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close live captions"
            title="Close live captions"
            className="cv-close-btn !w-6 !h-6 !rounded-md"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {translationStatus && (
        <p
          role="status"
          className="text-[10px] mb-1 truncate"
          style={{ color: "var(--cv-amber)" }}
        >
          {translationStatus}
        </p>
      )}

      {recent.length === 0 ? (
        <p className="text-[11.5px] italic py-0.5 truncate" style={{ color: "var(--cv-text-subtle)" }}>
          Listening for speech or signed captions in this meeting...
        </p>
      ) : (
        <div ref={scrollRef} className="space-y-1 max-h-[82px] overflow-y-auto pr-1">
          {recent.map((item) => {
            const color = item.direction === "sign" ? "var(--cv-emerald)" : speakerColor(item.speaker);
            const itemMeta = item.language ? getLanguageMeta(item.language) : null;
            const isInterim = item.isFinal === false;
            return (
              <div
                key={item.id}
                data-caption-final={isInterim ? "false" : "true"}
                className="text-[12.5px] leading-snug"
              >
                <div className="flex items-baseline gap-2">
                  <span className="cv-mono text-[10px] shrink-0 tabular-nums" style={{ color: "var(--cv-text-subtle)" }}>
                    {item.time}
                  </span>
                  <span
                    className="font-semibold text-[11px] shrink-0"
                    style={{ color }}
                  >
                    {item.speaker}
                    {item.direction === "sign" ? " (Signed)" : ""}:
                  </span>
                  {itemMeta && item.direction !== "sign" && itemMeta.base !== "en" && (
                    <span
                      className="cv-mono text-[9px] px-1 rounded border shrink-0"
                      style={{
                        borderColor: "var(--cv-border)",
                        color: "var(--cv-text-subtle)",
                      }}
                      title={`Language: ${itemMeta.label} (${item.languageSource || "selected"})`}
                    >
                      {itemMeta.short}
                    </span>
                  )}
                  <span
                    className={`min-w-0 break-words ${isInterim ? "italic opacity-75" : ""}`}
                    style={isInterim ? { color: "var(--cv-text-muted)" } : undefined}
                  >
                    {item.text}
                  </span>
                </div>
                {item.translatedText && item.translatedLang && (
                  <div
                    className="ml-12 text-[11.5px] leading-snug break-words"
                    style={{ color: "var(--cv-accent)" }}
                  >
                    <span className="cv-mono text-[9px] uppercase mr-1.5 opacity-80">
                      {item.translatedLang}:
                    </span>
                    {item.translatedText}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
