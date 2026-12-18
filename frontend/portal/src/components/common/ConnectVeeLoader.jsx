import React, { useId } from "react";
import { useTheme } from "../../context/ThemeContext";

/**
 * ConnectVee branded Infinity Logo + Loading Indicator.
 * Supports fullscreen transitions and inline card/panel loading states
 * across Light Studio and Dark Cinematic themes, plus honest error + retry states.
 */
export default function ConnectVeeLoader({
  message = "Preparing your workspace...",
  submessage = "",
  fullscreen = false,
  size = "md",
  error = "",
  onRetry,
  className = "",
}) {
  const { isDark } = useTheme();
  const uid = useId().replace(/:/g, "");

  const dim =
    size === "lg"
      ? "w-28 h-16"
      : size === "sm"
        ? "w-14 h-8"
        : "w-20 h-12";

  return (
    <div
      role="status"
      aria-live="polite"
      className={`${
        fullscreen
          ? "fixed inset-0 z-50 min-h-screen w-full"
          : "w-full py-6"
      } flex flex-col items-center justify-center text-center select-none transition-colors duration-300 ${className}`}
      style={
        fullscreen
          ? {
              background: isDark ? "#04070B" : "#E8EDF2",
              color: isDark ? "#FFFFFF" : "#0A0F14",
            }
          : undefined
      }
    >
      <div className="relative flex flex-col items-center gap-3.5 max-w-sm px-4">
        {/* Ambient Studio/Obsidian Glow */}
        <div
          aria-hidden="true"
          className="relative flex items-center justify-center"
        >
          <div
            className="absolute inset-0 rounded-full blur-xl pointer-events-none"
            style={{
              background: isDark
                ? "radial-gradient(circle, rgba(56,189,248,0.28) 0%, rgba(4,7,11,0) 72%)"
                : "radial-gradient(circle, rgba(108,229,255,0.42) 0%, rgba(232,237,242,0) 72%)",
            }}
          />

          <svg
            viewBox="0 0 180 96"
            fill="none"
            aria-hidden="true"
            className={`${dim} relative overflow-visible cv-infinity-loader-svg`}
            style={{
              filter: isDark
                ? "drop-shadow(0 8px 18px rgba(0, 0, 0, 0.55))"
                : "drop-shadow(0 8px 16px rgba(10, 15, 20, 0.14))",
            }}
          >
            <defs>
              <linearGradient
                id={`cvLoadL-${uid}`}
                x1="28"
                y1="14"
                x2="96"
                y2="82"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor={isDark ? "#38BDF8" : "#0A0F14"} stopOpacity="0.92" />
                <stop offset="100%" stopColor={isDark ? "#7DD3FC" : "#0284C7"} stopOpacity="0.95" />
              </linearGradient>
              <linearGradient
                id={`cvLoadR-${uid}`}
                x1="84"
                y1="14"
                x2="152"
                y2="82"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor={isDark ? "#FFFFFF" : "#38BDF8"} stopOpacity="0.95" />
                <stop offset="100%" stopColor={isDark ? "#38BDF8" : "#6CE5FF"} stopOpacity="0.9" />
              </linearGradient>
            </defs>

            {/* Glass base rings */}
            <circle
              cx="65"
              cy="48"
              r="30"
              stroke={`url(#cvLoadL-${uid})`}
              strokeWidth="9"
              strokeOpacity={error ? "0.35" : "0.28"}
            />
            <circle
              cx="115"
              cy="48"
              r="30"
              stroke={`url(#cvLoadR-${uid})`}
              strokeWidth="9"
              strokeOpacity={error ? "0.35" : "0.32"}
            />

            {/* Animated travelling cyan energy segments */}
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
                  className="cv-ring-travel-left"
                />
                <circle
                  cx="115"
                  cy="48"
                  r="30"
                  stroke={isDark ? "#7DD3FC" : "#6CE5FF"}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray="58 132"
                  className="cv-ring-travel-right"
                />
              </>
            )}

            {/* Central Nexus Core */}
            <circle
              cx="90"
              cy="48"
              r="5.5"
              fill={error ? "#F59E0B" : isDark ? "#38BDF8" : "#0284C7"}
            />
            <circle cx="90" cy="48" r="2.2" fill="#FFFFFF" />
          </svg>
        </div>

        <div className="space-y-1">
          <p
            className="text-xs sm:text-[13px] font-medium tracking-[-0.01em]"
            style={{ color: isDark ? "#FFFFFF" : "#0A0F14" }}
          >
            {error ? error : message}
          </p>
          {submessage && !error && (
            <p
              className="text-[11px]"
              style={{ color: isDark ? "#94A3B8" : "#5A6572" }}
            >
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
              background: isDark ? "#38BDF8" : "#0A0F14",
              color: isDark ? "#04070B" : "#FFFFFF",
            }}
          >
            Retry
          </button>
        )}
      </div>

      <style>{`
        .cv-ring-travel-left {
          animation: cvTravelLeft 1.9s linear infinite;
        }
        .cv-ring-travel-right {
          animation: cvTravelRight 1.9s linear infinite;
        }
        @keyframes cvTravelLeft {
          0% { stroke-dashoffset: 0; }
          100% { stroke-dashoffset: -190; }
        }
        @keyframes cvTravelRight {
          0% { stroke-dashoffset: 0; }
          100% { stroke-dashoffset: 190; }
        }
        @media (prefers-reduced-motion: reduce) {
          .cv-ring-travel-left,
          .cv-ring-travel-right {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  );
}
