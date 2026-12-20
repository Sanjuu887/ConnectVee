// Studio-grade Web Audio API startup sound for the Landing Page SplashScreen.
// Two-layer synthesis (warm lowpass-filtered fundamental body + gentle rising airy shimmer)
// synchronized to the 360-degree logo rotation and exit cross-fade.
// Zero external assets, respects reduced-motion and browser autoplay policies,
// and fades out smoothly on mute/unmount without clicks or pops.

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
 * Pure schedule generator synchronizing the rising "zuyyyy" sweep cues to the splash hold
 * and carrying the airy resolve softly into the exit cross-fade (no abrupt cutoff).
 */
export function computeIntroSoundSchedule(holdMs = DEFAULT_SPLASH_HOLD_MS) {
  const holdSec = Math.max(2.0, Number(holdMs) / 1000);
  const scale = holdSec / 4.35;
  return {
    totalCloseMs: Math.round((holdSec + 1.1) * 1000),
    cues: [
      {
        kind: "sweep",
        startOffsetSec: 0.08 * scale,
        peakGain: 0.14,
        baseFreq: 262,
        peakFreq: 392,
        endFreq: 330,
        shimmerGain: 0.036,
        panStart: -0.22,
        panEnd: 0.12,
        durationSec: 1.55 * scale,
      },
      {
        kind: "sweep",
        startOffsetSec: 1.42 * scale,
        peakGain: 0.165,
        baseFreq: 294,
        peakFreq: 523,
        endFreq: 392,
        shimmerGain: 0.044,
        panStart: 0.16,
        panEnd: -0.08,
        durationSec: 1.75 * scale,
      },
      {
        kind: "resolve",
        startOffsetSec: 2.98 * scale,
        peakGain: 0.12,
        baseFreq: 392,
        peakFreq: 587,
        endFreq: 523,
        shimmerGain: 0.026,
        panStart: -0.06,
        panEnd: 0,
        durationSec: 1.85 * scale,
      },
    ],
  };
}

/**
 * Play the synchronized subtle ConnectVee intro sound sequence.
 * Reports state via onStateChange("playing" | "blocked" | "skipped" | "stopped").
 * Returns a cleanup function that smoothly fades out and closes the AudioContext.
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
  let masterGain = null;
  let closed = false;
  let scheduled = false;
  let autoCloseTimer = 0;
  let fadeCloseTimer = 0;

  const closeContextNow = () => {
    if (fadeCloseTimer) {
      window.clearTimeout(fadeCloseTimer);
      fadeCloseTimer = 0;
    }
    if (ctx && ctx.state !== "closed") {
      void ctx.close().catch(() => {});
    }
    ctx = null;
    masterGain = null;
  };

  const stopAll = ({ immediate = false } = {}) => {
    if (closed) return;
    closed = true;
    if (autoCloseTimer) {
      window.clearTimeout(autoCloseTimer);
      autoCloseTimer = 0;
    }
    if (!ctx || ctx.state === "closed") {
      ctx = null;
      masterGain = null;
      return;
    }
    // Smooth 50ms fade-out prevents clicks/pops when muting or navigating away mid-animation.
    if (!immediate && masterGain && ctx.state === "running") {
      try {
        const now = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
        masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
        fadeCloseTimer = window.setTimeout(closeContextNow, 75);
        return;
      } catch {
        // Fall through to immediate close
      }
    }
    closeContextNow();
  };

  const scheduleCue = (activeCtx, destinationNode, cue) => {
    const t0 = activeCtx.currentTime + cue.startOffsetSec;
    const tPeak = t0 + cue.durationSec * (cue.kind === "resolve" ? 0.28 : 0.44);
    const tEnd = t0 + cue.durationSec;

    // Optional subtle stereo motion for depth without distracting panning.
    let cueOut = destinationNode;
    if (typeof activeCtx.createStereoPanner === "function") {
      const panner = activeCtx.createStereoPanner();
      panner.pan.setValueAtTime(cue.panStart ?? 0, t0);
      panner.pan.linearRampToValueAtTime(cue.panEnd ?? 0, tEnd);
      panner.connect(destinationNode);
      cueOut = panner;
    }

    // Layer 1: Warm musical fundamental + soft fifth through LOWPASS (preserves full body on small speakers!)
    const oscBody = activeCtx.createOscillator();
    const oscFifth = activeCtx.createOscillator();
    const fifthGain = activeCtx.createGain();
    const bodyFilter = activeCtx.createBiquadFilter();
    const bodyEnv = activeCtx.createGain();

    oscBody.type = "sine";
    oscBody.frequency.setValueAtTime(cue.baseFreq, t0);
    oscBody.frequency.exponentialRampToValueAtTime(cue.peakFreq, tPeak);
    oscBody.frequency.exponentialRampToValueAtTime(cue.endFreq, tEnd);

    const fifthRatio = cue.kind === "resolve" ? 1.5 : 1.498;
    oscFifth.type = "triangle";
    oscFifth.frequency.setValueAtTime(cue.baseFreq * fifthRatio, t0);
    oscFifth.frequency.exponentialRampToValueAtTime(cue.peakFreq * fifthRatio, tPeak);
    oscFifth.frequency.exponentialRampToValueAtTime(cue.endFreq * fifthRatio, tEnd);
    fifthGain.gain.setValueAtTime(cue.kind === "resolve" ? 0.24 : 0.28, t0);

    bodyFilter.type = "lowpass";
    bodyFilter.Q.setValueAtTime(0.85, t0);
    bodyFilter.frequency.setValueAtTime(cue.baseFreq * 3.0, t0);
    bodyFilter.frequency.exponentialRampToValueAtTime(cue.peakFreq * 3.8, tPeak);
    bodyFilter.frequency.exponentialRampToValueAtTime(cue.endFreq * 2.4, tEnd);

    bodyEnv.gain.setValueAtTime(0.0001, t0);
    bodyEnv.gain.exponentialRampToValueAtTime(cue.peakGain, t0 + (cue.kind === "resolve" ? 0.28 : 0.34));
    bodyEnv.gain.exponentialRampToValueAtTime(cue.peakGain * 0.68, tPeak + 0.16);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    oscBody.connect(bodyFilter);
    oscFifth.connect(fifthGain);
    fifthGain.connect(bodyFilter);
    bodyFilter.connect(bodyEnv);
    bodyEnv.connect(cueOut);

    // Layer 2: Subtle rising airy "zuyyyy" shimmer harmonic through wide bandpass
    const oscAir = activeCtx.createOscillator();
    const airFilter = activeCtx.createBiquadFilter();
    const airEnv = activeCtx.createGain();

    oscAir.type = "sawtooth";
    oscAir.frequency.setValueAtTime(cue.baseFreq * 2, t0);
    oscAir.frequency.exponentialRampToValueAtTime(cue.peakFreq * 2, tPeak);
    oscAir.frequency.exponentialRampToValueAtTime(cue.endFreq * 2, tEnd);

    airFilter.type = "bandpass";
    airFilter.Q.setValueAtTime(1.4, t0);
    airFilter.frequency.setValueAtTime(cue.baseFreq * 2.6, t0);
    airFilter.frequency.exponentialRampToValueAtTime(cue.peakFreq * 3.2, tPeak);
    airFilter.frequency.exponentialRampToValueAtTime(cue.endFreq * 2.1, tEnd);

    airEnv.gain.setValueAtTime(0.0001, t0);
    airEnv.gain.exponentialRampToValueAtTime(cue.shimmerGain || 0.032, t0 + 0.26);
    airEnv.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    oscAir.connect(airFilter);
    airFilter.connect(airEnv);
    airEnv.connect(cueOut);

    oscBody.start(t0);
    oscFifth.start(t0);
    oscAir.start(t0);
    const stopAt = tEnd + 0.06;
    oscBody.stop(stopAt);
    oscFifth.stop(stopAt);
    oscAir.stop(stopAt);
  };

  const scheduleAllIfRunning = () => {
    if (closed || scheduled || !ctx || ctx.state !== "running") return false;
    scheduled = true;
    const { cues, totalCloseMs } = computeIntroSoundSchedule(holdMs);

    masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(1.0, ctx.currentTime);

    let outNode = ctx.destination;
    if (typeof ctx.createDynamicsCompressor === "function") {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-14, ctx.currentTime);
      comp.knee.setValueAtTime(20, ctx.currentTime);
      comp.ratio.setValueAtTime(3.0, ctx.currentTime);
      comp.attack.setValueAtTime(0.015, ctx.currentTime);
      comp.release.setValueAtTime(0.24, ctx.currentTime);
      comp.connect(ctx.destination);
      outNode = comp;
    }
    masterGain.connect(outNode);

    for (const cue of cues) {
      scheduleCue(ctx, masterGain, cue);
    }
    onStateChange?.("playing");
    autoCloseTimer = window.setTimeout(() => {
      stopAll({ immediate: true });
      onStateChange?.("stopped");
    }, totalCloseMs);
    return true;
  };

  try {
    ctx = new AudioCtx();
    if (scheduleAllIfRunning()) {
      return () => stopAll();
    }

    const handleBlocked = () => {
      if (closed || scheduled) return;
      stopAll({ immediate: true });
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
        const guardTimer = window.setTimeout(() => {
          if (!scheduled && !closed && ctx?.state !== "running") {
            handleBlocked();
          }
        }, fromUserGesture ? 500 : 240);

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

    return () => stopAll();
  } catch {
    stopAll({ immediate: true });
    onStateChange?.("blocked");
    return () => {};
  }
}
