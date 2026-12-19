import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDateOnly,
  formatDateTime,
  formatTimeOnly,
  parseMeetingTimestamp,
} from "./dateTime.js";

const IST = "Asia/Kolkata";

test("converts actual SQLite UTC meeting_history timestamps to Asia/Kolkata local time", () => {
  // Actual rows from backend/meetings.db (SQLite CURRENT_TIMESTAMP stores UTC without Z)
  assert.equal(formatDateTime("2026-12-19 20:33:03", IST), "Dec 20, 2026 · 02:03 AM");
  assert.equal(formatDateTime("2026-12-19 20:31:39", IST), "Dec 20, 2026 · 02:01 AM");
  assert.equal(formatDateTime("2026-12-19 12:26:55", IST), "Dec 19, 2026 · 05:56 PM");
  assert.equal(formatDateTime("2026-12-19 12:07:08", IST), "Dec 19, 2026 · 05:37 PM");
  assert.equal(formatDateTime("2026-12-18 16:13:07", IST), "Dec 18, 2026 · 09:43 PM");
});

test("converts actual SQLite UTC meetings.date_time timestamps to Asia/Kolkata local time", () => {
  assert.equal(formatDateTime("2026-12-19 20:33:07", IST), "Dec 20, 2026 · 02:03 AM");
  assert.equal(formatDateTime("2026-12-19 12:29:05", IST), "Dec 19, 2026 · 05:59 PM");
  assert.equal(formatDateTime("2026-12-17 16:30:53", IST), "Dec 17, 2026 · 10:00 PM");
});

test("converts actual scheduled_meetings.json UTC ISO timestamps to Asia/Kolkata local time", () => {
  assert.equal(formatDateTime("2026-12-18T17:42:00.000Z", IST), "Dec 18, 2026 · 11:12 PM");
  assert.equal(formatDateTime("2026-12-18T17:49:00.000Z", IST), "Dec 18, 2026 · 11:19 PM");
});

test("handles UTC-to-IST midnight and year-end boundary cases accurately", () => {
  // 18:29:59 UTC == 23:59:59 IST (same day)
  assert.equal(formatDateOnly("2026-12-19 18:29:59", IST), "Dec 19, 2026");
  assert.equal(formatTimeOnly("2026-12-19 18:29:59", IST), "11:59 PM");

  // 18:30:00 UTC == 00:00:00 IST (next day!)
  assert.equal(formatDateOnly("2026-12-19 18:30:00", IST), "Dec 20, 2026");
  assert.equal(formatTimeOnly("2026-12-19 18:30:00", IST), "12:00 AM");
  assert.equal(formatDateTime("2026-12-19T18:30:00.000Z", IST), "Dec 20, 2026 · 12:00 AM");

  // 23:59:59 UTC == 05:29:59 IST next day
  assert.equal(formatDateTime("2026-12-19 23:59:59", IST), "Dec 20, 2026 · 05:29 AM");

  // 00:00:00 UTC == 05:30:00 IST same day
  assert.equal(formatDateTime("2026-12-20 00:00:00", IST), "Dec 20, 2026 · 05:30 AM");

  // Year boundary: 2026-12-31 18:30:00 UTC == 2027-01-01 00:00:00 IST
  assert.equal(formatDateTime("2026-12-31 18:30:00", IST), "Jan 1, 2027 · 12:00 AM");
});

test("preserves explicit timezone offsets and rejects empty or invalid values cleanly", () => {
  assert.equal(formatDateTime("2026-12-20T02:03:03+05:30", IST), "Dec 20, 2026 · 02:03 AM");
  assert.equal(formatDateTime("2026-12-19T20:33:03", IST), "Dec 20, 2026 · 02:03 AM");
  assert.equal(formatDateTime("2026-12-19 20:33:03.123", IST), "Dec 20, 2026 · 02:03 AM");
  assert.equal(parseMeetingTimestamp(null), null);
  assert.equal(parseMeetingTimestamp(undefined), null);
  assert.equal(parseMeetingTimestamp(""), null);
  assert.equal(parseMeetingTimestamp("not-a-date"), null);
  assert.equal(formatDateOnly(null, IST), "");
  assert.equal(formatTimeOnly("", IST), "");
  assert.equal(formatDateTime("not-a-date", IST), "");
});
