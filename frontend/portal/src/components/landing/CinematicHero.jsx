import { useTheme } from "../../context/ThemeContext";
import HeroCenterpiece from "./HeroCenterpiece";

const SUPPORT_LABELS = [
  "INCLUSIVE COMMUNICATION",
  "AI-POWERED ASSISTANCE",
  "CONNECTED COLLABORATION",
];

export default function CinematicHero({ introStage = "done" }) {
  const { isDark } = useTheme();
  const isHolding = introStage === "holding";
  const isExiting = introStage === "exiting";

  return (
    <section id="hero" className="cv-hero-stage">
      {/* Giant Low-Opacity Watermark Behind Centerpiece (hidden during intro & early transition to avoid duplicate branding) */}
      <div
        className={`cv-hero-watermark transition-all duration-[1000ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isHolding
            ? "opacity-0 scale-[0.97]"
            : isExiting
              ? "opacity-100 scale-100 delay-[480ms]"
              : "opacity-100 scale-100"
        }`}
        aria-hidden="true"
      >
        CONNECTVEE
      </div>

      {/* Soft Studio Cyan Light */}
      <div className="cv-hero-ice-glow" aria-hidden="true" />

      {/* Subtle Floating Studio Particles / Geometric Squares Near Edges */}
      <span
        aria-hidden="true"
        className="cv-studio-square hidden md:block"
        style={{
          top: "24%",
          left: "9%",
          animationDelay: "0s",
          background: isDark ? "rgba(56, 189, 248, 0.25)" : undefined,
          borderColor: isDark ? "rgba(125, 211, 252, 0.35)" : undefined,
        }}
      />
      <span
        aria-hidden="true"
        className="cv-studio-square hidden md:block"
        style={{
          top: "36%",
          right: "11%",
          animationDelay: "2.2s",
          width: 10,
          height: 10,
          background: isDark ? "rgba(56, 189, 248, 0.25)" : undefined,
          borderColor: isDark ? "rgba(125, 211, 252, 0.35)" : undefined,
        }}
      />
      <span
        aria-hidden="true"
        className="cv-studio-square hidden md:block"
        style={{
          bottom: "30%",
          left: "14%",
          animationDelay: "4.1s",
          width: 6,
          height: 6,
          background: isDark ? "rgba(56, 189, 248, 0.25)" : undefined,
          borderColor: isDark ? "rgba(125, 211, 252, 0.35)" : undefined,
        }}
      />
      <span
        aria-hidden="true"
        className="cv-studio-square hidden md:block"
        style={{
          bottom: "34%",
          right: "16%",
          animationDelay: "1.4s",
          background: isDark ? "rgba(56, 189, 248, 0.25)" : undefined,
          borderColor: isDark ? "rgba(125, 211, 252, 0.35)" : undefined,
        }}
      />

      {/* Centered 3D ConnectVee Infinity Centerpiece (cross-fades smoothly as intro logo lands) */}
      <div
        className={`relative z-10 flex flex-col items-center justify-center pt-2 transition-opacity duration-[620ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isHolding
            ? "opacity-0"
            : isExiting
              ? "opacity-100 delay-[380ms]"
              : "opacity-100"
        }`}
      >
        <HeroCenterpiece />
      </div>

      {/* Centered Editorial Headline & Description */}
      <div
        className={`relative z-10 w-full max-w-[920px] mx-auto text-center space-y-4 px-2 transition-all duration-[850ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isHolding
            ? "opacity-0 translate-y-4"
            : isExiting
              ? "opacity-100 translate-y-0 delay-[320ms]"
              : "opacity-100 translate-y-0"
        }`}
      >
        <h1
          className={`cv-display text-[clamp(34px,4.8vw,66px)] font-medium leading-[1.03] tracking-[-0.035em] transition-colors duration-300 ${
            isDark ? "text-white" : "text-[#0a0f14]"
          }`}
        >
          Meet Without Communication Barriers.
        </h1>

        <p
          className={`max-w-[660px] mx-auto text-[14.5px] sm:text-[16px] leading-[1.58] transition-colors duration-300 ${
            isDark ? "text-[#94a3b8]" : "text-[#5a6572]"
          }`}
        >
          An inclusive meeting platform where everyone can communicate naturally through intelligent
          speech and sign interaction, AI-powered assistance, real-time collaboration and meeting
          memory.
        </p>

        {/* Supporting Labels */}
        <div
          className={`pt-3 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t max-w-[760px] mx-auto transition-colors duration-300 ${
            isDark ? "border-white/12" : "border-[#0a0f14]/10"
          }`}
        >
          {SUPPORT_LABELS.map((label, idx) => (
            <span
              key={label}
              className={`inline-flex items-center gap-2.5 cv-mono text-[10px] sm:text-[11px] tracking-[0.11em] uppercase ${
                isDark ? "text-[#94a3b8]" : "text-[#5a6572]"
              }`}
            >
              {idx > 0 && (
                <span
                  className={`hidden sm:inline-block w-1 h-1 rounded-full mr-2 ${
                    isDark ? "bg-[#38bdf8]/80" : "bg-[#0284c7]/60"
                  }`}
                />
              )}
              {label}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
