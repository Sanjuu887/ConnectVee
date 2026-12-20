import test from "node:test";
import assert from "node:assert/strict";
import {
  INTRO_SOUND_KEY,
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
