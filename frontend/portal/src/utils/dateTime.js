const NAIVE_UTC_DATETIME_RE =
  /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?)$/;
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const HAS_TZ_RE = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;

/**
 * Parse a meeting timestamp into a Date representing the true instant.
 * SQLite CURRENT_TIMESTAMP values ("YYYY-MM-DD HH:MM:SS") are stored in UTC
 * without a trailing "Z", which JavaScript would otherwise parse as local time.
 */
export function parseMeetingTimestamp(value) {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === "number") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  let normalized = trimmed;
  if (DATE_ONLY_RE.test(trimmed)) {
    normalized = `${trimmed}T00:00:00Z`;
  } else if (!HAS_TZ_RE.test(trimmed)) {
    const match = trimmed.match(NAIVE_UTC_DATETIME_RE);
    if (match) {
      normalized = `${match[1]}T${match[2]}Z`;
    }
  }

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function resolveLocalTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function formatDateOnly(value, timeZone = resolveLocalTimeZone()) {
  const date = parseMeetingTimestamp(value);
  if (!date) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function formatTimeOnly(value, timeZone = resolveLocalTimeZone()) {
  const date = parseMeetingTimestamp(value);
  if (!date) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function formatDateTime(value, timeZone = resolveLocalTimeZone()) {
  const datePart = formatDateOnly(value, timeZone);
  const timePart = formatTimeOnly(value, timeZone);
  if (!datePart) return "";
  return timePart ? `${datePart} · ${timePart}` : datePart;
}
