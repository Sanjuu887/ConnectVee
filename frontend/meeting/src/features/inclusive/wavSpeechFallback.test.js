import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeWav16k } from "./wavSpeechFallback.js";

test("donor WAV fallback produces bounded mono PCM16 at 16 kHz", () => {
  const a = Float32Array.from({length: 24000}, (_, i) => i < 12000 ? 0.5 : -0.5);
  const wav = encodeWav16k([a], 48000);
  const v = new DataView(wav);
  assert.equal(v.byteLength, 16044);
  assert.equal(String.fromCharCode(...new Uint8Array(wav, 0, 4)), "RIFF");
  assert.equal(v.getUint16(20, true), 1);
  assert.equal(v.getUint16(22, true), 1);
  assert.equal(v.getUint32(24, true), 16000);
  assert.equal(v.getUint16(34, true), 16);
  assert.equal(v.getUint32(40, true), 16000);
  assert.equal(v.getInt16(44, true), 16383);
  assert.equal(v.getInt16(44 + 8000, true), -16384);
});
