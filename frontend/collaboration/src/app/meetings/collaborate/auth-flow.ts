export interface AuthModeInput {
  isInIframe: boolean;
  isPopupAuthParam: boolean;
  hasExplicitRoomId: boolean;
  handoffIsPopup: boolean;
  pendingPopupMatchesRoom: boolean;
}

/**
 * Popup auth mode must never activate inside an embedded iframe, otherwise a stale
 * `cv_collab_pending_popup` marker permanently blocks room-ticket admission.
 */
export function resolveIsPopupAuth(input: AuthModeInput): boolean {
  if (input.isInIframe) return false;
  if (input.isPopupAuthParam) return true;
  if (input.pendingPopupMatchesRoom) return true;
  return Boolean(!input.hasExplicitRoomId && input.handoffIsPopup);
}

export interface AdmissionDecisionInput {
  isPopupAuth: boolean;
  isClerkAuthenticated: boolean;
  isClerkLoading: boolean;
  isInIframe: boolean;
  roomId: string;
  ticket: string;
}

export type AdmissionStrategy = "skip" | "clerk" | "ticket" | "missing-room" | "missing-ticket";

/**
 * Decide how /meetings/collaborate should authenticate:
 * - Clerk session always wins when authenticated (standalone tab or allowed cookies).
 * - Otherwise, embedded iframe or loaded standalone view with a room ticket uses
 *   ticket-based room admission without depending on third-party Clerk cookies.
 * - Unauthenticated standalone access without a ticket stays on Clerk sign-in.
 */
export function chooseAdmissionStrategy(input: AdmissionDecisionInput): AdmissionStrategy {
  if (input.isPopupAuth) return "skip";
  if (input.isClerkAuthenticated) {
    if (!input.roomId) return "missing-room";
    if (!input.ticket) return "missing-ticket";
    return "clerk";
  }
  if (input.roomId && input.ticket && (input.isInIframe || !input.isClerkLoading)) {
    return "ticket";
  }
  return "skip";
}

export function shouldReloadOnPopupAuthSync(input: {
  isInIframe: boolean;
  hasActiveAuth: boolean;
}): boolean {
  return Boolean(input.isInIframe && !input.hasActiveAuth);
}

/**
 * Determine whether /meetings/collaborate is running inside an embedded Meeting
 * iframe with a room-scoped ticket, so ClerkProvider does not load its JS SDK or
 * trigger third-party cookie redirect loops on accounts.dev.
 */
export function isEmbeddedTicketSession(input: {
  pathname: string;
  isInIframe: boolean;
  search: string;
  hash: string;
  storedTicket?: string;
}): boolean {
  if (!input.pathname.startsWith("/meetings/collaborate")) return false;
  if (!input.isInIframe) return false;
  const params = new URLSearchParams(input.search);
  const roomId = params.get("roomId") || params.get("room") || params.get("session") || "";
  if (!/^[a-f0-9]{16}$/.test(roomId)) return false;
  const fragment = new URLSearchParams(input.hash.replace(/^#/, ""));
  const hashTicket = fragment.get("ticket") || "";
  return Boolean(hashTicket || input.storedTicket);
}

/**
 * Inside any embedded Meeting iframe on /meetings/collaborate, never mount
 * ClerkProvider (even if a ticket is missing or storage is blocked) so the user
 * sees an explicit admission error instead of a third-party cookie redirect loop.
 */
export function shouldBypassClerkInClient(input: {
  pathname: string;
  isInIframe: boolean;
}): boolean {
  return Boolean(input.pathname.startsWith("/meetings/collaborate") && input.isInIframe);
}
