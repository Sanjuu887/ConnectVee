export function sanitizeAnalyticsPath(pathname) {
  const raw = typeof pathname === "string" ? pathname.split("?")[0].split("#")[0].trim() : "/";
  if (!raw || !raw.startsWith("/")) return "/";
  if (raw.startsWith("/join/")) return "/join/:roomId";
  if (raw.startsWith("/lobby/")) return "/lobby/:roomId";
  if (raw.startsWith("/meeting/")) return "/meeting/:id";
  return raw.slice(0, 160);
}

export function shouldTrackPath(pathname) {
  const clean = sanitizeAnalyticsPath(pathname);
  return !clean.startsWith("/admin");
}

export function sanitizeClientErrorMessage(message) {
  return String(message || "Unexpected error")
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[REDACTED]")
    .replace(/\bAIza[0-9A-Za-z_-]{35}\b/g, "[REDACTED_API_KEY]")
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "[REDACTED]")
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED_EMAIL]")
    .replace(/(["']?)\b(password|passwd|pwd|secret|api[_-]?key|token|cookie|authorization|set-cookie|client_secret|private_key)\b\1\s*[:=]\s*(["']?)[^\s,'";&}]+\3/gi, "$1$2$1=[REDACTED]")
    .replace(/\?[A-Za-z0-9_=&%./:+~-]+/g, "")
    .slice(0, 280);
}
