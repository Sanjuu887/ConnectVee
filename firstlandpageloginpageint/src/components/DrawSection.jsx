import { useEffect, useRef, useState, useCallback } from "react";
import useHandTracking from "../hooks/useHandTracking";

// ─── HAND SKELETON CONNECTIONS ───
const HAND_CONNECTIONS = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
];

const COLORS = [
  "#FFFFFF",
  "#00E5FF",
  "#2979FF",
  "#7C4DFF",
  "#FF4081",
  "#FFD600",
  "#00C853",
];

const HOVER_CLICK_MS = 3000; // 3 seconds to "click"

const DrawSection = ({ cameraOn = false, onToggleCamera }) => {
  const [colorIndex, setColorIndex] = useState(0);
  const [isVisible, setIsVisible] = useState(false);
  const [savedMessage, setSavedMessage] = useState("");

  // ─── REFS ───
  const sectionRef = useRef(null);
  const contentRef = useRef(null); // wrapper for coordinate mapping
  const drawCanvasRef = useRef(null);
  const handOverlayRef = useRef(null);

  // Drawing
  const strokesRef = useRef([]);
  const currentPointsRef = useRef([]);
  const wasDrawingRef = useRef(false);
  const lastDrawPointRef = useRef(null);
  const colorIndexRef = useRef(0);

  // Cursor & hover-click (DOM-manipulated for perf)
  const cursorRef = useRef(null);
  const progressCircleRef = useRef(null);
  const hoverTargetIdRef = useRef(null);
  const hoverStartTimeRef = useRef(0);

  // Button element refs for hit-testing
  const buttonElRefs = useRef({});
  const colorElRefs = useRef([]);

  // Callback ref pattern (avoids stale closures)
  const onHandResultsRef = useRef(null);

  // Sound
  const soundsRef = useRef({});

  // Keep colorIndexRef in sync
  useEffect(() => {
    colorIndexRef.current = colorIndex;
  }, [colorIndex]);

  // ─── SOUND SYSTEM ───
  useEffect(() => {
    soundsRef.current = {
      draw: new Audio("/sounds/tap.mp3"),
      color: new Audio("/sounds/click.mp3"),
      success: new Audio("/sounds/chime.mp3"),
    };
  }, []);

  const playSound = (name) => {
    const s = soundsRef.current[name];
    if (!s) return;
    s.currentTime = 0;
    s.volume = 0.3;
    s.play().catch(() => {});
  };

  // ─── INTERSECTION OBSERVER ───
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) =>
        setIsVisible(entry.isIntersecting && entry.intersectionRatio > 0.3),
      { threshold: 0.3 },
    );
    if (sectionRef.current) observer.observe(sectionRef.current);
    return () => observer.disconnect();
  }, []);

  // ─── CLEAR HAND OVERLAY WHEN CAMERA TURNS OFF ───
  useEffect(() => {
    if (!cameraOn) {
      // Clear the hand overlay canvas
      const handCanvas = handOverlayRef.current;
      if (handCanvas) {
        const ctx = handCanvas.getContext("2d");
        ctx.clearRect(0, 0, handCanvas.width, handCanvas.height);
      }
      // Hide cursor
      hideCursor();
    }
  }, [cameraOn]);

  // ═══════════════════════════════════════════
  // ─── DRAWING HELPERS ───
  // ═══════════════════════════════════════════

  // Smooth curve (used when redrawing all strokes on undo)
  const drawSmoothLine = (ctx, points, color) => {
    if (points.length < 2) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    if (points.length === 2) {
      ctx.lineTo(points[1].x, points[1].y);
    } else {
      for (let i = 1; i < points.length - 1; i++) {
        const xc = (points[i].x + points[i + 1].x) / 2;
        const yc = (points[i].y + points[i + 1].y) / 2;
        ctx.quadraticCurveTo(points[i].x, points[i].y, xc, yc);
      }
      ctx.lineTo(points[points.length - 1].x, points[points.length - 1].y);
    }
    ctx.stroke();
  };

  // Incremental segment drawing (called every frame while drawing)
  const drawNewSegments = (fromIndex) => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const pts = currentPointsRef.current;
    if (pts.length < 2 || fromIndex < 1) return;
    ctx.strokeStyle = COLORS[colorIndexRef.current];
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(pts[fromIndex - 1].x, pts[fromIndex - 1].y);
    for (let i = fromIndex; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
  };

  const saveCurrentStroke = () => {
    if (currentPointsRef.current.length > 1) {
      strokesRef.current.push({
        color: COLORS[colorIndexRef.current],
        points: [...currentPointsRef.current],
      });
    }
    currentPointsRef.current = [];
    lastDrawPointRef.current = null;
  };

  const redrawAllStrokes = () => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    strokesRef.current.forEach((s) => drawSmoothLine(ctx, s.points, s.color));
  };

  const undoLastStroke = () => {
    strokesRef.current.pop();
    redrawAllStrokes();
    playSound("color");
  };

  const clearCanvas = () => {
    strokesRef.current = [];
    const canvas = drawCanvasRef.current;
    if (canvas)
      canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    playSound("color");
  };

  const saveCanvasImage = () => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const temp = document.createElement("canvas");
    temp.width = canvas.width;
    temp.height = canvas.height;
    const tCtx = temp.getContext("2d");
    tCtx.fillStyle = "#0a0a0f";
    tCtx.fillRect(0, 0, temp.width, temp.height);
    tCtx.drawImage(canvas, 0, 0);
    const link = document.createElement("a");
    link.download = "connectvee-drawing.png";
    link.href = temp.toDataURL("image/png");
    link.click();
    playSound("success");
    setSavedMessage("Drawing saved!");
    setTimeout(() => setSavedMessage(""), 2500);
  };

  // ═══════════════════════════════════════════
  // ─── HOVER-CLICK SYSTEM ───
  // ═══════════════════════════════════════════

  const clearAllHighlights = () => {
    colorElRefs.current.forEach((el) => {
      if (el) {
        el.style.outline = "";
        el.style.outlineOffset = "";
      }
    });
    Object.values(buttonElRefs.current).forEach((el) => {
      if (el) {
        el.style.outline = "";
        el.style.outlineOffset = "";
      }
    });
  };

  const hideCursor = () => {
    if (cursorRef.current) cursorRef.current.style.display = "none";
    if (progressCircleRef.current)
      progressCircleRef.current.style.display = "none";
    if (hoverTargetIdRef.current) {
      clearAllHighlights();
      hoverTargetIdRef.current = null;
      hoverStartTimeRef.current = 0;
    }
  };

  const processHover = (screenX, screenY) => {
    const cursor = cursorRef.current;
    const prog = progressCircleRef.current;
    if (!cursor) return;

    // Position cursor
    cursor.style.left = `${screenX}px`;
    cursor.style.top = `${screenY}px`;
    cursor.style.display = "block";

    // Build list of interactive targets
    const targets = [];
    colorElRefs.current.forEach((el, i) => {
      if (el) targets.push({ id: `color-${i}`, el });
    });
    Object.entries(buttonElRefs.current).forEach(([key, el]) => {
      if (el) targets.push({ id: key, el });
    });

    // Hit-test with generous padding
    let hit = null;
    for (const t of targets) {
      const r = t.el.getBoundingClientRect();
      const pad = 18;
      if (
        screenX >= r.left - pad &&
        screenX <= r.right + pad &&
        screenY >= r.top - pad &&
        screenY <= r.bottom + pad
      ) {
        hit = t;
        break;
      }
    }

    const now = Date.now();
    const dot = cursor.querySelector(".cursor-dot");

    if (hit) {
      if (hoverTargetIdRef.current !== hit.id) {
        // Switched to a new target — reset
        clearAllHighlights();
        hoverTargetIdRef.current = hit.id;
        hoverStartTimeRef.current = now;
        hit.el.style.outline = "2px solid rgba(0,229,255,0.6)";
        hit.el.style.outlineOffset = "4px";
      }

      const elapsed = now - hoverStartTimeRef.current;
      const progress = Math.min(elapsed / HOVER_CLICK_MS, 1);

      // Progress ring
      if (prog) {
        const circ = 2 * Math.PI * 18; // r=18
        prog.style.strokeDasharray = `${progress * circ} ${circ}`;
        prog.style.display = "";
      }
      if (dot) dot.style.transform = `scale(${1 + progress * 0.5})`;

      // ── 3-second dwell reached → trigger click ──
      if (progress >= 1) {
        const tid = hit.id;
        if (tid.startsWith("color-")) {
          setColorIndex(parseInt(tid.split("-")[1]));
          playSound("color");
        } else if (tid === "undo") undoLastStroke();
        else if (tid === "clear") clearCanvas();
        else if (tid === "save") saveCanvasImage();

        // Reset
        hoverTargetIdRef.current = null;
        hoverStartTimeRef.current = 0;
        clearAllHighlights();
        if (prog) prog.style.display = "none";
        if (dot) dot.style.transform = "scale(1)";
      }
    } else {
      // Nothing hovered
      if (hoverTargetIdRef.current) {
        clearAllHighlights();
        hoverTargetIdRef.current = null;
        hoverStartTimeRef.current = 0;
      }
      if (prog) prog.style.display = "none";
      if (dot) dot.style.transform = "scale(1)";
    }
  };

  // ═══════════════════════════════════════════
  // ─── HAND RESULTS (ref-pattern callback) ──
  // ═══════════════════════════════════════════

  // This is re-assigned every render so it always has fresh closures
  onHandResultsRef.current = (results) => {
    const handCanvas = handOverlayRef.current;
    const drawCanvas = drawCanvasRef.current;
    const content = contentRef.current;
    if (!handCanvas || !drawCanvas || !content) return;

    const hCtx = handCanvas.getContext("2d");
    hCtx.clearRect(0, 0, handCanvas.width, handCanvas.height);

    // No hand detected
    if (
      !results.multiHandLandmarks ||
      results.multiHandLandmarks.length === 0
    ) {
      if (wasDrawingRef.current) {
        saveCurrentStroke();
        wasDrawingRef.current = false;
      }
      hideCursor();
      return;
    }

    const landmarks = results.multiHandLandmarks[0];
    const w = handCanvas.width;
    const h = handCanvas.height;

    // ── Draw hand skeleton ──
    hCtx.strokeStyle = "rgba(180,210,255,0.4)";
    hCtx.lineWidth = 1;
    hCtx.shadowBlur = 6;
    hCtx.shadowColor = "#9ecbff";
    HAND_CONNECTIONS.forEach(([a, b]) => {
      hCtx.beginPath();
      hCtx.moveTo(landmarks[a].x * w, landmarks[a].y * h);
      hCtx.lineTo(landmarks[b].x * w, landmarks[b].y * h);
      hCtx.stroke();
    });
    hCtx.fillStyle = "rgba(200,220,255,0.7)";
    landmarks.forEach((pt) => {
      hCtx.beginPath();
      hCtx.arc(pt.x * w, pt.y * h, 3, 0, Math.PI * 2);
      hCtx.fill();
    });
    hCtx.shadowBlur = 0;

    // ── Coordinates ──
    const indexTip = landmarks[8];
    const middleTip = landmarks[12];
    const ringTip = landmarks[16];
    const pinkyTip = landmarks[20];

    const dW = drawCanvas.width;
    const dH = drawCanvas.height;
    const drawX = indexTip.x * dW;
    const drawY = indexTip.y * dH;

    // Screen coords (mirrored) for cursor
    const cRect = content.getBoundingClientRect();
    const screenX = cRect.left + (1 - indexTip.x) * cRect.width;
    const screenY = cRect.top + indexTip.y * cRect.height;

    // ── Index-finger-only detection (index up, others folded) ──
    const indexUp = indexTip.y < landmarks[6].y;
    const middleDown = middleTip.y > landmarks[10].y;
    const ringDown = ringTip.y > landmarks[14].y;
    const pinkyDown = pinkyTip.y > landmarks[18].y;
    const isDrawing = indexUp && middleDown && ringDown && pinkyDown;

    if (isDrawing) {
      hideCursor();

      if (!wasDrawingRef.current) {
        // Start new stroke
        playSound("draw");
        currentPointsRef.current = [{ x: drawX, y: drawY }];
        lastDrawPointRef.current = { x: drawX, y: drawY };
      } else {
        // Continue stroke — interpolate to fill gaps
        const last = lastDrawPointRef.current;
        if (last) {
          const dist = Math.hypot(drawX - last.x, drawY - last.y);
          if (dist > 1) {
            const prevLen = currentPointsRef.current.length;
            if (dist > 5) {
              const steps = Math.ceil(dist / 3);
              for (let i = 1; i <= steps; i++) {
                const t = i / steps;
                currentPointsRef.current.push({
                  x: last.x + (drawX - last.x) * t,
                  y: last.y + (drawY - last.y) * t,
                });
              }
            } else {
              currentPointsRef.current.push({ x: drawX, y: drawY });
            }
            lastDrawPointRef.current = { x: drawX, y: drawY };
            drawNewSegments(prevLen);
          }
        }
      }

      // Glow dot at fingertip
      hCtx.beginPath();
      hCtx.arc(indexTip.x * w, indexTip.y * h, 8, 0, Math.PI * 2);
      hCtx.fillStyle = `${COLORS[colorIndexRef.current]}60`;
      hCtx.shadowBlur = 20;
      hCtx.shadowColor = COLORS[colorIndexRef.current];
      hCtx.fill();
      hCtx.shadowBlur = 0;
    } else {
      if (wasDrawingRef.current) saveCurrentStroke();
      // Cursor mode — hover-click on buttons
      processHover(screenX, screenY);
    }

    wasDrawingRef.current = isDrawing;
  };

  // Stable wrapper passed to the hook (never changes)
  const stableCallback = useCallback((results) => {
    onHandResultsRef.current?.(results);
  }, []);

  const videoRef = useHandTracking(stableCallback, isVisible && cameraOn);

  // ═══════════════════════════════════════════
  // ─── RENDER ───
  // ═══════════════════════════════════════════

  return (
    <section
      ref={sectionRef}
      id="draw-section"
      className="relative bg-black py-20 min-h-screen flex flex-col items-center justify-center"
    >
      {/* ─── FLOATING CURSOR ─── */}
      <div
        ref={cursorRef}
        className="fixed z-50 pointer-events-none"
        style={{ display: "none", transform: "translate(-50%, -50%)" }}
      >
        <div
          className="cursor-dot w-5 h-5 rounded-full transition-transform duration-150"
          style={{
            background: "rgba(0,229,255,0.7)",
            boxShadow:
              "0 0 15px rgba(0,229,255,0.5), 0 0 30px rgba(0,229,255,0.2)",
          }}
        />
        <svg
          className="absolute"
          style={{ top: "-10px", left: "-10px", width: "40px", height: "40px" }}
          viewBox="0 0 40 40"
        >
          <circle
            cx="20"
            cy="20"
            r="18"
            fill="none"
            stroke="rgba(255,255,255,0.15)"
            strokeWidth="2"
          />
          <circle
            ref={progressCircleRef}
            cx="20"
            cy="20"
            r="18"
            fill="none"
            stroke="#00E5FF"
            strokeWidth="3"
            strokeDasharray="0 113"
            strokeLinecap="round"
            transform="rotate(-90 20 20)"
            style={{
              display: "none",
              transition: "stroke-dasharray 0.1s linear",
            }}
          />
        </svg>
      </div>

      {/* ─── CONTENT WRAPPER (coordinate-mapping target) ─── */}
      <div ref={contentRef} className="flex flex-col items-center w-full">
        {/* Title */}
        <h2
          className="text-4xl md:text-6xl lg:text-7xl text-center leading-[0.95] mb-2"
          style={{
            fontFamily: '"Inter", "Helvetica Neue", sans-serif',
            fontWeight: 700,
            letterSpacing: "-0.08em",
            background: "linear-gradient(180deg, #F5F7FA 0%, #C9D1D9 100%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
            filter:
              "drop-shadow(0 4px 25px rgba(0, 0, 0, 0.4)) drop-shadow(0 0 80px rgba(150, 180, 220, 0.15))",
          }}
        >
          DRAW WITH YOUR HANDS
        </h2>
        <p
          className="text-white/40 text-sm md:text-base mb-8 text-center whitespace-nowrap"
          style={{ fontFamily: '"Inter", sans-serif' }}
        >
          INDEX FINGER ONLY TO DRAW · POINT AT BUTTONS FOR 3S TO SELECT
        </p>

        {/* ─── CAMERA TOGGLE + DRAWING AREA + PALETTE ─── */}
        <div
          className="flex items-start gap-4"
          style={{ width: "min(95vw, 1160px)" }}
        >
          {/* ─── CAMERA TOGGLE (LEFT) ─── */}
          <div className="flex flex-col items-center gap-2 pt-4">
            <button
              onClick={onToggleCamera}
              className="relative flex items-center gap-2 px-3 py-2 rounded-xl transition-all duration-300 group"
              style={{
                background: cameraOn
                  ? "rgba(0,200,83,0.08)"
                  : "rgba(255,255,255,0.04)",
                border: cameraOn
                  ? "1px solid rgba(0,200,83,0.2)"
                  : "1px solid rgba(255,255,255,0.08)",
              }}
              title={cameraOn ? "Turn off camera" : "Turn on camera"}
            >
              {/* Status light */}
              <span
                className="block w-2.5 h-2.5 rounded-full transition-all duration-300"
                style={{
                  backgroundColor: cameraOn ? "#00C853" : "#FF1744",
                  boxShadow: cameraOn
                    ? "0 0 8px rgba(0,200,83,0.6)"
                    : "0 0 8px rgba(255,23,68,0.4)",
                }}
              />
              <span
                className="text-xs font-medium transition-colors duration-300"
                style={{
                  color: cameraOn
                    ? "rgba(0,200,83,0.9)"
                    : "rgba(255,255,255,0.5)",
                  fontFamily: '"Inter", sans-serif',
                }}
              >
                {cameraOn ? "ON" : "OFF"}
              </span>
            </button>
            {!cameraOn && (
              <p
                className="text-xs text-center max-w-[60px] leading-tight"
                style={{
                  color: "#00B4D8",
                  fontFamily: '"Inter", sans-serif',
                  animation: "subtlePulse 2s ease-in-out infinite",
                }}
              >
                Turn on
              </p>
            )}
          </div>

          {/* Drawing canvas container with rotating shine border */}
          <div className="relative flex-1" style={{ aspectRatio: "16/7" }}>
            {/* Animated futuristic border */}
            <div className="absolute -inset-[2px] rounded-3xl z-0 pointer-events-none">
              <div className="absolute inset-0 rounded-3xl border-mask">
                <div className="absolute inset-0 rounded-3xl border-glow" />
              </div>
            </div>
            {/* Inner container */}
            <div
              className="absolute inset-[1px] rounded-3xl overflow-hidden z-10"
              style={{
                background: "rgba(10,10,15,0.95)",
                backdropFilter: "blur(20px)",
                boxShadow:
                  "inset 0 0 30px rgba(0,0,0,0.5), 0 20px 60px rgba(0,0,0,0.4)",
              }}
            >
              {/* Inner holographic glow ring */}
              <div
                className="absolute inset-0 rounded-3xl pointer-events-none z-20"
                style={{
                  boxShadow:
                    "0 0 25px rgba(0,229,255,0.15), 0 0 60px rgba(124,77,255,0.1) inset",
                }}
              />
              {/* Top highlight line */}
              <div
                className="absolute top-0 left-0 right-0 h-px z-10"
                style={{
                  background:
                    "linear-gradient(90deg, transparent, rgba(255,255,255,0.2) 50%, transparent)",
                }}
              />

              {/* Drawing canvas (persistent strokes) */}
              <canvas
                ref={drawCanvasRef}
                width={1100}
                height={480}
                className="absolute inset-0 w-full h-full"
                style={{ transform: "scaleX(-1)" }}
              />

              {/* Hand overlay canvas */}
              <canvas
                ref={handOverlayRef}
                width={1100}
                height={480}
                className="absolute inset-0 w-full h-full"
                style={{ transform: "scaleX(-1)" }}
              />

              {/* Saved message toast */}
              {savedMessage && (
                <div
                  className="absolute top-4 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full text-sm text-white/80 z-20"
                  style={{
                    background: "rgba(0,200,83,0.2)",
                    border: "1px solid rgba(0,200,83,0.3)",
                    animation: "dssFadeInUp 0.4s ease-out",
                  }}
                >
                  {savedMessage}
                </div>
              )}
            </div>
          </div>

          {/* ─── COLOR PALETTE (RIGHT SIDE) ─── */}
          <div className="flex flex-col items-center gap-3 pt-4">
            {COLORS.map((c, i) => (
              <button
                key={c}
                ref={(el) => (colorElRefs.current[i] = el)}
                onClick={() => {
                  setColorIndex(i);
                  playSound("color");
                }}
                className="w-8 h-8 md:w-10 md:h-10 rounded-full transition-all duration-300"
                style={{
                  backgroundColor: c,
                  border:
                    i === colorIndex
                      ? `3px solid ${c}`
                      : "2px solid rgba(255,255,255,0.2)",
                  boxShadow:
                    i === colorIndex
                      ? `0 0 20px ${c}50, 0 0 40px ${c}20`
                      : "none",
                  transform: i === colorIndex ? "scale(1.2)" : "scale(1)",
                }}
              />
            ))}
          </div>
        </div>

        {/* ─── ACTION BUTTONS (BELOW CANVAS) ─── */}
        <div className="flex gap-3 mt-5">
          <button
            ref={(el) => (buttonElRefs.current.undo = el)}
            onClick={undoLastStroke}
            className="px-5 py-2.5 rounded-xl text-sm text-white/70 hover:text-white transition-colors"
            style={{
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.1)",
              fontFamily: '"Inter", sans-serif',
            }}
          >
            ↩ Undo
          </button>
          <button
            ref={(el) => (buttonElRefs.current.clear = el)}
            onClick={clearCanvas}
            className="px-5 py-2.5 rounded-xl text-sm text-white/70 hover:text-white transition-colors"
            style={{
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.1)",
              fontFamily: '"Inter", sans-serif',
            }}
          >
            ✕ Clear
          </button>
          <button
            ref={(el) => (buttonElRefs.current.save = el)}
            onClick={saveCanvasImage}
            className="px-5 py-2.5 rounded-xl text-sm text-white/70 hover:text-white transition-colors"
            style={{
              background: "rgba(0,229,255,0.08)",
              border: "1px solid rgba(0,229,255,0.2)",
              fontFamily: '"Inter", sans-serif',
            }}
          >
            💾 Save
          </button>
        </div>

        {/* ─── HINTS ─── */}
        <div
          className="mt-4 flex gap-6 text-white/25 text-xs"
          style={{ fontFamily: '"Inter", sans-serif' }}
        >
          <span>☝️ Index finger to draw</span>
          <span>👆 Point at button 3s → click</span>
        </div>
      </div>

      <style>{`
        @keyframes dssFadeInUp {
          0% { transform: translate(-50%, 10px); opacity: 0; }
          100% { transform: translate(-50%, 0); opacity: 1; }
        }
        @keyframes subtlePulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        @keyframes rotateGradient {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        
        /* Mask that keeps ONLY the border visible */
        .border-mask {
          padding: 2px;
          -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
          -webkit-mask-composite: xor;
                  mask-composite: exclude;
        }
        
        /* The animated energy gradient */
        .border-glow {
          width: 100%;
          height: 100%;
          border-radius: inherit;
          background: conic-gradient(
            from 0deg,
            transparent 0deg,
            #00E5FF 90deg,
            #7C4DFF 180deg,
            #FF4081 270deg,
            #00E5FF 360deg
          );
          animation: rotateGradient 8s linear infinite;
          will-change: transform;
          transform: translateZ(0);
        }
      `}</style>
    </section>
  );
};

export default DrawSection;
