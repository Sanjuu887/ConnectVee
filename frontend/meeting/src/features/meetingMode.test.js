import test from "node:test";
import assert from "node:assert/strict";
import { resolveInitialMeetingMode } from "./meetingMode.js";

test("uses join URL mode=inclusive over stale unlocked normal admission", () => {
  assert.equal(
    resolveInitialMeetingMode({ mode: "normal", mode_locked: false }, "inclusive"),
    "inclusive",
  );
});

test("uses join URL mode=normal over stale unlocked inclusive admission", () => {
  assert.equal(
    resolveInitialMeetingMode({ mode: "inclusive", mode_locked: false }, "normal"),
    "normal",
  );
});

test("honors locked server mode even if join URL is tampered", () => {
  assert.equal(
    resolveInitialMeetingMode({ mode: "normal", mode_locked: true }, "inclusive"),
    "normal",
  );
  assert.equal(
    resolveInitialMeetingMode({ mode: "inclusive", mode_locked: true }, "normal"),
    "inclusive",
  );
});

test("falls back to admission mode when join URL omits mode", () => {
  assert.equal(
    resolveInitialMeetingMode({ mode: "inclusive", mode_locked: false }, null),
    "inclusive",
  );
  assert.equal(
    resolveInitialMeetingMode({ mode: "normal", mode_locked: false }, ""),
    "normal",
  );
});

test("defaults safely to normal when admission and URL are missing or invalid", () => {
  assert.equal(resolveInitialMeetingMode(null, null), "normal");
  assert.equal(resolveInitialMeetingMode({ mode: "other", mode_locked: true }, "invalid"), "normal");
});
