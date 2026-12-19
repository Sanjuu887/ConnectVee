import test from "node:test";
import assert from "node:assert/strict";
import {
  DISPLAY_NAME_MAX_LEN,
  buildUserProfileFromFirebaseUser,
  normalizeDisplayName,
  validateDisplayName,
} from "./profile.js";

test("validateDisplayName accepts clean names and normalizes repeated spaces", () => {
  assert.deepEqual(validateDisplayName("  Teja   Dev  "), {
    valid: true,
    value: "Teja Dev",
    message: "",
  });
  assert.equal(normalizeDisplayName("A\t\nB"), "A B");
});

test("validateDisplayName rejects empty, too-short, too-long, and control-character names", () => {
  assert.equal(validateDisplayName("").valid, false);
  assert.equal(validateDisplayName("   ").valid, false);
  assert.equal(validateDisplayName("A").valid, false);
  assert.equal(validateDisplayName("X".repeat(DISPLAY_NAME_MAX_LEN)).valid, true);
  assert.equal(validateDisplayName("X".repeat(DISPLAY_NAME_MAX_LEN + 1)).valid, false);
  assert.equal(validateDisplayName("Bad\nName").valid, false);
  assert.equal(validateDisplayName("Bad\x00Name").valid, false);
});

test("buildUserProfileFromFirebaseUser derives consistent names and initials without altering identity", () => {
  const profile = buildUserProfileFromFirebaseUser({
    displayName: "  Ananya   Rao ",
    email: "ananya@example.com",
    emailVerified: true,
    providerData: [{ providerId: "password" }],
    photoURL: null,
  });
  assert.equal(profile.firstName, "Ananya");
  assert.equal(profile.lastName, "Rao");
  assert.equal(profile.displayName, "Ananya Rao");
  assert.equal(profile.initials, "AR");
  assert.equal(profile.email, "ananya@example.com");
  assert.equal(profile.verified, true);

  const single = buildUserProfileFromFirebaseUser({ displayName: "Sam", email: "sam@example.com" });
  assert.equal(single.firstName, "Sam");
  assert.equal(single.lastName, "");
  assert.equal(single.initials, "S");

  const empty = buildUserProfileFromFirebaseUser({ displayName: "", email: "x@example.com" });
  assert.equal(empty.displayName, "User");
  assert.equal(empty.initials, "U");
});
