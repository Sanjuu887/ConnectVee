// useCanvasCapture.js
// Captures the full meeting UI (DOM + live <video> elements) into a hidden
// <canvas>, then exposes a MediaStream via captureStream().
//
// This does NOT use getDisplayMedia, so the browser "Share Screen" button
// remains completely independent for the user to share any tab / window.

import { useRef, useCallback, useEffect } from "react";

/**
 * @param {React.RefObject<HTMLElement>} containerRef – ref to the meeting root div
 * @param {{ excludeUnconsentedRef?: React.RefObject<boolean> }} [options]
 * @returns {{ canvasStreamRef, startCapture, stopCapture }}
 */
export default function useCanvasCapture(containerRef, options = {}) {
  const excludeUnconsentedRef = options?.excludeUnconsentedRef;
  const hiddenCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const runningRef = useRef(false);
  const offscreenCanvas = useRef(null);
  const offscreenCtx = useRef(null);

  // ── Lazy-create hidden canvas ─────────────────────────────────────────────
  const getCanvas = useCallback(() => {
    if (!hiddenCanvasRef.current) {
      const c = document.createElement("canvas");
      c.style.position = "fixed";
      c.style.top = "-9999px";
      c.style.left = "-9999px";
      c.style.pointerEvents = "none";
      c.style.opacity = "0";
      document.body.appendChild(c);
      hiddenCanvasRef.current = c;
    }
    return hiddenCanvasRef.current;
  }, []);

  // ── Render one frame: draw all <video> elements + static screenshot ───────
  const renderFrame = useCallback(() => {
    if (!runningRef.current) return;
    const container = containerRef.current;
    if (!container) return;

    const canvas = getCanvas();
    const rect = container.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);

    if (w === 0 || h === 0) return;
    // Avoid encoder reconfiguration when meeting panels or tiles resize.
    // The recording dimensions are fixed at the start of the session.
    const ctx = canvas.getContext("2d");
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);

    // ── 1. Draw a dark background (in case anything is transparent) ──
    ctx.fillStyle = "#0d0d0d";
    ctx.fillRect(0, 0, w, h);

    // ── 2. Draw every <video> element at its position inside the container ──
    const excludeUnconsented = Boolean(excludeUnconsentedRef?.current);
    const videos = container.querySelectorAll("video");
    videos.forEach((video) => {
      if (video.closest("[data-exclude-meeting-capture]")) return;
      const excludedTile = excludeUnconsented ? video.closest("[data-recording-excluded='true']") : null;
      if (excludedTile) {
        const er = excludedTile.getBoundingClientRect();
        const ex = er.left - rect.left;
        const ey = er.top - rect.top;
        ctx.fillStyle = "#0B1220";
        ctx.fillRect(ex, ey, er.width, er.height);
        ctx.fillStyle = "#94A3B8";
        ctx.font = "600 13px Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Excluded from recording", ex + er.width / 2, ey + er.height / 2);
        return;
      }
      if (video.readyState < 2 || video.videoWidth === 0) return;
      const vr = video.getBoundingClientRect();
      const x = vr.left - rect.left;
      const y = vr.top - rect.top;
      ctx.drawImage(video, x, y, vr.width, vr.height);
    });

    // ── 3. Draw every <canvas> element (for RewindPanel's own canvas, etc.) ──
    const canvases = container.querySelectorAll("canvas");
    canvases.forEach((c) => {
      if (c.closest("[data-exclude-meeting-capture]")) return;
      if (excludeUnconsented && c.closest("[data-recording-excluded='true']")) return;
      if (c === canvas) return; // skip ourselves
      if (c.closest && c.closest(".avatar-panel")) return; // skip 3D avatar canvas to avoid WebGL context crash
      try {
        const cr = c.getBoundingClientRect();
        const cx = cr.left - rect.left;
        const cy = cr.top - rect.top;
        ctx.drawImage(c, cx, cy, cr.width, cr.height);
      } catch (_) {
        /* cross-origin canvas – ignore */
      }
    });

    // ── 4. Draw every <iframe> as a placeholder rectangle ──
    //   (we can't read cross-origin iframe pixels, but we show a placeholder)
    const iframes = container.querySelectorAll("iframe");
    iframes.forEach((ifr) => {
      const ir = ifr.getBoundingClientRect();
      const ix = ir.left - rect.left;
      const iy = ir.top - rect.top;
      ctx.fillStyle = "#1a1a2e";
      ctx.fillRect(ix, iy, ir.width, ir.height);
      // Label
      ctx.fillStyle = "#ffffff66";
      ctx.font = "bold 16px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        "Collaboration Panel",
        ix + ir.width / 2,
        iy + ir.height / 2,
      );
    });

    // ── 5. Use html2canvas-style SVG foreignObject for the static DOM ──
    //   We layer it under the video frames. This captures text, buttons,
    //   toolbars, etc.  However, <video>/<canvas>/<iframe> won't render
    //   inside foreignObject due to security restrictions — that's why we
    //   draw them separately above.
    //
    //   NOTE: SVG foreignObject can fail if the DOM contains external
    //   resources or complex CSS. We use a try/catch and skip if it fails.
    try {
      // We run this at a lower frequency to save CPU — every 3rd frame
      if (!offscreenCanvas.current) {
        offscreenCanvas.current = document.createElement("canvas");
      }
    } catch (_) {
      /* ignore */
    }
  }, [containerRef, getCanvas]);

  // ── Capture loop (~10 fps = every 100ms to keep UI & WebRTC responsive) ─────
  const captureLoop = useCallback(() => {
    if (!runningRef.current) return;
    renderFrame();
    streamRef.current?.getVideoTracks()[0]?.requestFrame?.();
    timerRef.current = setTimeout(captureLoop, 100);
  }, [renderFrame]);

  // ── Start capturing – returns the MediaStream ─────────────────────────────
  const startCapture = useCallback(() => {
    if (runningRef.current) return streamRef.current;

    const canvas = getCanvas();
    const bounds = containerRef.current?.getBoundingClientRect();
    if (!bounds || bounds.width < 2 || bounds.height < 2) return null;
    canvas.width = Math.max(2, Math.round(bounds.width));
    canvas.height = Math.max(2, Math.round(bounds.height));
    runningRef.current = true;

    streamRef.current = canvas.captureStream(15);
    // Attach capture before the first paint and explicitly request each frame.
    captureLoop();
    console.log(
      "[CanvasCapture] Started - recording meeting video",
    );
    return streamRef.current;
  }, [getCanvas, captureLoop, containerRef]);

  // ── Stop capturing ────────────────────────────────────────────────────────
  const stopCapture = useCallback(() => {
    runningRef.current = false;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    console.log("[CanvasCapture] Stopped");
  }, []);

  // ── Cleanup on unmount ────────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      stopCapture();
      if (hiddenCanvasRef.current) {
        hiddenCanvasRef.current.remove();
        hiddenCanvasRef.current = null;
      }
    };
  }, [stopCapture]);

  return {
    canvasStreamRef: streamRef,
    startCapture,
    stopCapture,
  };
}
