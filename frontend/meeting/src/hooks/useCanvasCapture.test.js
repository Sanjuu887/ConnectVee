import test from "node:test";
import assert from "node:assert/strict";
import {
  CAPTURE_WIDTH,
  CAPTURE_HEIGHT,
  containFit,
  computeRecordingLayout,
} from "./useCanvasCapture.js";

function assertWithinCanvas(placements, w = CAPTURE_WIDTH, h = CAPTURE_HEIGHT) {
  for (const { slot } of placements) {
    assert.ok(slot.x >= 0 && slot.y >= 0, "slot origin must be >= 0");
    assert.ok(slot.w > 0 && slot.h > 0, "slot size must be > 0");
    assert.ok(slot.x + slot.w <= w + 0.001, "slot right must stay inside canvas");
    assert.ok(slot.y + slot.h <= h + 0.001, "slot bottom must stay inside canvas");
  }
}

test("canvas output is standard 1280x720 (16:9)", () => {
  assert.equal(CAPTURE_WIDTH, 1280);
  assert.equal(CAPTURE_HEIGHT, 720);
  assert.ok(Math.abs(CAPTURE_WIDTH / CAPTURE_HEIGHT - 16 / 9) < 0.001);
});

test("containFit preserves original aspect ratio without stretching or cropping", () => {
  const slot = { x: 0, y: 0, w: 1280, h: 720 };
  // 16:9 fills full canvas
  const f169 = containFit(1920, 1080, slot);
  assert.equal(f169.w, 1280);
  assert.equal(f169.h, 720);

  // 4:3 preserves ratio centered horizontally
  const f43 = containFit(640, 480, slot);
  assert.equal(f43.h, 720);
  assert.ok(Math.abs(f43.w / f43.h - 4 / 3) < 0.001);
  assert.ok(Math.abs(f43.x - (1280 - f43.w) / 2) < 0.001);

  // Portrait mobile 9:16 preserves ratio centered without distortion
  const f916 = containFit(720, 1280, slot);
  assert.equal(f916.h, 720);
  assert.ok(Math.abs(f916.w / f916.h - 9 / 16) < 0.001);
});

test("single participant fills the entire 1280x720 frame", () => {
  const placements = computeRecordingLayout([{ kind: "video", width: 1280, height: 720 }]);
  assert.equal(placements.length, 1);
  assert.deepEqual(placements[0].slot, { x: 0, y: 0, w: 1280, h: 720 });
});

test("multiple participants use balanced non-overlapping grid layouts", () => {
  for (const count of [2, 3, 4, 6]) {
    const items = Array.from({ length: count }, (_, i) => ({
      kind: i === 1 ? "excluded" : "video",
      width: 1280,
      height: 720,
    }));
    const placements = computeRecordingLayout(items);
    assert.equal(placements.length, count);
    assertWithinCanvas(placements);
  }
  const pair = computeRecordingLayout([
    { kind: "video", width: 1280, height: 720 },
    { kind: "excluded" },
  ]);
  assert.ok(pair[1].slot.x >= pair[0].slot.x + pair[0].slot.w);
});

test("screen sharing gets main stage with participants in side rail", () => {
  const placements = computeRecordingLayout([
    { kind: "video", width: 1280, height: 720, isScreenShare: false },
    { kind: "video", width: 1920, height: 1080, isScreenShare: true },
    { kind: "excluded", isScreenShare: false },
  ]);
  assert.equal(placements.length, 3);
  assertWithinCanvas(placements);
  assert.equal(placements[0].item.isScreenShare, true);
  assert.ok(placements[0].slot.w > placements[1].slot.w * 2.5);
  assert.ok(placements[1].slot.x >= placements[0].slot.x + placements[0].slot.w);
  assert.ok(placements[2].slot.y >= placements[1].slot.y + placements[1].slot.h);
});
