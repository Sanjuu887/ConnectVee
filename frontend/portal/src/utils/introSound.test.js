import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SPLASH_HOLD_MS,
  INTRO_SOUND_KEY,
  computeIntroSoundSchedule,
  isIntroSoundEnabled,
  playConnectVeeIntroSound,
  resolveIntroSoundToggleAction,
  setIntroSoundEnabled,
  shouldPlayIntroSound,
} from "./introSound.js";

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test("intro sound defaults to enabled and persists mute preference", () => {
  const storage = memoryStorage();
  assert.equal(isIntroSoundEnabled(storage), true);
  setIntroSoundEnabled(false, storage);
  assert.equal(storage.getItem(INTRO_SOUND_KEY), "off");
  assert.equal(isIntroSoundEnabled(storage), false);
  setIntroSoundEnabled(true, storage);
  assert.equal(storage.getItem(INTRO_SOUND_KEY), "on");
  assert.equal(isIntroSoundEnabled(storage), true);
});

test("shouldPlayIntroSound respects mute preference, reduced motion, and AudioContext availability", () => {
  assert.equal(shouldPlayIntroSound({ enabled: true, reducedMotion: false, hasAudioContext: true }), true);
  assert.equal(shouldPlayIntroSound({ enabled: false, reducedMotion: false, hasAudioContext: true }), false);
  assert.equal(shouldPlayIntroSound({ enabled: true, reducedMotion: true, hasAudioContext: true }), false);
  assert.equal(shouldPlayIntroSound({ enabled: true, reducedMotion: false, hasAudioContext: false }), false);
});

test("computeIntroSoundSchedule synchronizes subtle cues across the extended splash hold", () => {
  const schedule = computeIntroSoundSchedule(DEFAULT_SPLASH_HOLD_MS);
  assert.equal(DEFAULT_SPLASH_HOLD_MS, 4350);
  assert.equal(schedule.cues.length, 3);
  assert.ok(schedule.cues[0].startOffsetSec < schedule.cues[1].startOffsetSec);
  assert.ok(schedule.cues[1].startOffsetSec < schedule.cues[2].startOffsetSec);
  assert.equal(schedule.cues[2].kind, "resolve");
  for (const cue of schedule.cues) {
    assert.ok(cue.peakGain >= 0.1 && cue.peakGain <= 0.18, "intro cues must remain clearly audible yet subtle");
    assert.ok(cue.shimmerGain > 0 && cue.shimmerGain <= 0.06, "shimmer layer must stay subtle and smooth");
  }
  const lastEndMs = (schedule.cues[2].startOffsetSec + schedule.cues[2].durationSec) * 1000;
  assert.ok(lastEndMs <= schedule.totalCloseMs, "AudioContext stays open through the resolve cue");
  assert.ok(lastEndMs > DEFAULT_SPLASH_HOLD_MS, "resolve tail carries softly across exit cross-fade");
});

test("resolveIntroSoundToggleAction plays instead of muting when autoplay was blocked", () => {
  assert.deepEqual(
    resolveIntroSoundToggleAction({ enabled: true, blocked: true }),
    { nextEnabled: true, shouldPlay: true },
  );
  assert.deepEqual(
    resolveIntroSoundToggleAction({ enabled: true, blocked: false }),
    { nextEnabled: false, shouldPlay: false },
  );
  assert.deepEqual(
    resolveIntroSoundToggleAction({ enabled: false, blocked: false }),
    { nextEnabled: true, shouldPlay: true },
  );
});

test("computeIntroSoundSchedule shifts cues to stay synced after delayed user gesture", () => {
  const delayed = computeIntroSoundSchedule(DEFAULT_SPLASH_HOLD_MS, 1500);
  assert.equal(delayed.cues.length, 2);
  assert.equal(delayed.cues[0].startOffsetSec, 0.02);
  assert.equal(delayed.cues[1].kind, "resolve");
  assert.ok(delayed.cues[1].startOffsetSec < 2.98);
  assert.ok(delayed.totalCloseMs > 0);

  const expired = computeIntroSoundSchedule(DEFAULT_SPLASH_HOLD_MS, 5000);
  assert.equal(expired.cues.length, 0);
  assert.equal(expired.totalCloseMs, 0);
});

test("playConnectVeeIntroSound handles blocked autoplay, unlocks on gesture, prevents overlap, and cleans up", async () => {
  const prevWindow = globalThis.window;
  const prevLocalStorage = globalThis.localStorage;
  const createdContexts = [];
  let nextInitialState = "suspended";
  let nextResumeState = "running";

  function makeParam() {
    return {
      value: 1,
      setValueAtTime() {},
      exponentialRampToValueAtTime() {},
      linearRampToValueAtTime() {},
      cancelScheduledValues() {},
    };
  }

  class MockAudioContext {
    constructor() {
      this.state = nextInitialState;
      this.currentTime = 0;
      this.destination = {};
      this.closedCount = 0;
      this.startedOscillators = 0;
      createdContexts.push(this);
    }
    resume() {
      this.state = nextResumeState;
      return Promise.resolve();
    }
    close() {
      this.state = "closed";
      this.closedCount += 1;
      return Promise.resolve();
    }
    createGain() {
      return { gain: makeParam(), connect() {} };
    }
    createBiquadFilter() {
      return { type: "lowpass", Q: makeParam(), frequency: makeParam(), connect() {} };
    }
    createStereoPanner() {
      return { pan: makeParam(), connect() {} };
    }
    createDynamicsCompressor() {
      return {
        threshold: makeParam(),
        knee: makeParam(),
        ratio: makeParam(),
        attack: makeParam(),
        release: makeParam(),
        connect() {},
      };
    }
    createOscillator() {
      const ctx = this;
      return {
        type: "sine",
        frequency: makeParam(),
        connect() {},
        start() {
          ctx.startedOscillators += 1;
        },
        stop() {},
      };
    }
  }

  globalThis.localStorage = memoryStorage({ [INTRO_SOUND_KEY]: "on" });
  globalThis.window = {
    AudioContext: MockAudioContext,
    matchMedia: () => ({ matches: false }),
    setTimeout,
    clearTimeout,
  };

  try {
    // 1. Blocked autoplay on initial load closes context and reports "blocked"
    nextInitialState = "suspended";
    nextResumeState = "suspended";
    const blockedStates = [];
    const cleanupBlocked = playConnectVeeIntroSound({
      holdMs: DEFAULT_SPLASH_HOLD_MS,
      fromUserGesture: false,
      onStateChange: (s) => blockedStates.push(s),
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(blockedStates, ["blocked"]);
    assert.equal(createdContexts[0].state, "closed");
    assert.equal(createdContexts[0].startedOscillators, 0);
    cleanupBlocked();

    // 2. Clicking Play sound unlocks AudioContext and plays synchronized cues
    nextInitialState = "suspended";
    nextResumeState = "running";
    const playStates = [];
    const cleanupFirst = playConnectVeeIntroSound({
      holdMs: DEFAULT_SPLASH_HOLD_MS,
      elapsedMs: 1500,
      fromUserGesture: true,
      onStateChange: (s) => playStates.push(s),
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(playStates, ["playing"]);
    assert.equal(createdContexts[1].state, "running");
    assert.equal(createdContexts[1].startedOscillators, 6); // 2 remaining cues x 3 oscillators

    // 3. Starting another playback immediately closes previous context (no overlap)
    nextInitialState = "running";
    const cleanupSecond = playConnectVeeIntroSound({
      holdMs: DEFAULT_SPLASH_HOLD_MS,
      fromUserGesture: true,
    });
    assert.equal(createdContexts[1].state, "closed");
    assert.equal(createdContexts[2].state, "running");
    assert.equal(createdContexts[2].startedOscillators, 9); // 3 cues x 3 oscillators

    // 4. Stale cleanup from first playback must not close second playback
    cleanupFirst();
    assert.equal(createdContexts[2].state, "running");

    // 5. Cleanup fades out and closes active context
    cleanupSecond();
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(createdContexts[2].state, "closed");
  } finally {
    globalThis.window = prevWindow;
    globalThis.localStorage = prevLocalStorage;
  }
});
