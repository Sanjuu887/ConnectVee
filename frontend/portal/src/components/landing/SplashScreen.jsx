import { useEffect, useRef, useState } from "react";
import { LuVolume2, LuVolumeX } from "react-icons/lu";
import { useTheme } from "../../context/ThemeContext";
import {
  isIntroSoundEnabled,
  playConnectVeeIntroSound,
  setIntroSoundEnabled,
} from "../../utils/introSound";
import { getInfinityElapsedSec } from "./infinitySync";
import "../../styles/splash.css";

const SPLASH_HOLD_MS = 2850;
const SPLASH_EXIT_MS = 750;

const PARTICLES = [
  { left: "24%", top: "30%", size: 3, dur: "3.1s", delay: "0.0s", dx: "-10px", dy: "-28px", opacity: 0.55 },
  { left: "32%", top: "62%", size: 2.5, dur: "2.8s", delay: "0.3s", dx: "8px", dy: "-24px", opacity: 0.5 },
  { left: "39%", top: "24%", size: 3.5, dur: "3.3s", delay: "0.5s", dx: "-6px", dy: "-32px", opacity: 0.65 },
  { left: "46%", top: "68%", size: 2.5, dur: "2.9s", delay: "0.2s", dx: "10px", dy: "-22px", opacity: 0.48 },
  { left: "54%", top: "22%", size: 3, dur: "3.0s", delay: "0.7s", dx: "12px", dy: "-26px", opacity: 0.6 },
  { left: "61%", top: "65%", size: 3.5, dur: "3.2s", delay: "0.1s", dx: "-8px", dy: "-30px", opacity: 0.6 },
  { left: "68%", top: "32%", size: 2.5, dur: "2.7s", delay: "0.4s", dx: "10px", dy: "-20px", opacity: 0.5 },
  { left: "75%", top: "58%", size: 3, dur: "3.4s", delay: "0.6s", dx: "-12px", dy: "-28px", opacity: 0.55 },
  { left: "29%", top: "46%", size: 2, dur: "2.6s", delay: "0.8s", dx: "-14px", dy: "-18px", opacity: 0.45 },
  { left: "71%", top: "45%", size: 2, dur: "2.8s", delay: "0.2s", dx: "14px", dy: "-22px", opacity: 0.45 },
  { left: "43%", top: "74%", size: 3, dur: "3.1s", delay: "0.9s", dx: "6px", dy: "-26px", opacity: 0.52 },
  { left: "58%", top: "72%", size: 2.5, dur: "2.9s", delay: "0.4s", dx: "-8px", dy: "-24px", opacity: 0.5 },
];

export default function SplashScreen({ onStartExit, onComplete }) {
  const { theme, isDark } = useTheme();
  const isLight = !isDark;
  const flyRef = useRef(null);
  const stageRef = useRef(null);
  const targetRef = useRef({ rx: 0, ry: 0, gx: 50, gy: 45 });
  const currentRef = useRef({ rx: 0, ry: 0, gx: 50, gy: 45 });
  const exitingRef = useRef(false);
  const [exiting, setExiting] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => isIntroSoundEnabled());
  const soundCleanupRef = useRef(null);
  const [mountElapsed] = useState(() => getInfinityElapsedSec());

  useEffect(() => {
    soundCleanupRef.current = playConnectVeeIntroSound();
    return () => {
      soundCleanupRef.current?.();
      soundCleanupRef.current = null;
    };
  }, []);

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      setIntroSoundEnabled(next);
      if (!next) {
        soundCleanupRef.current?.();
        soundCleanupRef.current = null;
      } else {
        soundCleanupRef.current?.();
        soundCleanupRef.current = playConnectVeeIntroSound();
      }
      return next;
    });
  };

  useEffect(() => {
    const exitTimer = setTimeout(() => {
      // Compute live FLIP transform from splash 3D infinity logo directly into [data-cv-hero-stage]
      const fly = flyRef.current;
      const targetStage = document.querySelector("[data-cv-hero-stage]");

      if (fly && targetStage) {
        const srcRect = fly.getBoundingClientRect();
        const dstRect = targetStage.getBoundingClientRect();
        if (srcRect.width > 0 && dstRect.width > 0) {
          const dx = dstRect.left + dstRect.width / 2 - (srcRect.left + srcRect.width / 2);
          const dy = dstRect.top + dstRect.height / 2 - (srcRect.top + srcRect.height / 2);
          const scale = (targetStage.offsetWidth || dstRect.width) / (fly.offsetWidth || srcRect.width);
          fly.style.setProperty("--cv-exit-dx", `${dx.toFixed(1)}px`);
          fly.style.setProperty("--cv-exit-dy", `${dy.toFixed(1)}px`);
          fly.style.setProperty("--cv-exit-scale", scale.toFixed(4));
        }
      }

      exitingRef.current = true;
      onStartExit?.();
      setExiting(true);
    }, SPLASH_HOLD_MS);

    const doneTimer = setTimeout(() => onComplete?.(), SPLASH_HOLD_MS + SPLASH_EXIT_MS);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      clearTimeout(exitTimer);
      clearTimeout(doneTimer);
    };
  }, [onStartExit, onComplete]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reducedMotion) return;

    const onPointerMove = (e) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      targetRef.current = {
        rx: -ny * 10,
        ry: nx * 13,
        gx: 50 + nx * 18,
        gy: 45 + ny * 14,
      };
    };

    const onPointerLeave = () => {
      targetRef.current = { rx: 0, ry: 0, gx: 50, gy: 45 };
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave);

    let rafId = 0;
    let exitDamp = 1;

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const t = getInfinityElapsedSec();
      if (exitingRef.current) {
        exitDamp = Math.max(0, exitDamp * 0.88);
      }

      const cur = currentRef.current;
      const tgt = targetRef.current;
      cur.rx += (tgt.rx - cur.rx) * 0.06;
      cur.ry += (tgt.ry - cur.ry) * 0.06;
      cur.gx += (tgt.gx - cur.gx) * 0.06;
      cur.gy += (tgt.gy - cur.gy) * 0.06;

      // Converge smoothly to HeroCenterpiece's exact idle phase before handoff
      const orbitRy = Math.sin(t * 0.7) * (4.5 + 9.5 * exitDamp);
      const orbitRx = Math.cos(t * 0.55) * (2.5 + 3.0 * exitDamp);
      const floatY = Math.sin(t * 0.9) * 7;

      stage.style.transform = `perspective(1100px) translate3d(0, ${floatY.toFixed(
        2,
      )}px, 0) rotateX(${(cur.rx + orbitRx).toFixed(2)}deg) rotateY(${(
        cur.ry + orbitRy
      ).toFixed(2)}deg)`;
      stage.style.setProperty("--cv-splash-gx", `${cur.gx.toFixed(1)}%`);
      stage.style.setProperty("--cv-splash-gy", `${cur.gy.toFixed(1)}%`);
    };

    tick();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  const idSuffix = "splash";
  const pulseDelay = `-${(mountElapsed % 4.6).toFixed(3)}s`;
  const coreDelay = `-${(mountElapsed % 3.6).toFixed(3)}s`;

  return (
    <div
      data-theme={theme}
      role="status"
      aria-label="Loading ConnectVee"
      className={`cv-splash-overlay ${exiting ? "is-exiting" : ""}`}
    >
      <div className="cv-splash-bg" aria-hidden="true" />
      <div className="cv-splash-ambient-glow" aria-hidden="true" />

      {/* Subtle Luminous Particles */}
      <div className="cv-splash-particles" aria-hidden="true">
        {PARTICLES.map((p, idx) => (
          <span
            key={idx}
            className="cv-splash-particle"
            style={{
              left: p.left,
              top: p.top,
              width: `${p.size}px`,
              height: `${p.size}px`,
              "--p-dur": p.dur,
              "--p-delay": p.delay,
              "--p-dx": p.dx,
              "--p-dy": p.dy,
              "--p-opacity": p.opacity,
            }}
          />
        ))}
      </div>

      {/* 3D Interactive Infinity Mark (only the logo flies smoothly into the hero stage) */}
      <div className="cv-splash-chamber" aria-hidden="true">
        <div
          className="cv-splash-plinth absolute bottom-0 left-1/2 -translate-x-1/2 w-[240px] sm:w-[300px] lg:w-[360px] h-[62px] sm:h-[74px] lg:h-[84px] rounded-[50%] pointer-events-none"
          style={{
            border: isLight
              ? "1px solid rgba(190, 232, 255, 0.9)"
              : "1px solid rgba(56, 189, 248, 0.36)",
            background: isLight
              ? "radial-gradient(50% 50% at 50% 50%, rgba(108, 229, 255, 0.44) 0%, rgba(108, 229, 255, 0.08) 62%, rgba(108, 229, 255, 0) 100%)"
              : "radial-gradient(50% 50% at 50% 50%, rgba(56, 189, 248, 0.28) 0%, rgba(56, 189, 248, 0.05) 62%, rgba(4, 7, 11, 0) 100%)",
            boxShadow: isLight
              ? "0 0 32px 4px rgba(108, 229, 255, 0.38)"
              : "0 0 36px 4px rgba(56, 189, 248, 0.24)",
          }}
        />

        <div ref={flyRef} className="cv-splash-fly">
          <div
            ref={stageRef}
            className="cv-splash-stage"
            style={{ "--cv-splash-gx": "50%", "--cv-splash-gy": "45%" }}
          >
          <div
            className="absolute inset-0 rounded-full blur-2xl pointer-events-none"
            style={{
              background: isLight
                ? "radial-gradient(55% 60% at var(--cv-splash-gx) var(--cv-splash-gy), rgba(108, 229, 255, 0.48) 0%, rgba(56, 189, 248, 0.14) 55%, rgba(232, 237, 242, 0) 80%)"
                : "radial-gradient(55% 60% at var(--cv-splash-gx) var(--cv-splash-gy), rgba(56, 189, 248, 0.36) 0%, rgba(125, 211, 252, 0.12) 55%, rgba(4, 7, 11, 0) 80%)",
            }}
          />

          {/* Back 3D depth ring layer */}
          <svg
            viewBox="0 0 360 220"
            fill="none"
            className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
            style={{
              transform: "translate3d(0, 10px, -24px) scale(0.985)",
              filter: "blur(4px)",
              opacity: 0.65,
            }}
          >
            <circle
              cx="138"
              cy="110"
              r="66"
              stroke={isLight ? "rgba(10,15,20,0.16)" : "rgba(0,0,0,0.55)"}
              strokeWidth="22"
            />
            <circle
              cx="222"
              cy="110"
              r="66"
              stroke={isLight ? "rgba(10,15,20,0.16)" : "rgba(56,189,248,0.18)"}
              strokeWidth="22"
            />
          </svg>

          {/* Primary 3D Sculpted Infinity SVG */}
          <svg
            viewBox="0 0 360 220"
            fill="none"
            className="relative w-full h-full overflow-visible"
            style={{
              filter: isLight
                ? "drop-shadow(0 24px 30px rgba(10, 15, 20, 0.2))"
                : "drop-shadow(0 24px 34px rgba(0, 0, 0, 0.72))",
            }}
          >
            <defs>
              <linearGradient id={`${idSuffix}-left`} x1="60" y1="36" x2="210" y2="184" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={isLight ? "#0a0f14" : "#38bdf8"} stopOpacity="0.94" />
                <stop offset="50%" stopColor={isLight ? "#274059" : "#7dd3fc"} stopOpacity="0.88" />
                <stop offset="100%" stopColor={isLight ? "#6ce5ff" : "#0284c7"} stopOpacity="0.95" />
              </linearGradient>

              <linearGradient id={`${idSuffix}-right`} x1="150" y1="36" x2="300" y2="184" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
                <stop offset="55%" stopColor={isLight ? "#cfe8f6" : "#bae6fd"} stopOpacity="0.92" />
                <stop offset="100%" stopColor={isLight ? "#6ce5ff" : "#38bdf8"} stopOpacity="0.88" />
              </linearGradient>

              <linearGradient id={`${idSuffix}-pulse`} x1="70" y1="40" x2="290" y2="180" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#6ce5ff" stopOpacity="0.1" />
                <stop offset="48%" stopColor="#6ce5ff" stopOpacity="1" />
                <stop offset="64%" stopColor="#ffffff" stopOpacity="1" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.15" />
              </linearGradient>

              <radialGradient id={`${idSuffix}-core`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
                <stop offset="45%" stopColor={isLight ? "#6ce5ff" : "#38bdf8"} stopOpacity="0.95" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
              </radialGradient>
            </defs>

            <circle
              cx="138"
              cy="110"
              r="66"
              stroke={isLight ? "rgba(255,255,255,0.72)" : "rgba(56,189,248,0.22)"}
              strokeWidth="25"
            />
            <circle
              cx="222"
              cy="110"
              r="66"
              stroke={isLight ? "rgba(108,229,255,0.45)" : "rgba(255,255,255,0.18)"}
              strokeWidth="25"
            />

            <circle cx="138" cy="110" r="66" stroke={`url(#${idSuffix}-left)`} strokeWidth="19" />
            <circle cx="222" cy="110" r="66" stroke={`url(#${idSuffix}-right)`} strokeWidth="19" />

            <circle cx="138" cy="110" r="66" stroke="rgba(255,255,255,0.45)" strokeWidth="2.2" />
            <circle
              cx="222"
              cy="110"
              r="66"
              stroke={isLight ? "rgba(10,15,20,0.14)" : "rgba(56,189,248,0.35)"}
              strokeWidth="1.6"
            />

            <circle
              cx="138"
              cy="110"
              r="66"
              stroke={`url(#${idSuffix}-pulse)`}
              strokeWidth="5"
              strokeLinecap="round"
              className="cv-splash-pulse-left"
              style={{ animationDelay: pulseDelay }}
            />
            <circle
              cx="222"
              cy="110"
              r="66"
              stroke={`url(#${idSuffix}-pulse)`}
              strokeWidth="5"
              strokeLinecap="round"
              className="cv-splash-pulse-right"
              style={{ animationDelay: pulseDelay }}
            />

            <circle
              cx="180"
              cy="110"
              r="26"
              fill={`url(#${idSuffix}-core)`}
              className="cv-splash-core-halo"
              style={{ animationDelay: coreDelay }}
            />
            <circle
              cx="180"
              cy="110"
              r="10"
              fill={isLight ? "#6ce5ff" : "#38bdf8"}
              stroke="#ffffff"
              strokeWidth="2.5"
            />
          </svg>
        </div>
        </div>
      </div>

      {/* Brand Wordmark & Progress Indicator */}
      <div className="cv-splash-meta relative z-10 mt-6 flex flex-col items-center gap-3 text-center">
        <span
          className="cv-splash-wordmark cv-display text-lg sm:text-xl font-semibold tracking-[0.22em] uppercase"
          style={{ color: isLight ? "#0a0f14" : "#ffffff" }}
        >
          ConnectVee
        </span>

        <div className="cv-splash-progress-track" aria-hidden="true">
          <div className="cv-splash-progress-fill" />
        </div>

        <span
          className="cv-splash-tagline cv-mono text-[10px] tracking-[0.16em] uppercase"
          style={{ color: isLight ? "#5a6572" : "#94a3b8" }}
        >
          Connecting Beyond Boundaries
        </span>
      </div>

      {/* Unobtrusive Intro Sound Toggle (only on Landing Splash) */}
      <button
        type="button"
        onClick={handleToggleSound}
        aria-label={soundEnabled ? "Disable intro sound" : "Enable intro sound"}
        title={soundEnabled ? "Disable intro sound" : "Enable intro sound"}
        className="fixed bottom-5 right-5 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[11px] font-medium backdrop-blur-md cursor-pointer transition-opacity opacity-70 hover:opacity-100"
        style={{
          background: isLight ? "rgba(255,255,255,0.75)" : "rgba(15,23,34,0.72)",
          borderColor: isLight ? "rgba(10,15,20,0.12)" : "rgba(125,211,252,0.22)",
          color: isLight ? "#0a0f14" : "#e2e8f0",
        }}
      >
        {soundEnabled ? <LuVolume2 className="w-3.5 h-3.5" /> : <LuVolumeX className="w-3.5 h-3.5" />}
        <span className="hidden sm:inline">{soundEnabled ? "Sound" : "Muted"}</span>
      </button>
    </div>
  );
}
