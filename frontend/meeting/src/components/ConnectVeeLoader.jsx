import { useId } from "react";
import { useTheme } from "../features/theme.jsx";

/**
 * Shared ConnectVee Infinity emblem (consistent across Portal, Lobby, Pre-Join, TopBar, Locker).
 */
export function ConnectVeeEmblem({ size = 30, darkSurface = false, showWordmark = true }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center rounded-full border transition-colors duration-300 shrink-0 ${
          darkSurface
            ? "bg-[#0f1722] border-[#7dd3fc]/40 text-[#7dd3fc]"
            : "bg-[#0a0f14] border-white/25 text-[#6ce5ff]"
        }`}
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="w-[56%] h-[56%]">
          <circle cx="9.2" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.9" />
          <circle cx="14.8" cy="12" r="4.5" stroke="#ffffff" strokeOpacity="0.88" strokeWidth="1.9" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" />
        </svg>
      </span>
      {showWordmark && (
        <span
          className="cv-display text-[17px] font-semibold tracking-[-0.03em] transition-colors duration-300"
          style={{ color: darkSurface ? "#FFFFFF" : "#0A0F14" }}
        >
          ConnectVee
        </span>
      )}
    </span>
  );
}

/**
 * Reusable branded ConnectVee Infinity Loading Component for the Meeting & Locker app.
 */
export default function ConnectVeeLoader({
  message = "Connecting to meeting...",
  submessage = "",
  fullscreen = false,
  size = "md",
  error = "",
  onRetry,
  className = "",
}) {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const uid = useId().replace(/:/g, "");

  const dim =
    size === "lg"
      ? "w-28 h-16"
      : size === "sm"
        ? "w-14 h-8"
        : "w-20 h-12";

  return (
    <div
      data-theme={theme}
      role="status"
      aria-live="polite"
      className={`${
        fullscreen ? "fixed inset-0 z-50 min-h-screen w-full" : "w-full py-6"
      } flex flex-col items-center justify-center text-center select-none transition-colors duration-200 ${className}`}
      style={
        fullscreen
          ? {
              background: "var(--cv-bg)",
              color: "var(--cv-text)",
            }
          : undefined
      }
    >
      <div className="relative flex flex-col items-center gap-3.5 max-w-sm px-4">
        <div aria-hidden="true" className="relative flex items-center justify-center">
          <div
            className="absolute inset-0 rounded-full blur-xl pointer-events-none"
            style={{
              background: isDark
                ? "radial-gradient(circle, rgba(56,189,248,0.3) 0%, rgba(4,7,11,0) 72%)"
                : "radial-gradient(circle, rgba(108,229,255,0.45) 0%, rgba(232,237,242,0) 72%)",
            }}
          />

          <svg
            viewBox="0 0 180 96"
            fill="none"
            aria-hidden="true"
            className={`${dim} relative overflow-visible`}
            style={{
              filter: isDark
                ? "drop-shadow(0 8px 18px rgba(0, 0, 0, 0.55))"
                : "drop-shadow(0 8px 16px rgba(10, 15, 20, 0.14))",
            }}
          >
            <defs>
              <linearGradient id={`mLoadL-${uid}`} x1="28" y1="14" x2="96" y2="82" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={isDark ? "#38BDF8" : "#0A0F14"} stopOpacity="0.92" />
                <stop offset="100%" stopColor={isDark ? "#7DD3FC" : "#0284C7"} stopOpacity="0.95" />
              </linearGradient>
              <linearGradient id={`mLoadR-${uid}`} x1="84" y1="14" x2="152" y2="82" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={isDark ? "#FFFFFF" : "#38BDF8"} stopOpacity="0.95" />
                <stop offset="100%" stopColor={isDark ? "#38BDF8" : "#6CE5FF"} stopOpacity="0.9" />
              </linearGradient>
            </defs>

            <circle cx="65" cy="48" r="30" stroke={`url(#mLoadL-${uid})`} strokeWidth="9" strokeOpacity={error ? "0.35" : "0.28"} />
            <circle cx="115" cy="48" r="30" stroke={`url(#mLoadR-${uid})`} strokeWidth="9" strokeOpacity={error ? "0.35" : "0.32"} />

            {!error && (
              <>
                <circle
                  cx="65"
                  cy="48"
                  r="30"
                  stroke={isDark ? "#38BDF8" : "#0284C7"}
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray="62 128"
                  className="cv-m-ring-travel-left"
                />
                <circle
                  cx="115"
                  cy="48"
                  r="30"
                  stroke={isDark ? "#7DD3FC" : "#6CE5FF"}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray="58 132"
                  className="cv-m-ring-travel-right"
                />
              </>
            )}

            <circle cx="90" cy="48" r="5.5" fill={error ? "#F59E0B" : isDark ? "#38BDF8" : "#0284C7"} />
            <circle cx="90" cy="48" r="2.2" fill="#FFFFFF" />
          </svg>
        </div>

        <div className="space-y-1">
          <p className="text-xs sm:text-[13px] font-medium tracking-[-0.01em]" style={{ color: "var(--cv-text)" }}>
            {error ? error : message}
          </p>
          {submessage && !error && (
            <p className="text-[11px]" style={{ color: "var(--cv-text-muted)" }}>
              {submessage}
            </p>
          )}
        </div>

        {error && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-1 px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
            style={{
              background: "var(--cv-accent)",
              color: "#04070B",
            }}
          >
            Retry
          </button>
        )}
      </div>

      <style>{`
        .cv-m-ring-travel-left {
          animation: cvMRingL 1.9s linear infinite;
        }
        .cv-m-ring-travel-right {
          animation: cvMRingR 1.9s linear infinite;
        }
        @keyframes cvMRingL {
          0% { stroke-dashoffset: 0; }
          100% { stroke-dashoffset: -190; }
        }
        @keyframes cvMRingR {
          0% { stroke-dashoffset: 0; }
          100% { stroke-dashoffset: 190; }
        }
        @media (prefers-reduced-motion: reduce) {
          .cv-m-ring-travel-left,
          .cv-m-ring-travel-right {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  );
}
