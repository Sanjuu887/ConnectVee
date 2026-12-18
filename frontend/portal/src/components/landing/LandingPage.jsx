import { useCallback, useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useTheme } from "../../context/ThemeContext";
import "../../styles/landing.css";

import CinematicNavbar from "./CinematicNavbar";
import CinematicHero from "./CinematicHero";
import AboutSection from "./AboutSection";
import CapabilitiesSection from "./CapabilitiesSection";
import HowItWorksSection from "./HowItWorksSection";
import SignatureLayersSection from "./SignatureLayersSection";
import HorizontalShowcaseSection from "./HorizontalShowcaseSection";
import FaqSection from "./FaqSection";
import DevelopedBySection from "./DevelopedBySection";
import ContactBand from "./ContactBand";
import BrandTransitionSection from "./BrandTransitionSection";
import CinematicFooter from "./CinematicFooter";

gsap.registerPlugin(ScrollTrigger);

export default function LandingPage({ introStage = "done" }) {
  const { theme } = useTheme();
  const lenisRef = useRef(null);
  const [contactOpen, setContactOpen] = useState(
    () =>
      typeof window !== "undefined" &&
      (window.location.hash === "#feedback" || window.location.hash === "#contact")
  );

  useEffect(() => {
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    if (reducedMotion) {
      ScrollTrigger.refresh();
      return;
    }

    const lenis = new Lenis({
      duration: 1.25,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.78,
      touchMultiplier: 1.0,
    });
    lenisRef.current = lenis;

    const onLenisScrollTo = (event) => {
      const top = event?.detail?.top;
      if (typeof top !== "number") return;
      lenis.scrollTo(top, { duration: event?.detail?.duration ?? 0.85 });
    };
    window.addEventListener("cv-lenis-scroll-to", onLenisScrollTo);

    lenis.on("scroll", ScrollTrigger.update);

    const tick = (time) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    // Handle initial hash navigation
    if (window.location.hash && window.location.hash !== "#feedback" && window.location.hash !== "#contact") {
      const target = document.querySelector(window.location.hash);
      if (target) {
        setTimeout(() => {
          lenis.scrollTo(target, { offset: -72, duration: 0.9 });
        }, 120);
      }
    }

    const onResize = () => ScrollTrigger.refresh();
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("cv-lenis-scroll-to", onLenisScrollTo);
      window.removeEventListener("resize", onResize);
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
      ScrollTrigger.getAll().forEach((st) => st.kill());
    };
  }, []);

  const handleAnchorClick = useCallback((e, href) => {
    if (!href || !href.startsWith("#")) return;
    if (href === "#contact" || href === "#feedback") {
      e.preventDefault();
      setContactOpen(true);
      return;
    }
    const target = document.querySelector(href);
    if (!target) return;
    e.preventDefault();

    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, {
        offset: href === "#hero" || href === "#platform" ? 0 : -84,
      });
    } else {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  return (
    <div data-theme={theme} className="cv-landing min-h-screen">
      <CinematicNavbar onAnchorClick={handleAnchorClick} />
      <main>
        <CinematicHero introStage={introStage} onAnchorClick={handleAnchorClick} />
        <AboutSection />
        <CapabilitiesSection />
        <HowItWorksSection />
        <SignatureLayersSection />
        <HorizontalShowcaseSection />
        <FaqSection />
        <DevelopedBySection />
        <BrandTransitionSection />
      </main>
      <CinematicFooter
        onAnchorClick={handleAnchorClick}
        onOpenContact={() => setContactOpen(true)}
      />
      <ContactBand open={contactOpen} onClose={() => setContactOpen(false)} />
    </div>
  );
}
