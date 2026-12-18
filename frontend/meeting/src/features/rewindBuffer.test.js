import assert from "node:assert/strict";
import test from "node:test";
import { bufferedSeekTime, verifyRewindSeek, verifyRewindPlayback } from "./rewindBuffer.js";

class TestVideo extends EventTarget {
  readyState = 2;
  seeking = false;
  currentTime = 0;
  pause() {}
  play() { return Promise.resolve(); }
}

test("seek reports decoder position and rejects a browser-adjusted landing", async () => {
  const video = new TestVideo();
  assert.equal(await verifyRewindSeek(video, 2), 2);
  const pending = verifyRewindSeek(video, 3);
  video.currentTime = 6;
  video.dispatchEvent(new Event("seeked"));
  await assert.rejects(pending, /different playback position/);
});

test("the first replay position must still match the confirmed seek", async () => {
  const video = new TestVideo();
  video.currentTime = 2.1;
  await verifyRewindPlayback(video, 2);
  video.currentTime = 5;
  await assert.rejects(verifyRewindPlayback(video, 2), /skipped/);
});

test("withdrawal or a new seek cancels a pending decoder operation", async () => {
  const video = new TestVideo();
  video.readyState = 1;
  const controller = new AbortController();
  const pending = verifyRewindSeek(video, 3, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
});

test("seeking stays inside actual buffered ranges after eviction or gaps", () => {
  const ranges = { length: 2, start: (i) => [12, 22][i], end: (i) => [20, 30][i] };
  assert.equal(bufferedSeekTime(ranges, 0), 12.01);
  assert.equal(bufferedSeekTime(ranges, 15), 15);
  assert.equal(bufferedSeekTime(ranges, 21.7), 22.01);
  assert.equal(bufferedSeekTime(ranges, 100), 29.99);
  assert.equal(bufferedSeekTime({ length: 0 }, 0), null);
});
