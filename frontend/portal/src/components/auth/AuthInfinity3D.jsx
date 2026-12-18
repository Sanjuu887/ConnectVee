import { useEffect, useRef } from "react";

/**
 * Interactive 3D ConnectVee Infinity Stage for Authentication Pages.
 * Reuses the exact dual-ring infinity + center core geometry and adapts
 * cleanly across Light Studio (#0A0F14 + #6CE5FF) and Dark Cinematic (#FFFFFF + #38BDF8).
 */
export default function AuthInfinity3D({ isLight = true, compact = false }) {
  const stageRef = useRef(null);
  const targetRef = useRef({ rx: 0, ry: 0, gx: 50, gy: 45 });
  const currentRef = useRef({ rx: 0, ry: 0, gx: 50, gy: 45 });

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reducedMotion) return;

    const onMove = (e) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      targetRef.current = {
        rx: -ny * 9,
        ry: nx * 12,
        gx: 50 + nx * 18,
        gy: 45 + ny * 14,
      };
    };

    const onLeave = () => {
      targetRef.current = { rx: 0, ry: 0, gx: 50, gy: 45 };
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onLeave);

    let rafId = 0;
    let t = 0;

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      t += 0.016;

      const cur = currentRef.current;
      const tgt = targetRef.current;
      cur.rx += (tgt.rx - cur.rx) * 0.06;
      cur.ry += (tgt.ry - cur.ry) * 0.06;
      cur.gx += (tgt.gx - cur.gx) * 0.06;
      cur.gy += (tgt.gy - cur.gy) * 0.06;

      const idleRy = Math.sin(t * 0.65) * 5;
      const idleRx = Math.cos(t * 0.5) * 2.5;
      const floatY = Math.sin(t * 0.85) * (compact ? 4 : 7);

      stage.style.transform = `perspective(1050px) translate3d(0, ${floatY.toFixed(
        2
      )}px, 0) rotateX(${(cur.rx + idleRx).toFixed(2)}deg) rotateY(${(
        cur.ry + idleRy
      ).toFixed(2)}deg)`;
      stage.style.setProperty("--cv-auth-gx", `${cur.gx.toFixed(1)}%`);
      stage.style.setProperty("--cv-auth-gy", `${cur.gy.toFixed(1)}%`);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
    };
  }, [compact]);

  const idSuffix = compact ? "sm" : "lg";

  return (
    <div
      className={`relative flex items-center justify-center select-none ${
        compact ? "w-[210px] h-[145px]" : "w-[360px] h-[250px] xl:w-[410px] xl:h-[280px]"
      }`}
      aria-hidden="true"
    >
      {/* Subtle Studio Elliptical Plinth */}
      <div
        className={`absolute bottom-0 left-1/2 -translate-x-1/2 rounded-[50%] pointer-events-none ${
          compact ? "w-[190px] h-[44px]" : "w-[340px] h-[74px]"
        }`}
        style={{
          border: isLight
            ? "1px solid rgba(190, 232, 255, 0.9)"
            : "1px solid rgba(56, 189, 248, 0.36)",
          background: isLight
            ? "radial-gradient(50% 50% at 50% 50%, rgba(108, 229, 255, 0.44) 0%, rgba(108, 229, 255, 0.08) 62%, rgba(108, 229, 255, 0) 100%)"
            : "radial-gradient(50% 50% at 50% 50%, rgba(56, 189, 248, 0.28) 0%, rgba(56, 189, 248, 0.05) 62%, rgba(4, 7, 11, 0) 100%)",
          boxShadow: isLight
            ? "0 0 32px 4px rgba(108, 229, 255, 0.4)"
            : "0 0 36px 4px rgba(56, 189, 248, 0.24)",
        }}
      />

      {/* Interactive 3D ConnectVee Infinity Mark */}
      <div
        ref={stageRef}
        className="relative w-full h-full flex items-center justify-center will-change-transform"
        style={{ transformStyle: "preserve-3d", "--cv-auth-gx": "50%", "--cv-auth-gy": "45%" }}
      >
        <div
          className="absolute inset-0 rounded-full blur-2xl pointer-events-none cv-infinity-aura"
          style={{
            background: isLight
              ? "radial-gradient(55% 60% at var(--cv-auth-gx) var(--cv-auth-gy), rgba(108, 229, 255, 0.46) 0%, rgba(56, 189, 248, 0.12) 55%, rgba(232, 237, 242, 0) 80%)"
              : "radial-gradient(55% 60% at var(--cv-auth-gx) var(--cv-auth-gy), rgba(56, 189, 248, 0.34) 0%, rgba(125, 211, 252, 0.1) 55%, rgba(4, 7, 11, 0) 80%)",
          }}
        />

        {/* Back depth layer */}
        <svg
          viewBox="0 0 360 220"
          fill="none"
          className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
          style={{ transform: "translate3d(0, 9px, -22px) scale(0.985)", filter: "blur(4px)", opacity: 0.65 }}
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
              : "drop-shadow(0 24px 34px rgba(0, 0, 0, 0.7))",
          }}
        >
          <defs>
            <linearGradient id={`authLeft-${idSuffix}`} x1="60" y1="36" x2="210" y2="184" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={isLight ? "#0a0f14" : "#38bdf8"} stopOpacity="0.94" />
              <stop offset="50%" stopColor={isLight ? "#274059" : "#7dd3fc"} stopOpacity="0.88" />
              <stop offset="100%" stopColor={isLight ? "#6ce5ff" : "#0284c7"} stopOpacity="0.95" />
            </linearGradient>

            <linearGradient id={`authRight-${idSuffix}`} x1="150" y1="36" x2="300" y2="184" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
              <stop offset="55%" stopColor={isLight ? "#cfe8f6" : "#bae6fd"} stopOpacity="0.92" />
              <stop offset="100%" stopColor={isLight ? "#6ce5ff" : "#38bdf8"} stopOpacity="0.88" />
            </linearGradient>

            <linearGradient id={`authPulse-${idSuffix}`} x1="70" y1="40" x2="290" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6ce5ff" stopOpacity="0.1" />
              <stop offset="48%" stopColor="#6ce5ff" stopOpacity="1" />
              <stop offset="64%" stopColor="#ffffff" stopOpacity="1" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.15" />
            </linearGradient>

            <radialGradient id={`authCore-${idSuffix}`} cx="50%" cy="50%" r="50%">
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

          <circle cx="138" cy="110" r="66" stroke={`url(#authLeft-${idSuffix})`} strokeWidth="19" />
          <circle cx="222" cy="110" r="66" stroke={`url(#authRight-${idSuffix})`} strokeWidth="19" />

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
            stroke={`url(#authPulse-${idSuffix})`}
            strokeWidth="4.8"
            strokeLinecap="round"
            className="cv-infinity-pulse-left"
          />
          <circle
            cx="222"
            cy="110"
            r="66"
            stroke={`url(#authPulse-${idSuffix})`}
            strokeWidth="4.8"
            strokeLinecap="round"
            className="cv-infinity-pulse-right"
          />

          <circle
            cx="180"
            cy="110"
            r="26"
            fill={`url(#authCore-${idSuffix})`}
            className="cv-infinity-core-halo"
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
  );
}
