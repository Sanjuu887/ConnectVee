import { useEffect, useState, useRef } from "react";

const Footer = () => {
  const [isVisible, setIsVisible] = useState(false);
  const footerRef = useRef(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
        }
      },
      { threshold: 0.1 },
    );

    if (footerRef.current) {
      observer.observe(footerRef.current);
    }

    return () => {
      if (footerRef.current) {
        observer.unobserve(footerRef.current);
      }
    };
  }, []);

  return (
    <footer
      ref={footerRef}
      className="bg-black text-white pt-56 sm:pt-72 pb-12 sm:pb-16 relative overflow-hidden"
    >
      {/* GIANT STATEMENT TEXT (Visual Anchor) */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none overflow-hidden -translate-y-2">
        <h2
          className={`text-[12vw] font-black uppercase tracking-tighter transition-all duration-[2500ms] delay-700 ease-out whitespace-nowrap leading-none ${
            isVisible ? "translate-y-0" : "opacity-0 translate-y-20"
          }`}
          style={{
            fontFamily: '"DM Sans", sans-serif',
            color: "rgba(255, 255, 255, 0.18)",
            filter:
              "drop-shadow(0 0 20px rgba(255, 255, 255, 0.15)) drop-shadow(0 0 40px rgba(255, 255, 255, 0.08))",
          }}
        >
          ConnectVee
        </h2>
      </div>

      {/* Subtle Radial Glow */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[1400px] h-[800px] bg-[radial-gradient(circle_at_center,_rgba(255,255,255,0.02),_transparent_80%)] blur-3xl" />
      </div>

      <div
        className={`max-w-7xl mx-auto px-8 lg:px-16 relative z-10 transition-all duration-[2000ms] ease-out ${
          isVisible
            ? "opacity-100 translate-y-0"
            : "opacity-0 translate-y-[40px]"
        }`}
      >
        {/* BOTTOM LEVEL: Contact & Copyright */}
        <div className="flex flex-col md:flex-row justify-between items-center md:items-end gap-20 mt-80">
          {/* Bottom Right: Floating Contact Info Removed */}
        </div>

        {/* Copyright Text at Bottom */}
        <div className="text-center mt-8">
          <p className="text-white text-sm tracking-[0.2em] font-semibold uppercase">
            ConnectVee {new Date().getFullYear()}. All Rights Reserved.
          </p>
        </div>
      </div>

      <style>{`
        @keyframes outlineGlow {
          0%,
          100% {
            -webkit-text-stroke: 1px rgba(255, 255, 255, 0.12);
            filter: drop-shadow(0 0 8px rgba(255, 255, 255, 0.1));
          }
          50% {
            -webkit-text-stroke: 1px rgba(255, 255, 255, 0.2);
            filter: drop-shadow(0 0 15px rgba(255, 255, 255, 0.15));
          }
        }
      `}</style>
    </footer>
  );
};

export default Footer;
