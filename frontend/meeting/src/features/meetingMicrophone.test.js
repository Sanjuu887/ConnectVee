import test from "node:test";
import assert from "node:assert/strict";
import { syncMeetingMicrophone } from "./meetingMicrophone.js";

test("sign playback and rewind cannot unmute each other or override manual mute", () => {
  const track = { enabled: true, readyState: "live" };
  const stream = { getAudioTracks: () => [track] };
  const apply = (muted, replaying, signedPlayback) =>
    syncMeetingMicrophone(stream, { muted, replaying, signedPlayback });
  assert.equal(apply(false, false, true), false);
  assert.equal(track.enabled, false);
  assert.equal(apply(false, true, true), false);
  assert.equal(apply(false, true, false), false);
  assert.equal(apply(true, false, false), false);
  assert.equal(track.enabled, false);
  assert.equal(apply(false, false, false), true);
  assert.equal(track.enabled, true);
  track.readyState = "ended";
  track.enabled = false;
  apply(false, false, false);
  assert.equal(track.enabled, false);
});
