import { useEffect, useRef, useCallback } from "react";
import useHandTracking from "../hooks/useHandTracking";

/**
 * Global 2-finger scroll controller.
 * Show index + middle fingers (others folded) and move hand:
 *   - Hand moves DOWN in camera → page scrolls DOWN
 *   - Hand moves UP in camera → page scrolls UP
 * Continuously scrolls while gesture is held.
 */
const HandScroll = () => {
  const wristYHistoryRef = useRef([]);
  const lastScrollTimeRef = useRef(0);
  const onResultsRef = useRef(null);
  const indicatorRef = useRef(null);
  const arrowRef = useRef(null);
  const hideTimerRef = useRef(null);

  const showIndicator = (direction) => {
    const el = indicatorRef.current;
    const arrow = arrowRef.current;
    if (!el || !arrow) return;
    el.style.opacity = "1";
    arrow.textContent = direction === "down" ? "↓" : "↑";
    arrow.style.animation =
      direction === "down"
        ? "scrollArrowDown 0.6s ease-in-out infinite"
        : "scrollArrowUp 0.6s ease-in-out infinite";
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      if (el) el.style.opacity = "0";
    }, 600);
  };

  onResultsRef.current = (results) => {
    if (
      !results.multiHandLandmarks ||
      results.multiHandLandmarks.length === 0
    ) {
      wristYHistoryRef.current = [];
      return;
    }

    const landmarks = results.multiHandLandmarks[0];

    // Detect 2 fingers only (index + middle up, ring + pinky down)
    const indexUp = landmarks[8].y < landmarks[6].y;
    const middleUp = landmarks[12].y < landmarks[10].y;
    const ringDown = landmarks[16].y > landmarks[14].y;
    const pinkyDown = landmarks[20].y > landmarks[18].y;
    const twoFingersOnly = indexUp && middleUp && ringDown && pinkyDown;

    if (!twoFingersOnly) {
      wristYHistoryRef.current = [];
      return;
    }

    const wristY = landmarks[0].y;
    wristYHistoryRef.current.push(wristY);
    if (wristYHistoryRef.current.length > 12) wristYHistoryRef.current.shift();

    if (wristYHistoryRef.current.length < 5) return;

    const now = Date.now();
    if (now - lastScrollTimeRef.current < 80) return; // throttle

    const start = wristYHistoryRef.current[0];
    const end = wristYHistoryRef.current[wristYHistoryRef.current.length - 1];
    const delta = end - start;

    // Moving hand down in camera (y increases) → scroll page down
    if (delta > 0.04) {
      const speed = Math.min(Math.abs(delta) * 400, 120);
      window.scrollBy({ top: speed, behavior: "auto" });
      lastScrollTimeRef.current = now;
      showIndicator("down");
      // Keep only recent for continuous tracking
      wristYHistoryRef.current = wristYHistoryRef.current.slice(-3);
    }
    // Moving hand up in camera (y decreases) → scroll page up
    else if (delta < -0.04) {
      const speed = Math.min(Math.abs(delta) * 400, 120);
      window.scrollBy({ top: -speed, behavior: "auto" });
      lastScrollTimeRef.current = now;
      showIndicator("up");
      wristYHistoryRef.current = wristYHistoryRef.current.slice(-3);
    }
  };

  const stableCallback = useCallback((results) => {
    onResultsRef.current?.(results);
  }, []);

  useHandTracking(stableCallback, true);

  return (
    <>
      {/* Scroll direction indicator */}
      <div
        ref={indicatorRef}
        className="fixed bottom-8 right-8 z-[100] pointer-events-none transition-opacity duration-300"
        style={{ opacity: 0 }}
      >
        <div
          className="w-12 h-12 rounded-full flex items-center justify-center"
          style={{
            background: "rgba(0,229,255,0.15)",
            border: "1px solid rgba(0,229,255,0.3)",
            backdropFilter: "blur(10px)",
          }}
        >
          <span ref={arrowRef} className="text-xl text-cyan-400 font-bold">
            ↓
          </span>
        </div>
      </div>

      <style>{`
        @keyframes scrollArrowDown {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(4px); }
        }
        @keyframes scrollArrowUp {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-4px); }
        }
      `}</style>
    </>
  );
};

export default HandScroll;
