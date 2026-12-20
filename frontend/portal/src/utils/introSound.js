// Subtle original Web Audio API startup sound for the Landing Page SplashScreen ("Zuyyy... Zuyyy").
// Zero external audio assets, respects reduced-motion and sound preferences, and fails silently when autoplay is blocked.

export const INTRO_SOUND_KEY = "connectvee_intro_sound";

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
 * Play two soft, filtered electronic sweep pulses ("Zuyyy... Zuyyy") synchronized to the splash hold phase.
 * Returns a cleanup function that stops oscillators and closes the AudioContext immediately on unmount.
 */
export function playConnectVeeIntroSound() {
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
    return () => {};
  }

  let ctx = null;
  let closed = false;

  const stopAll = () => {
    if (closed) return;
    closed = true;
    if (ctx && ctx.state !== "closed") {
      void ctx.close().catch(() => {});
    }
    ctx = null;
  };

  try {
    ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => stopAll());
    }

    const schedulePulse = (startOffsetSec, peakGain, baseFreq, peakFreq, endFreq, durationSec) => {
      if (!ctx || closed) return;
      const t0 = ctx.currentTime + startOffsetSec;
      const tPeak = t0 + durationSec * 0.35;
      const tEnd = t0 + durationSec;

      const oscMain = ctx.createOscillator();
      const oscHarmonic = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      oscMain.type = "sine";
      oscMain.frequency.setValueAtTime(baseFreq, t0);
      oscMain.frequency.exponentialRampToValueAtTime(peakFreq, tPeak);
      oscMain.frequency.exponentialRampToValueAtTime(endFreq, tEnd);

      oscHarmonic.type = "triangle";
      oscHarmonic.frequency.setValueAtTime(baseFreq * 1.5, t0);
      oscHarmonic.frequency.exponentialRampToValueAtTime(peakFreq * 1.5, tPeak);
      oscHarmonic.frequency.exponentialRampToValueAtTime(endFreq * 1.5, tEnd);

      filter.type = "bandpass";
      filter.Q.setValueAtTime(2.6, t0);
      filter.frequency.setValueAtTime(baseFreq * 2.2, t0);
      filter.frequency.exponentialRampToValueAtTime(peakFreq * 2.8, tPeak);
      filter.frequency.exponentialRampToValueAtTime(endFreq * 1.8, tEnd);

      const harmonicGain = ctx.createGain();
      harmonicGain.gain.setValueAtTime(0.22, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peakGain, t0 + 0.14);
      gain.gain.exponentialRampToValueAtTime(peakGain * 0.65, tPeak + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, tEnd);

      oscMain.connect(filter);
      oscHarmonic.connect(harmonicGain);
      harmonicGain.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      oscMain.start(t0);
      oscHarmonic.start(t0);
      oscMain.stop(tEnd + 0.04);
      oscHarmonic.stop(tEnd + 0.04);
    };

    // Subtle dual pulse: "Zuyyy... Zuyyy" (~1.9s total, well within the 2.85s hold)
    schedulePulse(0.18, 0.075, 220, 390, 270, 0.72);
    schedulePulse(1.06, 0.068, 250, 440, 305, 0.82);

    const autoClose = setTimeout(stopAll, 2400);
    return () => {
      clearTimeout(autoClose);
      stopAll();
    };
  } catch {
    stopAll();
    return () => {};
  }
}
