import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeAnalyticsPath,
  sanitizeClientErrorMessage,
  shouldTrackPath,
} from "./analyticsHelpers.js";

test("sanitizeAnalyticsPath collapses dynamic room and meeting IDs and removes query strings", () => {
  assert.equal(sanitizeAnalyticsPath("/join/abc123?mode=inclusive&invite=secret"), "/join/:roomId");
  assert.equal(sanitizeAnalyticsPath("/lobby/room999?uname=Alice"), "/lobby/:roomId");
  assert.equal(sanitizeAnalyticsPath("/meeting/42#transcript"), "/meeting/:id");
  assert.equal(sanitizeAnalyticsPath("/signin?redirect=locker"), "/signin");
  assert.equal(sanitizeAnalyticsPath(""), "/");
});

test("shouldTrackPath excludes admin routes from website analytics", () => {
  assert.equal(shouldTrackPath("/"), true);
  assert.equal(shouldTrackPath("/signin"), true);
  assert.equal(shouldTrackPath("/dashboard"), true);
  assert.equal(shouldTrackPath("/admin"), false);
  assert.equal(shouldTrackPath("/admin/login"), false);
});

test("sanitizeClientErrorMessage strips JWTs, Firebase API keys, emails, passwords, JSON keys, and query strings", () => {
  const dirty =
    'Fail Bearer eyJhbGciOiJIUzI1NiJ9.abcdef123456.xyz789 {"password": "JsonSecret!"} AIzaSy123456789012345678901234567890123 email=alice@example.com /join/1?token=abc';
  const clean = sanitizeClientErrorMessage(dirty);
  assert.ok(!clean.includes("JsonSecret!"));
  assert.ok(!clean.includes("AIzaSy123456789012345678901234567890123"));
  assert.ok(clean.includes("[REDACTED_API_KEY]"));
  assert.ok(!clean.includes("alice@example.com"));
  assert.ok(!clean.includes("token=abc"));
  assert.ok(!clean.includes("eyJhbGciOiJIUzI1NiJ9"));
});
