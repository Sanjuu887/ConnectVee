import { useEffect, useRef, useState } from "react";
import { useTheme } from "../../context/ThemeContext";
import { getInfinityElapsedSec } from "./infinitySync";

/**
 * Interactive 3D ConnectVee Infinity Logo Centerpiece.
 * Reuses the exact dual-interlocking rings + central core geometry from the
 * navbar emblem and adapts its glass/cyan lighting cleanly across Light & Dark themes.
 */
export default function HeroCenterpiece() {
  const { isDark } = useTheme();
  const stageRef = useRef(null);
  const targetTiltRef = useRef({ rx: 0, ry: 0, gx: 50, gy: 45 });
  const currentTiltRef = useRef({ rx: 0, ry: 0, gx: 50, gy: 45 });
  const [mountElapsed] = useState(() => getInfinityElapsedSec());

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
      targetTiltRef.current = {
        rx: -ny * 10,
        ry: nx * 13,
        gx: 50 + nx * 18,
        gy: 45 + ny * 14,
      };
    };

    const onPointerLeave = () => {
      targetTiltRef.current = { rx: 0, ry: 0, gx: 50, gy: 45 };
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave);

    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = getInfinityElapsedSec();

      const cur = currentTiltRef.current;
      const tgt = targetTiltRef.current;
      cur.rx += (tgt.rx - cur.rx) * 0.06;
      cur.ry += (tgt.ry - cur.ry) * 0.06;
      cur.gx += (tgt.gx - cur.gx) * 0.06;
      cur.gy += (tgt.gy - cur.gy) * 0.06;

      const idleRy = Math.sin(t * 0.7) * 4.5;
      const idleRx = Math.cos(t * 0.55) * 2.5;
      const floatY = Math.sin(t * 0.9) * 7;

      stage.style.transform = `perspective(1100px) translate3d(0, ${floatY.toFixed(2)}px, 0) rotateX(${(
        cur.rx + idleRx
      ).toFixed(2)}deg) rotateY(${(cur.ry + idleRy).toFixed(2)}deg)`;
      stage.style.setProperty("--cv-glow-x", `${cur.gx.toFixed(1)}%`);
      stage.style.setProperty("--cv-glow-y", `${cur.gy.toFixed(1)}%`);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  const suffix = "hero";
  const pulseDelay = `-${(mountElapsed % 4.6).toFixed(3)}s`;
  const coreDelay = `-${(mountElapsed % 3.6).toFixed(3)}s`;

  return (
    <div className="cv-infinity-chamber" aria-hidden="true">
      {/* Studio Plinth & Soft Elliptical Ambient Shadow */}
      <div className="cv-plinth cv-infinity-plinth">
        <div className="cv-plinth-outer" />
        <div className="cv-plinth-inner" />
      </div>

      {/* Interactive 3D ConnectVee Infinity Mark */}
      <div ref={stageRef} data-cv-hero-stage className="cv-infinity-3d-stage">
        {/* Soft Backlit Aura */}
        <div
          className="cv-infinity-aura"
          style={
            isDark
              ? {
                  background:
                    "radial-gradient(55% 60% at var(--cv-glow-x) var(--cv-glow-y), rgba(56, 189, 248, 0.34) 0%, rgba(125, 211, 252, 0.1) 52%, rgba(4, 7, 11, 0) 78%)",
                }
              : undefined
          }
        />

        {/* Back Shadow Ring Layer for 3D Depth */}
        <svg
          viewBox="0 0 360 220"
          fill="none"
          className="cv-infinity-svg cv-infinity-depth-back"
        >
          <circle
            cx="138"
            cy="110"
            r="66"
            stroke={isDark ? "rgba(0,0,0,0.65)" : "rgba(10,15,20,0.16)"}
            strokeWidth="22"
          />
          <circle
            cx="222"
            cy="110"
            r="66"
            stroke={isDark ? "rgba(56,189,248,0.22)" : "rgba(10,15,20,0.16)"}
            strokeWidth="22"
          />
        </svg>

        {/* Primary Sculpted Infinity SVG */}
        <svg
          viewBox="0 0 360 220"
          fill="none"
          className="cv-infinity-svg"
          style={
            isDark
              ? { filter: "drop-shadow(0 28px 36px rgba(0, 0, 0, 0.72))" }
              : undefined
          }
        >
          <defs>
            <linearGradient id={`cvGlassLeft-${suffix}`} x1="60" y1="36" x2="210" y2="184" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={isDark ? "#38bdf8" : "#0a0f14"} stopOpacity="0.94" />
              <stop offset="48%" stopColor={isDark ? "#7dd3fc" : "#274059"} stopOpacity="0.88" />
              <stop offset="100%" stopColor={isDark ? "#0284c7" : "#6ce5ff"} stopOpacity="0.95" />
            </linearGradient>

            <linearGradient id={`cvGlassRight-${suffix}`} x1="150" y1="36" x2="300" y2="184" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
              <stop offset="52%" stopColor={isDark ? "#bae6fd" : "#cfe8f6"} stopOpacity="0.92" />
              <stop offset="100%" stopColor={isDark ? "#38bdf8" : "#6ce5ff"} stopOpacity="0.88" />
            </linearGradient>

            <linearGradient id={`cvPulseCyan-${suffix}`} x1="70" y1="40" x2="290" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6ce5ff" stopOpacity="0.1" />
              <stop offset="45%" stopColor="#6ce5ff" stopOpacity="1" />
              <stop offset="60%" stopColor="#ffffff" stopOpacity="1" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.15" />
            </linearGradient>

            <radialGradient id={`cvCoreGlow-${suffix}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
              <stop offset="45%" stopColor={isDark ? "#38bdf8" : "#6ce5ff"} stopOpacity="0.95" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
            </radialGradient>

            <filter id={`cvSoftGlow-${suffix}`} x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Outer Glass Rim Halo */}
          <circle
            cx="138"
            cy="110"
            r="66"
            stroke={isDark ? "rgba(56,189,248,0.22)" : "rgba(255,255,255,0.72)"}
            strokeWidth="25"
          />
          <circle
            cx="222"
            cy="110"
            r="66"
            stroke={isDark ? "rgba(255,255,255,0.18)" : "rgba(108,229,255,0.45)"}
            strokeWidth="25"
          />

          {/* Main ConnectVee Interlocking Infinity Rings */}
          <circle
            cx="138"
            cy="110"
            r="66"
            stroke={`url(#cvGlassLeft-${suffix})`}
            strokeWidth="19"
          />
          <circle
            cx="222"
            cy="110"
            r="66"
            stroke={`url(#cvGlassRight-${suffix})`}
            strokeWidth="19"
          />

          {/* Inner Specular Glass Ridge */}
          <circle
            cx="138"
            cy="110"
            r="66"
            stroke="rgba(255,255,255,0.48)"
            strokeWidth="2.4"
          />
          <circle
            cx="222"
            cy="110"
            r="66"
            stroke={isDark ? "rgba(56,189,248,0.38)" : "rgba(10,15,20,0.16)"}
            strokeWidth="1.6"
          />

          {/* Travelling Cyan Light Filament Along Both Rings */}
          <circle
            cx="138"
            cy="110"
            r="66"
            stroke={`url(#cvPulseCyan-${suffix})`}
            strokeWidth="5"
            strokeLinecap="round"
            filter={`url(#cvSoftGlow-${suffix})`}
            className="cv-infinity-pulse-left"
            style={{ animationDelay: pulseDelay }}
          />
          <circle
            cx="222"
            cy="110"
            r="66"
            stroke={`url(#cvPulseCyan-${suffix})`}
            strokeWidth="5"
            strokeLinecap="round"
            filter={`url(#cvSoftGlow-${suffix})`}
            className="cv-infinity-pulse-right"
            style={{ animationDelay: pulseDelay }}
          />

          {/* Central Intelligence Core Node */}
          <circle
            cx="180"
            cy="110"
            r="26"
            fill={`url(#cvCoreGlow-${suffix})`}
            className="cv-infinity-core-halo"
            style={{ animationDelay: coreDelay }}
          />
          <circle
            cx="180"
            cy="110"
            r="10.5"
            fill={isDark ? "#38bdf8" : "#6ce5ff"}
            stroke="#ffffff"
            strokeWidth="2.5"
            filter={`url(#cvSoftGlow-${suffix})`}
          />
        </svg>
      </div>
    </div>
  );
}
