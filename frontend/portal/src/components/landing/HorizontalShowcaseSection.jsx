import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  InclusiveVisual,
  AssistantVisual,
  CollaborationVisual,
  RewindVisual,
  LockerVisual,
} from "./FeatureVisuals";

gsap.registerPlugin(ScrollTrigger);

const SHOWCASE_CARDS = [
  {
    num: "01",
    title: "INCLUSIVE COMMUNICATION",
    subtitle: "Speech-to-Sign · Sign-to-Speech · Live Captions",
    description:
      "Real-time Speech-to-Sign avatar clips, camera-based Sign-to-Speech playback, and attributed Live Captions built into the meeting view.",
    renderVisual: () => <InclusiveVisual variant="showcase" />,
  },
  {
    num: "02",
    title: "AI MEETING ASSISTANT",
    subtitle: "Transcript Q&A · Summaries · Reminders",
    description:
      "Quietly summarizes recent discussion, clarifies speaker context, and tracks personal reminders with opt-in sharing.",
    renderVisual: () => <AssistantVisual variant="showcase" />,
  },
  {
    num: "03",
    title: "LIVE COLLABORATION",
    subtitle: "Shared Docs · Slides · Host Permissions",
    description:
      "Collaborative documents, slides, and whiteboards embedded in the session with role-gated editor and viewer access.",
    renderVisual: () => <CollaborationVisual variant="showcase" />,
  },
  {
    num: "04",
    title: "MEETING REWIND",
    subtitle: "Individual Timeline · Seek & Pause · Live",
    description:
      "Scrub backward independently during a consented session, pause to inspect details, and return instantly to live.",
    renderVisual: () => <RewindVisual variant="showcase" />,
  },
  {
    num: "05",
    title: "SMART MEETING LOCKER",
    subtitle: "Vault · Transcripts · AI Summaries · Sharing",
    description:
      "Personal storage for consented recordings, searchable transcripts, AI executive summaries, and revocable sharing.",
    renderVisual: () => <LockerVisual variant="showcase" />,
  },
];

export default function HorizontalShowcaseSection() {
  const outerRef = useRef(null);
  const stageRef = useRef(null);
  const trackRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isDesktop, setIsDesktop] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setIsDesktop(mq.matches && !reduced.matches);
    sync();
    mq.addEventListener("change", sync);
    reduced.addEventListener("change", sync);
    return () => {
      mq.removeEventListener("change", sync);
      reduced.removeEventListener("change", sync);
    };
  }, []);

  useEffect(() => {
    if (!isDesktop || !outerRef.current || !trackRef.current || !stageRef.current) return;

    const ctx = gsap.context(() => {
      const updateHorizontal = (progress) => {
        const track = trackRef.current;
        const stage = stageRef.current;
        if (!track || !stage) return;

        const maxShift = Math.max(0, track.scrollWidth - stage.clientWidth + 64);
        track.style.transform = `translate3d(${-progress * maxShift}px, 0, 0)`;

        const idx = Math.min(
          SHOWCASE_CARDS.length - 1,
          Math.max(0, Math.round(progress * (SHOWCASE_CARDS.length - 1)))
        );
        setActiveIndex((prev) => (prev !== idx ? idx : prev));
      };

      updateHorizontal(0);

      ScrollTrigger.create({
        trigger: outerRef.current,
        start: "top top",
        end: "bottom bottom",
        scrub: 0.45,
        onUpdate: (self) => updateHorizontal(self.progress),
      });
    }, outerRef);

    return () => ctx.revert();
  }, [isDesktop]);

  return (
    <section className="cv-horizontal-outer border-t border-white/10">
      {isDesktop ? (
        <div ref={outerRef} className="cv-horizontal-desktop-pin">
          <div ref={stageRef} className="cv-horizontal-stage">
            {/* Header Row inside Sticky Viewport */}
            <div className="w-full max-w-[1320px] mx-auto px-8 lg:px-12 mb-8 flex items-end justify-between gap-6">
              <div>
                <div className="cv-mono text-[11px] tracking-[0.14em] uppercase text-[#38bdf8] mb-2">
                  FEATURE SHOWCASE · 05 MODULES
                </div>
                <h2 className="cv-display text-[clamp(34px,4vw,54px)] font-medium leading-[1.02] tracking-[-0.035em] text-white">
                  Built for Every Moment of the Meeting.
                </h2>
              </div>

              <div className="cv-mono text-2xl lg:text-3xl font-light tracking-[-0.03em] text-white/90 shrink-0">
                <span className="text-[#38bdf8]">0{activeIndex + 1}</span>
                <span className="text-white/35"> / 0{SHOWCASE_CARDS.length}</span>
              </div>
            </div>

            {/* Horizontal Card Track */}
            <div className="w-full overflow-visible pl-8 lg:pl-12">
              <div
                ref={trackRef}
                className="flex items-stretch gap-8 w-max will-change-transform pr-12"
              >
                {SHOWCASE_CARDS.map((card) => (
                  <article
                    key={card.num}
                    className="cv-glass-slab rounded-[28px] w-[460px] xl:w-[510px] h-[500px] xl:h-[525px] p-6 flex flex-col justify-between shrink-0"
                  >
                    <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                      <span className="cv-mono text-xs font-semibold tracking-[0.12em] text-[#38bdf8]">
                        {card.num}
                      </span>
                      <span className="cv-mono text-[10.5px] tracking-[0.08em] uppercase text-[#94a3b8]">
                        {card.subtitle}
                      </span>
                    </div>

                    <div className="h-[268px] xl:h-[285px] my-3.5">{card.renderVisual()}</div>

                    <div className="space-y-1.5">
                      <h3 className="cv-display text-[22px] font-semibold tracking-[-0.02em] text-white">
                        {card.title}
                      </h3>
                      <p className="text-[13.5px] leading-[1.55] text-[#94a3b8]">
                        {card.description}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Tablet & Mobile Usable Horizontal Snap Track */
        <div className="py-20 px-4 sm:px-6 space-y-8">
          <div className="max-w-3xl mx-auto">
            <div className="cv-mono text-[11px] tracking-[0.14em] uppercase text-[#38bdf8] mb-2">
              FEATURE SHOWCASE · 05 MODULES
            </div>
            <h2 className="cv-display text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-white">
              Built for Every Moment of the Meeting.
            </h2>
          </div>

          <div className="flex gap-5 overflow-x-auto snap-x snap-mandatory pb-4 -mx-4 px-4 sm:-mx-6 sm:px-6">
            {SHOWCASE_CARDS.map((card) => (
              <article
                key={card.num}
                className="cv-glass-slab snap-center rounded-[24px] w-[86vw] sm:w-[400px] min-h-[470px] p-5 flex flex-col justify-between shrink-0"
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                  <span className="cv-mono text-xs font-semibold text-[#38bdf8]">{card.num}</span>
                  <span className="cv-mono text-[10px] uppercase text-[#94a3b8] truncate">
                    {card.subtitle}
                  </span>
                </div>

                <div className="h-[245px] my-3.5">{card.renderVisual()}</div>

                <div className="space-y-1.5">
                  <h3 className="cv-display text-xl font-semibold text-white">{card.title}</h3>
                  <p className="text-[13px] leading-relaxed text-[#94a3b8]">
                    {card.description}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
