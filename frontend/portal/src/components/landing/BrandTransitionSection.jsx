import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/**
 * Oversized CONNECTVEE Brand Transition placed immediately before the Footer.
 * Scroll-linked slow upward rise with subtle cyan atmospheric rim lighting.
 */
export default function BrandTransitionSection() {
  const sectionRef = useRef(null);
  const wordRef = useRef(null);

  useEffect(() => {
    const section = sectionRef.current;
    const word = wordRef.current;
    if (!section || !word) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    if (reducedMotion) {
      gsap.set(word, { yPercent: 0, opacity: 1, scale: 1 });
      return;
    }

    const ctx = gsap.context(() => {
      gsap.fromTo(
        word,
        { yPercent: 52, opacity: 0.25, scale: 0.96 },
        {
          yPercent: 0,
          opacity: 1,
          scale: 1,
          ease: "none",
          scrollTrigger: {
            trigger: section,
            start: "top 92%",
            end: "bottom 85%",
            scrub: 1.2,
          },
        }
      );
    }, section);

    return () => ctx.revert();
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-label="ConnectVee brand showcase"
      className="cv-brand-reveal-stage pt-24 sm:pt-36 pb-2 sm:pb-4"
    >
      {/* Subtle Ambient Blue Rim Light Behind Oversized Wordmark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-48 sm:h-64"
        style={{
          background:
            "radial-gradient(65% 90% at 50% 100%, rgba(56, 189, 248, 0.16) 0%, rgba(4, 7, 11, 0) 75%)",
        }}
      />

      <div className="relative z-10 overflow-hidden px-2 sm:px-4">
        <div ref={wordRef} className="cv-brand-wordmark-giant">
          CONNECTVEE
        </div>
      </div>
    </section>
  );
}
