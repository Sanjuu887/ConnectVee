import React, { useEffect, useId, useRef } from "react";

/**
 * Interactive 3D ConnectVee Infinity Emblem for the Dashboard Welcome banner.
 * Features interconnected glass rings, travelling cyan highlight pulse, ambient
 * studio/obsidian lighting, idle float animation, and pointer-responsive tilt.
 */
export default function DashboardInfinityBadge({ isLight = true }) {
  const stageRef = useRef(null);
  const targetRef = useRef({ rx: 0, ry: 0, gx: 50, gy: 46 });
  const currentRef = useRef({ rx: 0, ry: 0, gx: 50, gy: 46 });
  const uid = useId().replace(/:/g, "");

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reducedMotion) return;

    const parent = stage.closest("section") || stage;

    const onMove = (e) => {
      const rect = parent.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      targetRef.current = {
        rx: Math.max(-12, Math.min(12, -ny * 10)),
        ry: Math.max(-15, Math.min(15, nx * 13)),
        gx: 50 + nx * 16,
        gy: 46 + ny * 14,
      };
    };

    const onLeave = () => {
      targetRef.current = { rx: 0, ry: 0, gx: 50, gy: 46 };
    };

    parent.addEventListener("pointermove", onMove, { passive: true });
    parent.addEventListener("pointerleave", onLeave);

    let rafId = 0;
    let t = 0;

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      t += 0.016;
      const cur = currentRef.current;
      const tgt = targetRef.current;
      cur.rx += (tgt.rx - cur.rx) * 0.08;
      cur.ry += (tgt.ry - cur.ry) * 0.08;
      cur.gx += (tgt.gx - cur.gx) * 0.08;
      cur.gy += (tgt.gy - cur.gy) * 0.08;

      const idleRy = Math.sin(t * 0.8) * 6;
      const idleRx = Math.cos(t * 0.65) * 3;
      const floatY = Math.sin(t * 1.05) * 4;

      stage.style.transform = `perspective(820px) translate3d(0, ${floatY.toFixed(
        2,
      )}px, 0) rotateX(${(cur.rx + idleRx).toFixed(2)}deg) rotateY(${(
        cur.ry + idleRy
      ).toFixed(2)}deg)`;
      stage.style.setProperty("--cv-dash-gx", `${cur.gx.toFixed(1)}%`);
      stage.style.setProperty("--cv-dash-gy", `${cur.gy.toFixed(1)}%`);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      parent.removeEventListener("pointermove", onMove);
      parent.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="hidden sm:flex items-center justify-center relative w-40 h-24 shrink-0 select-none"
    >
      {/* Ambient Studio / Obsidian Glow */}
      <div
        ref={stageRef}
        className="relative w-full h-full flex items-center justify-center will-change-transform"
        style={{
          transformStyle: "preserve-3d",
          "--cv-dash-gx": "50%",
          "--cv-dash-gy": "46%",
        }}
      >
        <div
          className="absolute inset-0 rounded-full blur-2xl pointer-events-none"
          style={{
            background: isLight
              ? "radial-gradient(60% 60% at var(--cv-dash-gx) var(--cv-dash-gy), rgba(108, 229, 255, 0.5) 0%, rgba(2, 132, 199, 0.14) 55%, rgba(232, 237, 242, 0) 85%)"
              : "radial-gradient(60% 60% at var(--cv-dash-gx) var(--cv-dash-gy), rgba(56, 189, 248, 0.36) 0%, rgba(125, 211, 252, 0.12) 55%, rgba(4, 7, 11, 0) 85%)",
          }}
        />

        {/* Back depth plate for physical 3D separation */}
        <svg
          viewBox="0 0 220 120"
          fill="none"
          className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
          style={{
            transform: "translate3d(0, 6px, -16px) scale(0.97)",
            filter: "blur(3px)",
            opacity: isLight ? 0.32 : 0.65,
          }}
        >
          <circle
            cx="82"
            cy="60"
            r="38"
            stroke={isLight ? "rgba(10,15,20,0.22)" : "rgba(0,0,0,0.65)"}
            strokeWidth="12"
          />
          <circle
            cx="138"
            cy="60"
            r="38"
            stroke={isLight ? "rgba(2,132,199,0.28)" : "rgba(56,189,248,0.22)"}
            strokeWidth="12"
          />
        </svg>

        {/* Primary Glass Infinity Rings */}
        <svg
          viewBox="0 0 220 120"
          fill="none"
          className="relative w-full h-full overflow-visible"
          style={{
            filter: isLight
              ? "drop-shadow(0 12px 20px rgba(10, 15, 20, 0.18))"
              : "drop-shadow(0 14px 24px rgba(0, 0, 0, 0.65))",
          }}
        >
          <defs>
            <linearGradient
              id={`dashGlassL-${uid}`}
              x1="40"
              y1="20"
              x2="122"
              y2="100"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor={isLight ? "#0A0F14" : "#38BDF8"} stopOpacity="0.92" />
              <stop offset="55%" stopColor={isLight ? "#22415E" : "#7DD3FC"} stopOpacity="0.88" />
              <stop offset="100%" stopColor={isLight ? "#6CE5FF" : "#0284C7"} stopOpacity="0.95" />
            </linearGradient>

            <linearGradient
              id={`dashGlassR-${uid}`}
              x1="98"
              y1="20"
              x2="180"
              y2="100"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity={isLight ? "0.95" : "0.92"} />
              <stop offset="50%" stopColor={isLight ? "#BFEFFF" : "#7DD3FC"} stopOpacity="0.85" />
              <stop offset="100%" stopColor={isLight ? "#0284C7" : "#38BDF8"} stopOpacity="0.92" />
            </linearGradient>
          </defs>

          {/* Left ring + specular inner edge */}
          <circle
            cx="82"
            cy="60"
            r="38"
            stroke={`url(#dashGlassL-${uid})`}
            strokeWidth="12"
          />
          <circle
            cx="82"
            cy="60"
            r="38"
            stroke="#FFFFFF"
            strokeOpacity={isLight ? "0.42" : "0.35"}
            strokeWidth="2.4"
          />

          {/* Right ring + specular inner edge */}
          <circle
            cx="138"
            cy="60"
            r="38"
            stroke={`url(#dashGlassR-${uid})`}
            strokeWidth="12"
          />
          <circle
            cx="138"
            cy="60"
            r="38"
            stroke={isLight ? "#0284C7" : "#7DD3FC"}
            strokeOpacity={isLight ? "0.35" : "0.48"}
            strokeWidth="2.4"
          />

          {/* Travelling Cyan Light Segments */}
          <circle
            cx="82"
            cy="60"
            r="38"
            stroke={isLight ? "#6CE5FF" : "#38BDF8"}
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeDasharray="48 190"
            className="cv-dash-pulse-l"
          />
          <circle
            cx="138"
            cy="60"
            r="38"
            stroke={isLight ? "#0284C7" : "#FFFFFF"}
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeDasharray="44 194"
            className="cv-dash-pulse-r"
          />

          {/* Central Nexus Core */}
          <circle
            cx="110"
            cy="60"
            r="10"
            fill={isLight ? "#0A0F14" : "#0B121D"}
            stroke={isLight ? "#6CE5FF" : "#38BDF8"}
            strokeWidth="2.5"
          />
          <circle cx="110" cy="60" r="4.2" fill={isLight ? "#6CE5FF" : "#7DD3FC"} />
        </svg>
      </div>

      <style>{`
        .cv-dash-pulse-l {
          animation: cvDashTravelL 4.4s linear infinite;
        }
        .cv-dash-pulse-r {
          animation: cvDashTravelR 4.4s linear infinite;
        }
        @keyframes cvDashTravelL {
          0% { stroke-dashoffset: 0; }
          100% { stroke-dashoffset: -238; }
        }
        @keyframes cvDashTravelR {
          0% { stroke-dashoffset: 0; }
          100% { stroke-dashoffset: 238; }
        }
        @media (prefers-reduced-motion: reduce) {
          .cv-dash-pulse-l,
          .cv-dash-pulse-r {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  );
}
