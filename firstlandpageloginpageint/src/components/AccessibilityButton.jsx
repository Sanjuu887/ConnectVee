import { useState } from "react";

/**
 * Blue accessibility button pinned to the bottom-right corner.
 * Toggles sign language mode across the site.
 */
const AccessibilityButton = ({ active, onToggle }) => {
  const [hovered, setHovered] = useState(false);

  return (
    <>
      <button
        onClick={onToggle}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="fixed bottom-6 right-6 z-[999] flex items-center justify-center transition-all duration-300"
        style={{
          width: active ? "56px" : "52px",
          height: active ? "56px" : "52px",
          borderRadius: "50%",
          background: active
            ? "linear-gradient(135deg, #00B4D8, #0077B6)"
            : "linear-gradient(135deg, #2196F3, #1565C0)",
          boxShadow: active
            ? "0 0 30px rgba(0,180,216,0.5), 0 4px 20px rgba(0,0,0,0.3)"
            : hovered
              ? "0 0 25px rgba(33,150,243,0.4), 0 4px 20px rgba(0,0,0,0.3)"
              : "0 4px 20px rgba(0,0,0,0.3), 0 0 15px rgba(33,150,243,0.2)",
          border: active
            ? "2px solid rgba(0,229,255,0.5)"
            : "2px solid rgba(255,255,255,0.15)",
          transform: hovered ? "scale(1.1)" : "scale(1)",
          cursor: "pointer",
        }}
        title={
          active ? "Turn off sign language mode" : "Turn on sign language mode"
        }
      >
        {/* Accessibility / hand icon */}
        <svg
          width="26"
          height="26"
          viewBox="0 0 24 24"
          fill="none"
          stroke="white"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            filter: active
              ? "drop-shadow(0 0 6px rgba(255,255,255,0.5))"
              : "none",
          }}
        >
          {/* Stylised hand / accessibility icon */}
          <circle cx="12" cy="4" r="2" fill="white" stroke="none" />
          <path d="M7 8h10" />
          <path d="M12 8v5" />
          <path d="M12 13l-3 5" />
          <path d="M12 13l3 5" />
          <path d="M9 8l-3 2" />
          <path d="M15 8l3 2" />
        </svg>

        {/* Pulse ring when active */}
        {active && (
          <span
            className="absolute inset-0 rounded-full"
            style={{
              border: "2px solid rgba(0,229,255,0.4)",
              animation: "accessPulse 2s ease-in-out infinite",
            }}
          />
        )}
      </button>

      {/* Tooltip label */}
      {hovered && (
        <div
          className="fixed bottom-[72px] right-6 z-[999] px-3 py-1.5 rounded-lg text-xs text-white/80 whitespace-nowrap pointer-events-none"
          style={{
            background: "rgba(0,0,0,0.7)",
            backdropFilter: "blur(8px)",
            border: "1px solid rgba(255,255,255,0.1)",
            animation: "fadeInUp 0.2s ease-out",
            fontFamily: '"Inter", sans-serif',
          }}
        >
          {active ? "Exit sign language mode" : "Sign language mode"}
        </div>
      )}

      <style>{`
        @keyframes accessPulse {
          0%, 100% { transform: scale(1); opacity: 0.6; }
          50% { transform: scale(1.25); opacity: 0; }
        }
        @keyframes fadeInUp {
          0% { transform: translateY(8px); opacity: 0; }
          100% { transform: translateY(0); opacity: 1; }
        }
      `}</style>
    </>
  );
};

export default AccessibilityButton;
