import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SPLASH_HOLD_MS,
  INTRO_SOUND_KEY,
  computeIntroSoundSchedule,
  isIntroSoundEnabled,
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
