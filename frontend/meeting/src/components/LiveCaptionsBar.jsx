import { useEffect, useRef } from "react";
import { Captions, X, Trash2 } from "lucide-react";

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

export default function LiveCaptionsBar({ captions, onClear, onClose, maxWidth }) {
  const recent = captions.slice(-12);
  const scrollRef = useRef(null);
  const isContained = maxWidth !== undefined;

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [captions.length]);

  return (
    <section
      aria-label="Live Captions"
      className={`${isContained ? "w-full" : "mx-3 sm:mx-4 mb-1.5"} rounded-xl border px-3 py-1.5 shadow-sm backdrop-blur-md transition-all shrink-0`}
      style={{
        background: "var(--cv-surface)",
        borderColor: "var(--cv-border-strong)",
        color: "var(--cv-text)",
        ...(maxWidth ? { maxWidth: `${maxWidth}px` } : {}),
      }}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5">
          <Captions size={13} style={{ color: "var(--cv-accent)" }} />
          <span
            className="cv-mono text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--cv-text-muted)" }}
          >
            Live Captions
          </span>
          <span
            className="inline-block w-1.5 h-1.5 rounded-full animate-pulse"
            style={{ background: "var(--cv-emerald)" }}
          />
        </div>
        <div className="flex items-center gap-1">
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

      {recent.length === 0 ? (
        <p className="text-[11.5px] italic py-0.5 truncate" style={{ color: "var(--cv-text-subtle)" }}>
          Listening for speech or signed captions in this meeting...
        </p>
      ) : (
        <div ref={scrollRef} className="space-y-1 max-h-[66px] overflow-y-auto pr-1">
          {recent.map((item) => {
            const color = item.direction === "sign" ? "var(--cv-emerald)" : speakerColor(item.speaker);
            return (
              <div key={item.id} className="flex items-baseline gap-2 text-[12.5px] leading-snug">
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
                <span className="min-w-0 break-words">{item.text}</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
