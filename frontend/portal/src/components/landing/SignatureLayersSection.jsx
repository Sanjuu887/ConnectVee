import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

const LAYERS = [
  {
    counter: "LAYER 01 / 04",
    navNum: "01",
    navLabel: "INCLUSIVE COMMUNICATION",
    title: "INCLUSIVE COMMUNICATION",
    description:
      "Real-time Speech-to-Sign avatar clips, camera-based Sign-to-Speech, and attributed Live Captions so every participant can follow and contribute naturally.",
    tags: ["SPEECH TO SIGN", "SIGN TO SPEECH", "LIVE CAPTIONS"],
  },
  {
    counter: "LAYER 02 / 04",
    navNum: "02",
    navLabel: "AI ASSISTANCE",
    title: "INTELLIGENT MEETING ASSISTANCE",
    description:
      "Understand conversations, revisit important context and stay informed with quiet AI assistance.",
    tags: ["AI ASSISTANT", "SMART SUMMARIES", "PERSONAL REMINDERS"],
  },
  {
    counter: "LAYER 03 / 04",
    navNum: "03",
    navLabel: "COLLABORATION",
    title: "REAL-TIME COLLABORATION",
    description:
      "Bring participants, documents and shared work together inside one connected meeting experience.",
    tags: ["SHARED DOCUMENTS", "LIVE EDITING", "ACCESS CONTROL"],
  },
  {
    counter: "LAYER 04 / 04",
    navNum: "04",
    navLabel: "MEETING MEMORY",
    title: "INTELLIGENT MEETING MEMORY",
    description:
      "Revisit conversations and preserve important meeting knowledge beyond the live session.",
    tags: ["LIVE REWIND", "TRANSCRIPTS", "SMART LOCKER"],
  },
];

const RING_BASE_SIZES = [860, 620, 440, 290, 170];

function ParticleTunnelCanvas({ containerRef, scrollProgressRef }) {
  const canvasRef = useRef(null);
  const visibleRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = containerRef.current;
    if (!canvas || !host) return;
    const ctx = canvas.getContext("2d");

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    let width = 0;
    let height = 0;
    let particles = [];
    let rafId = 0;
    let prevProgress = 0;
    let burstSpeed = 0;

    const initParticles = () => {
      particles = [];
      const count = Math.min(135, Math.max(55, Math.floor(width / 11)));
      for (let i = 0; i < count; i++) {
        particles.push({
          x: (Math.random() - 0.5) * width * 1.5,
          y: (Math.random() - 0.5) * height * 1.5,
          z: Math.random() * 1000 + 1,
          prevZ: 1000,
          size: Math.random() * 1.8 + 1.1,
          color:
            i % 3 === 0
              ? "rgba(56, 189, 248, "
              : i % 3 === 1
                ? "rgba(125, 211, 252, "
                : "rgba(255, 255, 255, ",
        });
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = host.clientWidth || window.innerWidth;
      height = host.clientHeight || window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initParticles();
    };

    resize();
    window.addEventListener("resize", resize);

    const observer = new IntersectionObserver(
      ([entry]) => {
        visibleRef.current = entry.isIntersecting;
      },
      { threshold: 0.02 }
    );
    observer.observe(host);

    const render = () => {
      if (!reducedMotion) {
        rafId = requestAnimationFrame(render);
      }
      if (!visibleRef.current && !reducedMotion) return;

      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.5;

      const prog = scrollProgressRef.current || 0;
      const delta = Math.abs(prog - prevProgress);
      prevProgress = prog;
      burstSpeed = burstSpeed * 0.88 + delta * 180;
      const speed = reducedMotion ? 0 : 2.6 + Math.min(burstSpeed, 28);

      // Subtle central radial blue energy glow
      const glow = ctx.createRadialGradient(
        cx,
        cy,
        16,
        cx,
        cy,
        Math.max(width, height) * 0.58
      );
      glow.addColorStop(0, "rgba(56, 189, 248, 0.2)");
      glow.addColorStop(0.38, "rgba(14, 70, 140, 0.12)");
      glow.addColorStop(1, "rgba(4, 7, 11, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.prevZ = p.z;
        p.z -= speed;

        if (p.z <= 2) {
          p.z = 1000;
          p.prevZ = 1000;
          p.x = (Math.random() - 0.5) * width * 1.5;
          p.y = (Math.random() - 0.5) * height * 1.5;
        }

        const k = 420 / p.z;
        const px = p.x * k + cx;
        const py = p.y * k + cy;

        const prevK = 420 / p.prevZ;
        const prevPx = p.x * prevK + cx;
        const prevPy = p.y * prevK + cy;

        if (px < -80 || px > width + 80 || py < -80 || py > height + 80) continue;

        const alpha = Math.min(0.95, (1000 - p.z) / 420);
        ctx.strokeStyle = `${p.color}${alpha})`;
        ctx.lineWidth = Math.max(1, p.size * k * 0.85);
        ctx.beginPath();
        ctx.moveTo(prevPx, prevPy);
        ctx.lineTo(px, py);
        ctx.stroke();
      }
    };

    render();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      observer.disconnect();
    };
  }, [containerRef, scrollProgressRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none z-[1] opacity-90"
    />
  );
}

export default function SignatureLayersSection() {
  const outerRef = useRef(null);
  const stageRef = useRef(null);
  const slideRefs = useRef([]);
  const ringRefs = useRef([]);
  const scrollProgressRef = useRef(0);
  const [activeLayer, setActiveLayer] = useState(0);
  const [isDesktop, setIsDesktop] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMode = () => setIsDesktop(mq.matches && !reduced.matches);
    syncMode();
    mq.addEventListener("change", syncMode);
    reduced.addEventListener("change", syncMode);
    return () => {
      mq.removeEventListener("change", syncMode);
      reduced.removeEventListener("change", syncMode);
    };
  }, []);

  useEffect(() => {
    if (!isDesktop || !outerRef.current) return;

    const ctx = gsap.context(() => {
      const updateVisuals = (progress) => {
        scrollProgressRef.current = progress;

        // Map 0..1 across 4 layers with smooth dwell + crossfade plateaus
        const scaled = progress * (LAYERS.length - 1);
        const nearest = Math.round(scaled);
        setActiveLayer((prev) => (prev !== nearest ? nearest : prev));

        slideRefs.current.forEach((slide, idx) => {
          if (!slide) return;
          const dist = scaled - idx; // 0 when centered on layer idx
          const absDist = Math.abs(dist);
          const opacity = Math.max(0, 1 - absDist * 1.45);
          const scale = dist > 0 ? 1 + dist * 0.12 : 1 + dist * 0.16;
          const translateY = dist * -28;
          slide.style.opacity = String(opacity);
          slide.style.transform = `translate3d(0, ${translateY}px, 0) scale(${Math.max(0.76, Math.min(1.18, scale))})`;
        });

        ringRefs.current.forEach((ring, rIdx) => {
          if (!ring) return;
          const wave = Math.sin(progress * Math.PI * 3 + rIdx * 0.9);
          const ringScale = 1 + progress * (0.28 + rIdx * 0.08) + wave * 0.04;
          const shiftX = Math.sin(progress * Math.PI * 2 + rIdx) * (14 + rIdx * 4);
          const shiftY = Math.cos(progress * Math.PI * 2 + rIdx) * (10 + rIdx * 3);
          const baseOpacity = 0.22 + ((4 - rIdx) / 4) * 0.35 + Math.abs(wave) * 0.14;
          ring.style.transform = `translate(calc(-50% + ${shiftX}px), calc(-50% + ${shiftY}px)) scale(${ringScale})`;
          ring.style.opacity = String(Math.min(0.85, baseOpacity));
        });
      };

      updateVisuals(0);

      ScrollTrigger.create({
        trigger: outerRef.current,
        start: "top top",
        end: "bottom bottom",
        scrub: true,
        onUpdate: (self) => updateVisuals(self.progress),
      });
    }, outerRef);

    return () => ctx.revert();
  }, [isDesktop]);

  const jumpToLayer = (idx) => {
    if (!outerRef.current) return;
    const rect = outerRef.current.getBoundingClientRect();
    const docTop = window.scrollY + rect.top;
    const scrollable = Math.max(1, outerRef.current.offsetHeight - window.innerHeight);
    const targetY = docTop + (idx / (LAYERS.length - 1)) * scrollable;
    window.scrollTo({ top: targetY, behavior: "smooth" });
  };

  return (
    <section id="platform" className="cv-descent-section">
      {isDesktop ? (
        <div ref={outerRef} className="cv-descent-desktop-pin">
          <div ref={stageRef} className="cv-descent-stage">
            <ParticleTunnelCanvas
              containerRef={stageRef}
              scrollProgressRef={scrollProgressRef}
            />

            {/* Giant Concentric Cyan Wireframe Rings */}
            <div className="absolute inset-0 pointer-events-none z-[2] overflow-hidden">
              {RING_BASE_SIZES.map((size, idx) => (
                <div
                  key={size}
                  ref={(el) => {
                    ringRefs.current[idx] = el;
                  }}
                  className="cv-portal-ring"
                  style={{ width: size, height: size }}
                />
              ))}
            </div>

            {/* Subtle Top Section Eyebrow */}
            <div className="absolute top-24 left-1/2 -translate-x-1/2 z-[6] pointer-events-none">
              <span className="cv-mono text-[10.5px] tracking-[0.16em] uppercase text-[#7dd3fc]/80">
                THE FOUR LAYERS OF CONNECTVEE
              </span>
            </div>

            {/* Four Pinned Scroll-Driven Layers */}
            <div className="relative z-[5] w-full h-full">
              {LAYERS.map((layer, idx) => (
                <div
                  key={layer.counter}
                  ref={(el) => {
                    slideRefs.current[idx] = el;
                  }}
                  className={`cv-layer-slide ${activeLayer === idx ? "is-active" : ""}`}
                >
                  <div className="max-w-[960px] mx-auto flex flex-col items-center space-y-6">
                    <div className="cv-mono text-[11px] tracking-[0.16em] uppercase text-[#38bdf8]">
                      {layer.counter}
                    </div>

                    <h2 className="cv-display text-[clamp(38px,5.6vw,84px)] font-medium leading-[0.98] tracking-[-0.04em] text-white">
                      {layer.title}
                    </h2>

                    <p className="max-w-[600px] text-[15.5px] sm:text-[17px] leading-[1.6] text-[#94a3b8]">
                      {layer.description}
                    </p>

                    <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                      {layer.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-4 py-1.5 rounded-full border border-[#7dd3fc]/30 bg-[#080d14]/75 backdrop-blur-md cv-mono text-[10.5px] tracking-[0.1em] uppercase text-[#7dd3fc]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Bottom-Left Layer Progress Navigation */}
            <div className="absolute bottom-8 left-8 lg:left-12 z-[8] flex flex-col gap-2">
              {LAYERS.map((layer, idx) => {
                const isActive = idx === activeLayer;
                return (
                  <button
                    key={layer.navNum}
                    type="button"
                    onClick={() => jumpToLayer(idx)}
                    className={`group flex items-center gap-3 text-left cursor-pointer transition-all duration-300 ${
                      isActive ? "opacity-100" : "opacity-40 hover:opacity-75"
                    }`}
                  >
                    <span
                      className={`h-px transition-all duration-300 ${
                        isActive
                          ? "w-7 bg-[#38bdf8] shadow-[0_0_8px_#38bdf8]"
                          : "w-3 bg-white/40 group-hover:w-5"
                      }`}
                    />
                    <span
                      className={`cv-mono text-[10.5px] tracking-[0.12em] uppercase ${
                        isActive ? "text-[#7dd3fc] font-semibold" : "text-white/85"
                      }`}
                    >
                      {layer.navNum} {layer.navLabel}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Bottom-Right Scroll Cue */}
            <div className="hidden sm:flex absolute bottom-8 right-8 lg:right-12 z-[8] items-center gap-2 cv-mono text-[10px] tracking-[0.14em] uppercase text-[#94a3b8]">
              <span>SCROLL TO EXPLORE</span>
              <span className="text-[#38bdf8]">↓</span>
            </div>
          </div>
        </div>
      ) : (
        /* Tablet / Mobile / Reduced-Motion Clean Stacked Presentation */
        <div ref={stageRef} className="relative py-24 px-4 sm:px-8 overflow-hidden">
          <ParticleTunnelCanvas
            containerRef={stageRef}
            scrollProgressRef={scrollProgressRef}
          />
          <div className="relative z-10 max-w-3xl mx-auto space-y-12">
            <div className="text-center space-y-3">
              <div className="cv-mono text-[11px] tracking-[0.14em] uppercase text-[#38bdf8]">
                THE FOUR LAYERS OF CONNECTVEE
              </div>
              <h2 className="cv-display text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-white">
                Built as One Connected Stack.
              </h2>
            </div>

            <div className="space-y-6">
              {LAYERS.map((layer) => (
                <div
                  key={layer.counter}
                  className="rounded-3xl border border-[#7dd3fc]/20 bg-[#080d14]/85 backdrop-blur-md p-6 sm:p-8 space-y-4 text-center shadow-[0_0_32px_rgba(56,189,248,0.08)]"
                >
                  <div className="cv-mono text-[10.5px] tracking-[0.14em] uppercase text-[#38bdf8]">
                    {layer.counter}
                  </div>
                  <h3 className="cv-display text-2xl sm:text-3xl font-medium tracking-[-0.03em] text-white">
                    {layer.title}
                  </h3>
                  <p className="text-sm sm:text-[15px] leading-relaxed text-[#94a3b8]">
                    {layer.description}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    {layer.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-3 py-1 rounded-full border border-[#7dd3fc]/30 cv-mono text-[10px] tracking-[0.08em] uppercase text-[#7dd3fc]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
