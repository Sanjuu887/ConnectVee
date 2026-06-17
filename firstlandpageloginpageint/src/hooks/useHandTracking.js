import { useEffect, useRef } from "react";

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.crossOrigin = "anonymous";
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

// ══════════════════════════════════════════════════════
// Singleton – one MediaPipe Hands + Camera shared by
// every component that calls useHandTracking().
// ══════════════════════════════════════════════════════
let sHands = null;
let sCamera = null;
let sVideo = null;
let sInitializing = false;
let sInitialized = false;
let sCameraRunning = false;
const sSubscribers = new Map();
let sNextId = 0;

function broadcast(results) {
  sSubscribers.forEach((sub) => {
    if (sub.enabled) {
      try {
        sub.callback(results);
      } catch (e) {
        console.error("Hand tracking callback error:", e);
      }
    }
  });
}

function syncCamera() {
  if (!sInitialized || !sCamera) return;
  const anyEnabled = [...sSubscribers.values()].some((s) => s.enabled);
  if (anyEnabled && !sCameraRunning) {
    sCamera.start();
    sCameraRunning = true;
  } else if (!anyEnabled && sCameraRunning) {
    sCamera.stop();
    sCameraRunning = false;
  }
}

async function initSingleton() {
  if (sInitialized || sInitializing) return;
  sInitializing = true;

  try {
    await loadScript("https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js");
    await loadScript(
      "https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js",
    );

    // Shared hidden video element
    sVideo = document.createElement("video");
    sVideo.setAttribute("playsinline", "");
    sVideo.muted = true;
    sVideo.autoplay = true;
    sVideo.style.cssText =
      "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;z-index:-1;";
    document.body.appendChild(sVideo);

    sHands = new window.Hands({
      locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    sHands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.7,
    });

    sHands.onResults(broadcast);

    sCamera = new window.Camera(sVideo, {
      onFrame: async () => {
        if (sHands && sVideo) {
          await sHands.send({ image: sVideo });
        }
      },
      width: 640,
      height: 480,
    });

    sInitialized = true;
    sInitializing = false;
    syncCamera();
  } catch (err) {
    console.error("MediaPipe failed to load:", err);
    sInitializing = false;
  }
}

export default function useHandTracking(onResults, enabled = true) {
  const idRef = useRef(null);
  const cbRef = useRef(onResults);
  cbRef.current = onResults;

  // Register / unregister
  useEffect(() => {
    const id = ++sNextId;
    idRef.current = id;
    sSubscribers.set(id, {
      callback: (r) => cbRef.current(r),
      enabled,
    });
    initSingleton();
    return () => {
      sSubscribers.delete(id);
      syncCamera();
      // Tear down when last subscriber leaves
      if (sSubscribers.size === 0 && sInitialized) {
        if (sCamera) {
          sCamera.stop();
          sCameraRunning = false;
        }
        if (sHands) sHands.close();
        if (sVideo?.parentNode) sVideo.parentNode.removeChild(sVideo);
        sCamera = null;
        sHands = null;
        sVideo = null;
        sInitialized = false;
        sInitializing = false;
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync enabled state
  useEffect(() => {
    const id = idRef.current;
    if (id != null && sSubscribers.has(id)) {
      sSubscribers.get(id).enabled = enabled;
      syncCamera();
    }
  }, [enabled]);

  // Components no longer need their own <video> element.
  // Return a dummy ref for backward compatibility.
  return useRef(null);
}
