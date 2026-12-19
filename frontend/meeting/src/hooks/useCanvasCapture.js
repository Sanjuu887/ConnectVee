// useCanvasCapture.js
// Captures active meeting video tiles into a standard 1280x720 (16:9) <canvas>,
// dynamically laying out single participant, multi-participant grids, and screen
// sharing while preserving original aspect ratios and recording consent rules.
//
// This does NOT use getDisplayMedia, so the browser "Share Screen" button
// remains completely independent for the user to share any tab / window.

import { useRef, useCallback, useEffect } from "react";

export const CAPTURE_WIDTH = 1280;
export const CAPTURE_HEIGHT = 720;
const LAYOUT_PAD = 12;
const LAYOUT_GAP = 12;

/**
 * Fit a source rectangle (srcW x srcH) inside a destination slot without
 * stretching, distorting, or cropping.
 */
export function containFit(srcW, srcH, slot) {
  if (!srcW || !srcH || !slot?.w || !slot?.h) {
    return { x: slot?.x || 0, y: slot?.y || 0, w: 0, h: 0 };
  }
  const scale = Math.min(slot.w / srcW, slot.h / srcH);
  const w = srcW * scale;
  const h = srcH * scale;
  return {
    x: slot.x + (slot.w - w) / 2,
    y: slot.y + (slot.h - h) / 2,
    w,
    h,
  };
}

function gridSlots(count, area, gap = LAYOUT_GAP) {
  if (count <= 0) return [];
  if (count === 1) return [{ x: area.x, y: area.y, w: area.w, h: area.h }];

  let cols = 2;
  let rows = 1;
  if (count === 2) {
    cols = 2;
    rows = 1;
  } else if (count <= 4) {
    cols = 2;
    rows = 2;
  } else if (count <= 6) {
    cols = 3;
    rows = 2;
  } else if (count <= 9) {
    cols = 3;
    rows = 3;
  } else {
    cols = Math.ceil(Math.sqrt(count * (area.w / Math.max(1, area.h))));
    rows = Math.ceil(count / cols);
  }

  const slotW = (area.w - gap * (cols - 1)) / cols;
  const slotH = (area.h - gap * (rows - 1)) / rows;
  const slots = [];
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    // Center the last incomplete row cleanly
    const itemsInRow = r === rows - 1 ? count - r * cols : cols;
    const rowWidth = itemsInRow * slotW + gap * (itemsInRow - 1);
    const rowOffsetX = area.x + (area.w - rowWidth) / 2;
    slots.push({
      x: rowOffsetX + c * (slotW + gap),
      y: area.y + r * (slotH + gap),
      w: slotW,
      h: slotH,
    });
  }
  return slots;
}

/**
 * Compute non-overlapping 1280x720 slots for active recording items.
 * Each item: { kind: "video" | "excluded" | "canvas", isScreenShare?: boolean, ... }
 */
export function computeRecordingLayout(
  items,
  canvasWidth = CAPTURE_WIDTH,
  canvasHeight = CAPTURE_HEIGHT,
) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const inner = {
    x: items.length === 1 ? 0 : LAYOUT_PAD,
    y: items.length === 1 ? 0 : LAYOUT_PAD,
    w: items.length === 1 ? canvasWidth : canvasWidth - LAYOUT_PAD * 2,
    h: items.length === 1 ? canvasHeight : canvasHeight - LAYOUT_PAD * 2,
  };

  if (items.length === 1) {
    return [{ item: items[0], slot: inner }];
  }

  const screenIdx = items.findIndex((it) => it.isScreenShare);
  if (screenIdx !== -1) {
    const screenItem = items[screenIdx];
    const others = items.filter((_, idx) => idx !== screenIdx);
    const sidebarW = Math.round(inner.w * 0.24);
    const mainW = inner.w - sidebarW - LAYOUT_GAP;
    const placements = [
      { item: screenItem, slot: { x: inner.x, y: inner.y, w: mainW, h: inner.h } },
    ];
    const railX = inner.x + mainW + LAYOUT_GAP;
    const slotH = (inner.h - LAYOUT_GAP * (others.length - 1)) / others.length;
    others.forEach((other, i) => {
      placements.push({
        item: other,
        slot: {
          x: railX,
          y: inner.y + i * (slotH + LAYOUT_GAP),
          w: sidebarW,
          h: slotH,
        },
      });
    });
    return placements;
  }

  const slots = gridSlots(items.length, inner, LAYOUT_GAP);
  return items.map((item, i) => ({ item, slot: slots[i] }));
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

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

  // ── Lazy-create hidden 1280x720 canvas ────────────────────────────────────
  const getCanvas = useCallback(() => {
    if (!hiddenCanvasRef.current) {
      const c = document.createElement("canvas");
      c.width = CAPTURE_WIDTH;
      c.height = CAPTURE_HEIGHT;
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

  // ── Render one frame dynamically filling 1280x720 without distortion ──────
  const renderFrame = useCallback(() => {
    if (!runningRef.current) return;
    const container = containerRef.current;
    if (!container) return;

    const canvas = getCanvas();
    if (canvas.width !== CAPTURE_WIDTH || canvas.height !== CAPTURE_HEIGHT) {
      canvas.width = CAPTURE_WIDTH;
      canvas.height = CAPTURE_HEIGHT;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // Clean dark backdrop matching ConnectVee stage
    ctx.fillStyle = "#080D14";
    ctx.fillRect(0, 0, CAPTURE_WIDTH, CAPTURE_HEIGHT);

    // Collect active video tiles & consent-excluded placeholders (deduped)
    const excludeUnconsented = Boolean(excludeUnconsentedRef?.current);
    const seenExcluded = new Set();
    const seenVideoIds = new Set();
    const items = [];

    const videos = container.querySelectorAll("video");
    videos.forEach((video) => {
      if (video.closest("[data-exclude-meeting-capture]")) return;

      const excludedTile = excludeUnconsented
        ? video.closest("[data-recording-excluded='true']")
        : null;
      if (excludedTile) {
        if (seenExcluded.has(excludedTile)) return;
        seenExcluded.add(excludedTile);
        items.push({
          kind: "excluded",
          isScreenShare: Boolean(excludedTile.dataset?.screenShare === "true"),
        });
        return;
      }

      if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return;
      const vr = video.getBoundingClientRect();
      if (vr.width < 2 || vr.height < 2) return;

      const participantEl = video.closest("[data-participant-id]");
      const pid = participantEl?.dataset?.participantId;
      if (pid && seenVideoIds.has(pid)) return;
      if (pid) seenVideoIds.add(pid);

      const isScreenShare = Boolean(
        video.dataset?.screenShare === "true" ||
          video.closest("[data-screen-share='true']"),
      );
      items.push({
        kind: "video",
        element: video,
        width: video.videoWidth,
        height: video.videoHeight,
        isScreenShare,
      });
    });

    // If no videos are active (e.g. cameras off), fall back to non-avatar canvases
    if (items.length === 0) {
      const canvases = container.querySelectorAll("canvas");
      canvases.forEach((c) => {
        if (c === canvas) return;
        if (c.closest("[data-exclude-meeting-capture]")) return;
        if (excludeUnconsented && c.closest("[data-recording-excluded='true']")) return;
        if (c.closest && c.closest(".avatar-panel")) return;
        if (c.width < 2 || c.height < 2) return;
        items.push({ kind: "canvas", element: c, width: c.width, height: c.height });
      });
    }

    if (items.length > 0) {
      const placements = computeRecordingLayout(items, CAPTURE_WIDTH, CAPTURE_HEIGHT);
      const rounded = placements.length > 1;
      for (const { item, slot } of placements) {
        if (item.kind === "excluded") {
          ctx.save();
          if (rounded) {
            drawRoundedRect(ctx, slot.x, slot.y, slot.w, slot.h, 12);
            ctx.fillStyle = "#0B1220";
            ctx.fill();
          } else {
            ctx.fillStyle = "#0B1220";
            ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
          }
          ctx.fillStyle = "#94A3B8";
          ctx.font = "600 16px Inter, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("Excluded from recording", slot.x + slot.w / 2, slot.y + slot.h / 2);
          ctx.restore();
          continue;
        }

        const fit = containFit(item.width, item.height, slot);
        if (fit.w < 1 || fit.h < 1) continue;
        try {
          ctx.save();
          if (rounded) {
            drawRoundedRect(ctx, fit.x, fit.y, fit.w, fit.h, 10);
            ctx.clip();
          }
          ctx.drawImage(item.element, fit.x, fit.y, fit.w, fit.h);
          ctx.restore();
        } catch {
          /* cross-origin or transient frame failure – ignore */
        }
      }
      return;
    }

    // No active video/canvas at all — show clean placeholder if Collaboration iframe is open
    const hasIframe = container.querySelector("iframe");
    if (hasIframe) {
      ctx.fillStyle = "#101824";
      drawRoundedRect(ctx, 24, 24, CAPTURE_WIDTH - 48, CAPTURE_HEIGHT - 48, 18);
      ctx.fill();
      ctx.fillStyle = "#94A3B8";
      ctx.font = "600 22px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Collaboration Panel", CAPTURE_WIDTH / 2, CAPTURE_HEIGHT / 2);
    }
  }, [containerRef, getCanvas, excludeUnconsentedRef]);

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
    canvas.width = CAPTURE_WIDTH;
    canvas.height = CAPTURE_HEIGHT;
    runningRef.current = true;

    streamRef.current = canvas.captureStream(15);
    // Attach capture before the first paint and explicitly request each frame.
    captureLoop();
    console.log("[CanvasCapture] Started - recording at 1280x720 (16:9)");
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
