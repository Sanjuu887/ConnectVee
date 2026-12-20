// Subtle original Web Audio API startup sound for the Landing Page SplashScreen.
// Zero external audio assets, respects reduced-motion and sound preferences,
// waits for a running AudioContext before scheduling, and supports clean user-gesture unlock
// when browsers block autoplay.

export const INTRO_SOUND_KEY = "connectvee_intro_sound";
export const DEFAULT_SPLASH_HOLD_MS = 4350;

export function isIntroSoundEnabled(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  try {
    return storage?.getItem(INTRO_SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setIntroSoundEnabled(enabled, storage = typeof localStorage !== "undefined" ? localStorage : null) {
  try {
    storage?.setItem(INTRO_SOUND_KEY, enabled ? "on" : "off");
  } catch {
    // Ignore storage restrictions
  }
}

export function shouldPlayIntroSound({
  enabled = true,
  reducedMotion = false,
  hasAudioContext = false,
} = {}) {
  return Boolean(enabled && !reducedMotion && hasAudioContext);
}

/**
 * Pure schedule generator synchronizing the subtle intro cues to the splash hold phase.
 * 1) Opening soft rise as logo begins turning
 * 2) Mid-rotation harmonic swell near 180deg depth pass
 * 3) Gentle airy resolve chime just before handoff fade begins
 */
export function computeIntroSoundSchedule(holdMs = DEFAULT_SPLASH_HOLD_MS) {
  const holdSec = Math.max(2.0, Number(holdMs) / 1000);
  const scale = holdSec / 4.35;
  return {
    totalCloseMs: Math.round((holdSec + 0.55) * 1000),
    cues: [
      {
        kind: "sweep",
        startOffsetSec: 0.12 * scale,
        peakGain: 0.145,
        baseFreq: 210,
        peakFreq: 352,
        endFreq: 264,
        durationSec: 1.15 * scale,
      },
      {
        kind: "sweep",
        startOffsetSec: 1.38 * scale,
        peakGain: 0.16,
        baseFreq: 246,
        peakFreq: 440,
        endFreq: 330,
        durationSec: 1.35 * scale,
      },
      {
        kind: "resolve",
        startOffsetSec: 2.95 * scale,
        peakGain: 0.11,
        baseFreq: 330,
        peakFreq: 528,
        endFreq: 495,
        durationSec: 1.25 * scale,
      },
    ],
  };
}

/**
 * Play the synchronized subtle ConnectVee intro sound sequence.
 * Reports state via onStateChange("playing" | "blocked" | "skipped" | "stopped").
 * Returns a cleanup function that stops oscillators and closes the AudioContext immediately.
 */
export function playConnectVeeIntroSound({
  holdMs = DEFAULT_SPLASH_HOLD_MS,
  fromUserGesture = false,
  onStateChange = null,
} = {}) {
  if (typeof window === "undefined") return () => {};

  const reducedMotion = Boolean(
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
  );
  const AudioCtx = window.AudioContext || window.webkitAudioContext;

  if (
    !shouldPlayIntroSound({
      enabled: isIntroSoundEnabled(),
      reducedMotion,
      hasAudioContext: Boolean(AudioCtx),
    })
  ) {
    onStateChange?.("skipped");
    return () => {};
  }

  let ctx = null;
  let closed = false;
  let scheduled = false;
  let autoCloseTimer = 0;

  const stopAll = () => {
    if (closed) return;
    closed = true;
    if (autoCloseTimer) {
      window.clearTimeout(autoCloseTimer);
      autoCloseTimer = 0;
    }
    if (ctx && ctx.state !== "closed") {
      void ctx.close().catch(() => {});
    }
    ctx = null;
  };

  const scheduleCue = (activeCtx, destinationNode, cue) => {
    const t0 = activeCtx.currentTime + cue.startOffsetSec;
    const tPeak = t0 + cue.durationSec * (cue.kind === "resolve" ? 0.24 : 0.4);
    const tEnd = t0 + cue.durationSec;

    const oscMain = activeCtx.createOscillator();
    const oscHarmonic = activeCtx.createOscillator();
    const filter = activeCtx.createBiquadFilter();
    const harmonicGain = activeCtx.createGain();
    const gain = activeCtx.createGain();

    oscMain.type = "sine";
    oscMain.frequency.setValueAtTime(cue.baseFreq, t0);
    oscMain.frequency.exponentialRampToValueAtTime(cue.peakFreq, tPeak);
    oscMain.frequency.exponentialRampToValueAtTime(cue.endFreq, tEnd);

    oscHarmonic.type = cue.kind === "resolve" ? "sine" : "triangle";
    const harmonicRatio = cue.kind === "resolve" ? 2.0 : 1.5;
    oscHarmonic.frequency.setValueAtTime(cue.baseFreq * harmonicRatio, t0);
    oscHarmonic.frequency.exponentialRampToValueAtTime(cue.peakFreq * harmonicRatio, tPeak);
    oscHarmonic.frequency.exponentialRampToValueAtTime(cue.endFreq * harmonicRatio, tEnd);

    filter.type = cue.kind === "resolve" ? "lowpass" : "bandpass";
    filter.Q.setValueAtTime(cue.kind === "resolve" ? 1.1 : 1.85, t0);
    filter.frequency.setValueAtTime(cue.baseFreq * 2.6, t0);
    filter.frequency.exponentialRampToValueAtTime(cue.peakFreq * 3.1, tPeak);
    filter.frequency.exponentialRampToValueAtTime(cue.endFreq * 2.0, tEnd);

    harmonicGain.gain.setValueAtTime(cue.kind === "resolve" ? 0.2 : 0.26, t0);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(cue.peakGain, t0 + (cue.kind === "resolve" ? 0.18 : 0.24));
    gain.gain.exponentialRampToValueAtTime(cue.peakGain * 0.62, tPeak + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    oscMain.connect(filter);
    oscHarmonic.connect(harmonicGain);
    harmonicGain.connect(filter);
    filter.connect(gain);
    gain.connect(destinationNode);

    oscMain.start(t0);
    oscHarmonic.start(t0);
    oscMain.stop(tEnd + 0.05);
    oscHarmonic.stop(tEnd + 0.05);
  };

  const scheduleAllIfRunning = () => {
    if (closed || scheduled || !ctx || ctx.state !== "running") return false;
    scheduled = true;
    const { cues, totalCloseMs } = computeIntroSoundSchedule(holdMs);
    // Gentle soft limiter keeps the slightly lifted level smooth and never harsh/clipping.
    let outputNode = ctx.destination;
    if (typeof ctx.createDynamicsCompressor === "function") {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-16, ctx.currentTime);
      comp.knee.setValueAtTime(18, ctx.currentTime);
      comp.ratio.setValueAtTime(3.2, ctx.currentTime);
      comp.attack.setValueAtTime(0.02, ctx.currentTime);
      comp.release.setValueAtTime(0.22, ctx.currentTime);
      comp.connect(ctx.destination);
      outputNode = comp;
    }
    for (const cue of cues) {
      scheduleCue(ctx, outputNode, cue);
    }
    onStateChange?.("playing");
    autoCloseTimer = window.setTimeout(() => {
      stopAll();
      onStateChange?.("stopped");
    }, totalCloseMs);
    return true;
  };

  try {
    ctx = new AudioCtx();
    if (scheduleAllIfRunning()) {
      return stopAll;
    }

    // Wait briefly for resume() to succeed before scheduling — never schedule on a suspended clock.
    const handleBlocked = () => {
      if (closed || scheduled) return;
      stopAll();
      onStateChange?.("blocked");
    };

    if (typeof ctx.resume === "function") {
      const resumePromise = ctx.resume();
      const settleCheck = () => {
        if (closed || scheduled) return;
        if (!scheduleAllIfRunning()) {
          handleBlocked();
        }
      };

      if (resumePromise && typeof resumePromise.then === "function") {
        // Give browsers a short grace window to resolve resume() without stalling.
        const guardTimer = window.setTimeout(() => {
          if (!scheduled && !closed && ctx?.state !== "running") {
            handleBlocked();
          }
        }, fromUserGesture ? 450 : 220);

        resumePromise
          .then(() => {
            window.clearTimeout(guardTimer);
            settleCheck();
          })
          .catch(() => {
            window.clearTimeout(guardTimer);
            handleBlocked();
          });
      } else {
        settleCheck();
      }
    } else {
      handleBlocked();
    }

    return stopAll;
  } catch {
    stopAll();
    onStateChange?.("blocked");
    return () => {};
  }
}
