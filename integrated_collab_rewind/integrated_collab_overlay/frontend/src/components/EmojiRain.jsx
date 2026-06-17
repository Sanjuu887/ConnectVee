import { useEffect, useState, useRef } from "react";

const EMOJIS_PER_BURST = 12;
const FALL_DURATION = 3000; // ms

/**
 * EmojiRain – renders falling emoji droplets across the viewport.
 * Props:
 *   bursts: [{ id, emoji, ts }]   – each entry triggers a shower
 */
export default function EmojiRain({ bursts }) {
  const [particles, setParticles] = useState([]);
  const processed = useRef(new Set());

  useEffect(() => {
    if (!bursts || bursts.length === 0) return;

    const latest = bursts[bursts.length - 1];
    if (processed.current.has(latest.id)) return;
    processed.current.add(latest.id);

    // Spawn EMOJIS_PER_BURST particles with randomised positions
    const newParticles = Array.from({ length: EMOJIS_PER_BURST }, (_, i) => ({
      id: `${latest.id}-${i}`,
      emoji: latest.emoji,
      left: Math.random() * 100, // % from left
      delay: Math.random() * 800, // stagger start
      size: 20 + Math.random() * 18, // 20-38px
      duration: FALL_DURATION + Math.random() * 1500,
    }));

    setParticles((prev) => [...prev, ...newParticles]);

    // Cleanup after all have fallen
    const maxDur = Math.max(...newParticles.map((p) => p.delay + p.duration));
    setTimeout(() => {
      setParticles((prev) =>
        prev.filter((p) => !p.id.startsWith(latest.id + "-")),
      );
    }, maxDur + 200);
  }, [bursts]);

  if (particles.length === 0) return null;

  return (
    <div className="fixed inset-0 pointer-events-none z-[9999] overflow-hidden">
      {particles.map((p) => (
        <span
          key={p.id}
          className="absolute animate-emoji-fall"
          style={{
            left: `${p.left}%`,
            top: "-40px",
            fontSize: p.size,
            animationDelay: `${p.delay}ms`,
            animationDuration: `${p.duration}ms`,
          }}
        >
          {p.emoji}
        </span>
      ))}

      {/* Inline keyframe for the fall animation */}
      <style>{`
        @keyframes emoji-fall {
          0% {
            transform: translateY(0) rotate(0deg) scale(1);
            opacity: 1;
          }
          70% {
            opacity: 1;
          }
          100% {
            transform: translateY(105vh) rotate(360deg) scale(0.6);
            opacity: 0;
          }
        }
        .animate-emoji-fall {
          animation-name: emoji-fall;
          animation-timing-function: cubic-bezier(0.25, 0.46, 0.45, 0.94);
          animation-fill-mode: forwards;
        }
      `}</style>
    </div>
  );
}
