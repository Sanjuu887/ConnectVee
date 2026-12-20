/**
 * Resolve the initial meeting mode when entering AdmittedMeeting.
 *
 * - If the backend has already locked the member's mode for an active session,
 *   always honor the server's locked mode so URL tampering cannot bypass the lock.
 * - Otherwise (fresh join / unlocked lobby re-entry), prefer an explicit join URL
 *   mode (`inclusive` or `normal`) over any stale admission mode, then fall back
 *   to the admission mode.
 */
export function resolveInitialMeetingMode(admission, urlMode) {
  if (
    admission?.mode_locked &&
    (admission.mode === "inclusive" || admission.mode === "normal")
  ) {
    return admission.mode;
  }
  if (urlMode === "inclusive" || urlMode === "normal") {
    return urlMode;
  }
  return admission?.mode === "inclusive" ? "inclusive" : "normal";
}
