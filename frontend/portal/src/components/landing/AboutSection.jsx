import { useEffect, useRef } from "react";
import { useTheme } from "../../context/ThemeContext";

const STATEMENT_WORDS =
  "ConnectVee brings communication, accessibility, collaboration and intelligent meeting assistance into one connected experience.".split(
    " "
  );

const PRINCIPLES = [
  {
    index: "01",
    title: "Communication Without Exclusion",
    body: "Communication should not be limited by language or hearing ability.",
  },
  {
    index: "02",
    title: "Persistent Meeting Context",
    body: "Important meeting information should not be lost.",
  },
  {
    index: "03",
    title: "Frictionless Co-Creation",
    body: "Participants should be able to collaborate naturally.",
  },
  {
    index: "04",
    title: "Individual Session Control",
    body: "Every participant should have control over their meeting experience.",
  },
];

const TICKER_ITEMS = [
  "SPEECH TO SIGN AVATAR",
  "SIGN TO SPEECH AI",
  "LIVE ATTRIBUTED CAPTIONS",
  "QUIET AI ASSISTANT",
  "SHARED DOCS & SLIDES",
  "INDIVIDUAL LIVE REWIND",
  "SMART MEETING LOCKER",
];

export default function AboutSection() {
  const statementRef = useRef(null);
  const { isDark } = useTheme();

  useEffect(() => {
    const el = statementRef.current;
    if (!el) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    const fills = Array.from(el.querySelectorAll(".cv-word-fill"));
    if (reducedMotion) {
      fills.forEach((f) => {
        f.style.clipPath = "inset(0 0% 0 0)";
        f.style.opacity = "1";
      });
      return;
    }

    let rafId = 0;
    let targetProgress = 0;
    let currentProgress = 0;
    const total = fills.length;
    const span = Math.min(0.2, 2.0 / Math.max(1, total));
    const travel = Math.max(0.01, 1 - span);

    const applyProgress = (progress) => {
      const p = Math.max(0, Math.min(1, progress));
      for (let i = 0; i < total; i++) {
        // Gradual overlapping sweep so each line fills smoothly as the user scrolls
        const ratio = total > 1 ? i / (total - 1) : 0;
        const wStart = ratio * travel;
        const wEnd = wStart + span;
        const linear = Math.max(0, Math.min(1, (p - wStart) / (wEnd - wStart)));
        const eased = linear * linear * linear * (linear * (linear * 6 - 15) + 10);
        const rightPct = ((1 - eased) * 100).toFixed(2);
        fills[i].style.clipPath = `inset(0 ${rightPct}% 0 0)`;
        fills[i].style.opacity = eased <= 0.001 ? "0" : (0.28 + 0.72 * eased).toFixed(3);
      }
    };

    const readTarget = () => {
      const vh = window.innerHeight || document.documentElement.clientHeight;
      const rect = el.getBoundingClientRect();
      const startPoint = vh * 0.92;
      // Extended scroll distance for gradual line-by-line reveal, completing before next section
      const endPoint = Math.max(vh * 0.14, Math.min(vh * 0.26, vh * 0.46 - rect.height));
      const range = Math.max(1, startPoint - endPoint);
      const raw = (startPoint - rect.top) / range;
      targetProgress = Math.max(0, Math.min(1, raw));
    };

    const tick = () => {
      const delta = targetProgress - currentProgress;
      if (Math.abs(delta) < 0.0006) {
        currentProgress = targetProgress;
        applyProgress(currentProgress);
        rafId = 0;
        return;
      }
      currentProgress += delta * 0.085;
      applyProgress(currentProgress);
      rafId = requestAnimationFrame(tick);
    };

    const onScroll = () => {
      readTarget();
      if (!rafId) rafId = requestAnimationFrame(tick);
    };

    readTarget();
    currentProgress = targetProgress;
    applyProgress(currentProgress);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <section
      id="about"
      className={`relative pt-24 pb-20 sm:pt-32 sm:pb-24 px-4 sm:px-6 lg:px-8 border-t transition-colors duration-300 ${
        isDark
          ? "bg-[#080d14] text-white border-white/10"
          : "bg-[#eef2f6] text-[#0a0f14] border-[#0a0f14]/6"
      }`}
    >
      <div className="max-w-[1220px] mx-auto">
        {/* Editorial Header */}
        <div className="text-center max-w-[820px] mx-auto mb-12 sm:mb-16">
          <div
            className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border cv-mono text-[11px] font-medium tracking-[0.08em] uppercase mb-6 shadow-xs transition-colors ${
              isDark
                ? "bg-white/[0.05] border-white/12 text-[#7dd3fc]"
                : "bg-white/75 border-[#0a0f14]/10 text-[#0a0f14]/80"
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8]" />
            <span>ABOUT CONNECTVEE</span>
          </div>

          <h2
            className={`cv-display text-[clamp(34px,4.6vw,58px)] font-medium leading-[1.08] tracking-[-0.035em] ${
              isDark ? "text-white" : "text-[#0a0f14]"
            }`}
          >
            A Different Way to Experience Meetings.
          </h2>
        </div>

        {/* Word-by-Word Scroll Reveal Editorial Statement */}
        <div className="max-w-[1040px] mx-auto text-center mb-16 sm:mb-20 px-2">
          <p
            ref={statementRef}
            className="cv-display text-[clamp(24px,3.3vw,42px)] font-medium leading-[1.24] tracking-[-0.03em]"
          >
            {STATEMENT_WORDS.map((word, idx) => (
              <span key={idx} className="cv-word-wrap">
                <span className="cv-word-base">{word} </span>
                <span className="cv-word-fill" aria-hidden="true">
                  {word}{" "}
                </span>
              </span>
            ))}
          </p>
        </div>

        {/* Studio / Cinematic Architecture Panel — Purpose Pillars */}
        <div
          className={`relative rounded-[30px] border p-7 sm:p-11 lg:p-14 overflow-hidden transition-colors ${
            isDark
              ? "border-white/12 bg-gradient-to-b from-[#0d1522] to-[#060a10] shadow-[0_28px_70px_-22px_rgba(0,0,0,0.85)]"
              : "border-white/95 bg-gradient-to-b from-[#f8fafc] to-[#e4eaf1] shadow-[0_24px_60px_-22px_rgba(10,15,20,0.12)]"
          }`}
        >
          {/* Subtle Ambient Cyan Ring Sculpture Behind Panel */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full border border-[#38bdf8]/35 opacity-50"
            style={{
              background: isDark
                ? "radial-gradient(circle, rgba(56,189,248,0.14) 0%, rgba(4,7,11,0) 68%)"
                : "radial-gradient(circle, rgba(108,229,255,0.18) 0%, rgba(255,255,255,0) 68%)",
            }}
          />

          <div
            className={`relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 mb-8 border-b ${
              isDark ? "border-white/10" : "border-[#0a0f14]/10"
            }`}
          >
            <div className="max-w-xl">
              <div
                className={`cv-mono text-[11px] tracking-[0.1em] uppercase mb-2 ${
                  isDark ? "text-[#38bdf8]" : "text-[#5a6572]"
                }`}
              >
                DESIGN PHILOSOPHY
              </div>
              <h3
                className={`cv-display text-2xl sm:text-3xl font-medium tracking-[-0.025em] ${
                  isDark ? "text-white" : "text-[#0a0f14]"
                }`}
              >
                One Unified Space Built Around Every Participant.
              </h3>
            </div>
            <p className={`text-sm max-w-md leading-relaxed ${isDark ? "text-[#94a3b8]" : "text-[#5a6572]"}`}>
              Instead of bolting accessibility, notes, and collaboration onto separate apps,
              ConnectVee unifies them along a single real-time meeting pipeline.
            </p>
          </div>

          {/* 4 Editorial Principle Columns separated by crisp hairline dividers */}
          <div
            className={`relative z-10 grid sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x ${
              isDark ? "divide-white/10" : "divide-[#0a0f14]/10"
            }`}
          >
            {PRINCIPLES.map((item) => (
              <div key={item.index} className="py-5 sm:py-2 sm:px-6 first:sm:pl-0 last:sm:pr-0">
                <div className="cv-mono text-[11px] tracking-[0.12em] text-[#38bdf8] font-semibold mb-3">
                  {item.index}
                </div>
                <h4
                  className={`cv-display text-[17px] font-semibold tracking-[-0.02em] mb-2 ${
                    isDark ? "text-white" : "text-[#0a0f14]"
                  }`}
                >
                  {item.title}
                </h4>
                <p className={`text-[13.5px] leading-[1.55] ${isDark ? "text-[#94a3b8]" : "text-[#5a6572]"}`}>
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Capabilities Ticker Ribbon */}
        <div className="mt-14 cv-marquee" aria-label="ConnectVee core capabilities">
          {[0, 1].map((dup) => (
            <div key={dup} className="cv-marquee-track" aria-hidden={dup === 1}>
              {TICKER_ITEMS.map((item) => (
                <span
                  key={`${dup}-${item}`}
                  className={`inline-flex items-center gap-3 px-5 py-2.5 rounded-full border cv-mono text-[11px] font-medium tracking-[0.07em] whitespace-nowrap transition-colors ${
                    isDark
                      ? "bg-[#0d1522] border-white/12 text-white shadow-[0_6px_18px_rgba(0,0,0,0.45)]"
                      : "bg-white/85 border-[#0a0f14]/8 text-[#0a0f14] shadow-[0_4px_14px_rgba(10,15,20,0.04)]"
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8]" />
                  {item}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
