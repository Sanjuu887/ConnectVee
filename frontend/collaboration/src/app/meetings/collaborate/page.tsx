"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CollaborationRoom } from "./collaboration-room";
import { BridgeConvexProvider } from "./bridge-convex-provider";
import {
  chooseAdmissionStrategy,
  resolveIsPopupAuth,
  shouldReloadOnPopupAuthSync,
} from "./auth-flow";
import {
  AdmissionRequestError,
  HEARTBEAT_INTERVAL_MS,
  MAX_AUTH_RECOVERY_ATTEMPTS,
  MAX_CONSECUTIVE_HEARTBEAT_FAILURES,
  getRecoveryBackoffMs,
  isFatalAdmissionStatus,
  isSameJoinedSession,
  parseJwtExpMs,
  runWithTransientRetry,
  shouldKeepSessionAliveOnHeartbeatError,
} from "./bridge-recovery";
import { useConvexAuth } from "convex/react";
import { SignIn, SignInButton, useClerk } from "@clerk/nextjs";
import { useIsClerkBypassed } from "@/components/convex-client-provider";
import { Id } from "../../../../convex/_generated/dataModel";

function CollaborateInfinitySpinner({ isDark }: { isDark: boolean }) {
  return (
    <svg viewBox="0 0 180 96" fill="none" aria-hidden="true" className="w-20 h-11 mx-auto">
      <circle
        cx="65"
        cy="48"
        r="30"
        stroke={isDark ? "#38BDF8" : "#0A0F14"}
        strokeOpacity="0.25"
        strokeWidth="9"
      />
      <circle
        cx="115"
        cy="48"
        r="30"
        stroke={isDark ? "#7DD3FC" : "#0284C7"}
        strokeOpacity="0.28"
        strokeWidth="9"
      />
      <circle
        cx="65"
        cy="48"
        r="30"
        stroke={isDark ? "#38BDF8" : "#0284C7"}
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray="62 128"
        className="animate-spin"
        style={{ transformOrigin: "65px 48px", animationDuration: "2.2s" }}
      />
      <circle cx="90" cy="48" r="5" fill={isDark ? "#38BDF8" : "#0284C7"} />
    </svg>
  );
}

const AUTH_HANDOFF_KEY = "cv_collab_auth_handoff";
const AUTH_HANDOFF_TTL_MS = 5 * 60 * 1000;

interface CollabAuthHandoff {
  roomId: string;
  theme?: "dark" | "light";
  ticket?: string;
  isPopup?: boolean;
  ts: number;
}

function readAuthHandoff(): CollabAuthHandoff | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTH_HANDOFF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CollabAuthHandoff;
    if (!parsed?.roomId || typeof parsed.ts !== "number" || Date.now() - parsed.ts > AUTH_HANDOFF_TTL_MS) {
      window.localStorage.removeItem(AUTH_HANDOFF_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeAuthHandoff(data: Omit<CollabAuthHandoff, "ts">) {
  if (typeof window === "undefined" || !data.roomId) return;
  try {
    window.localStorage.setItem(AUTH_HANDOFF_KEY, JSON.stringify({ ...data, ts: Date.now() }));
  } catch {
    // ignore storage failures
  }
}

function CollaborateContent() {
  const searchParams = useSearchParams();
  const explicitRoomId =
    searchParams.get("roomId") || searchParams.get("room") || searchParams.get("session") || "";
  const [handoff] = useState<CollabAuthHandoff | null>(() => (explicitRoomId ? null : readAuthHandoff()));
  const roomId = explicitRoomId || handoff?.roomId || "";
  const isPopupAuthParam = searchParams.get("popupAuth") === "1";
  const isInIframe = typeof window !== "undefined" && window.self !== window.top;
  const [isPopupAuth] = useState(() => {
    let pendingPopupMatchesRoom = false;
    if (!isInIframe && typeof window !== "undefined" && roomId) {
      try {
        pendingPopupMatchesRoom = window.localStorage.getItem("cv_collab_pending_popup") === roomId;
      } catch {
        // ignore storage failure
      }
    }
    return resolveIsPopupAuth({
      isInIframe,
      isPopupAuthParam,
      hasExplicitRoomId: Boolean(explicitRoomId),
      handoffIsPopup: Boolean(handoff?.isPopup),
      pendingPopupMatchesRoom,
    });
  });
  const { signOut } = useClerk();
  const ticketRef = useRef("");
  const [ticketValue, setTicketValue] = useState(() => {
    if (typeof window === "undefined" || !roomId) return "";
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const fromHash = fragment.get("ticket") || "";
    if (fromHash) {
      ticketRef.current = fromHash;
      return fromHash;
    }
    try {
      const fromSession = window.sessionStorage.getItem(`cv_collab_ticket:${roomId}`) || "";
      if (fromSession) {
        ticketRef.current = fromSession;
        return fromSession;
      }
    } catch {
      // ignore storage errors
    }
    if (handoff?.roomId === roomId && handoff.ticket) {
      ticketRef.current = handoff.ticket;
      return handoff.ticket;
    }
    return "";
  });
  const { isAuthenticated, isLoading } = useConvexAuth();
  const [joinError, setJoinError] = useState("");
  const [authStalled, setAuthStalled] = useState(false);
  const [retry, setRetry] = useState(0);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const paramTheme = searchParams.get("theme");
    if (paramTheme === "light" || paramTheme === "dark") return paramTheme;
    if (handoff?.theme === "light" || handoff?.theme === "dark") return handoff.theme;
    if (typeof window !== "undefined") {
      try {
        const pageThemes = JSON.parse(window.localStorage.getItem("connectvee_page_themes") || "{}");
        if (pageThemes?.collaboration === "light" || pageThemes?.collaboration === "dark") {
          return pageThemes.collaboration;
        }
      } catch {
        // ignore storage parse failure
      }
      const saved = window.localStorage.getItem("connectvee_theme");
      if (saved === "light" || saved === "dark") return saved;
    }
    return "dark";
  });

  useEffect(() => {
    const paramTheme = searchParams.get("theme");
    if (paramTheme === "light" || paramTheme === "dark") {
      setTheme(paramTheme);
    }
  }, [searchParams]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.classList.toggle("light", theme === "light");
    document.documentElement.setAttribute("data-theme", theme);
    try {
      const current = JSON.parse(window.localStorage.getItem("connectvee_page_themes") || "{}") || {};
      window.localStorage.setItem(
        "connectvee_page_themes",
        JSON.stringify({ ...current, collaboration: theme }),
      );
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  const [joinedSession, setJoinedSession] = useState<{
    meetingId: Id<"meetings">;
    oderId: string;
    userName: string;
    meetingCode: string;
    authMode?: "clerk" | "ticket";
  } | null>(null);
  const [bridgeToken, setBridgeToken] = useState<string>("");
  const bridgeTokenRef = useRef<string>("");
  const ticketAttemptedRef = useRef<boolean>(false);

  // Extract & persist room ticket across React StrictMode double mounts and Clerk redirects before clearing hash
  useEffect(() => {
    if (!roomId) return;
    const storageKey = `cv_collab_ticket:${roomId}`;
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const fromHash = fragment.get("ticket");
    let resolvedTicket = ticketRef.current || "";
    if (fromHash) {
      resolvedTicket = fromHash;
      try {
        window.sessionStorage.setItem(storageKey, fromHash);
      } catch {
        // ignore storage errors
      }
    } else if (!resolvedTicket) {
      try {
        resolvedTicket = window.sessionStorage.getItem(storageKey) || "";
      } catch {
        // ignore storage errors
      }
      if (!resolvedTicket && handoff?.roomId === roomId && handoff.ticket) {
        resolvedTicket = handoff.ticket;
        try {
          window.sessionStorage.setItem(storageKey, resolvedTicket);
        } catch {
          // ignore storage errors
        }
      }
    }
    if (resolvedTicket) {
      ticketRef.current = resolvedTicket;
      setTicketValue(resolvedTicket);
      if (isInIframe) {
        // Never let a stale popup-auth marker block embedded ticket admission.
        try {
          if (window.localStorage.getItem("cv_collab_pending_popup") === roomId) {
            window.localStorage.removeItem("cv_collab_pending_popup");
          }
        } catch {
          // ignore storage errors
        }
      }
    }
    const urlParams = new URLSearchParams(window.location.search);
    let urlChanged = false;
    if (!urlParams.get("roomId")) {
      urlParams.set("roomId", roomId);
      urlParams.delete("room");
      urlParams.delete("session");
      urlChanged = true;
    }
    if (!urlParams.get("theme") && theme) {
      urlParams.set("theme", theme);
      urlChanged = true;
    }
    if (isPopupAuth && !urlParams.get("popupAuth")) {
      urlParams.set("popupAuth", "1");
      urlChanged = true;
    }
    if (fromHash || urlChanged) {
      const qs = urlParams.toString();
      history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    }
  }, [roomId, theme, isPopupAuth, handoff]);

  // Prevent infinite "Syncing room collaboration..." only when Clerk auth itself stalls
  // (never mask an active ticket-admission request, which has its own explicit timeout & error).
  useEffect(() => {
    if (joinedSession || joinError) {
      setAuthStalled(false);
      return;
    }
    const currentTicket = ticketRef.current || ticketValue;
    const isTicketFlowActive = Boolean(!isAuthenticated && roomId && currentTicket && isInIframe);
    if (isTicketFlowActive) {
      setAuthStalled(false);
      return;
    }
    setAuthStalled(false);
    const timer = setTimeout(() => setAuthStalled(true), isLoading ? 6000 : 8000);
    return () => clearTimeout(timer);
  }, [isLoading, joinedSession, joinError, isAuthenticated, roomId, ticketValue, isInIframe, retry]);

  useEffect(() => {
    setJoinedSession(null);
    setBridgeToken("");
    bridgeTokenRef.current = "";
    ticketAttemptedRef.current = false;
    setAuthStalled(false);
  }, [roomId, retry]);

  const activeTicket = ticketValue || ticketRef.current;

  const requestAdmission = React.useCallback(async (targetRoomId: string, ticket: string) => {
    const response = await fetch("/api/meeting-admission", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId: targetRoomId, ticket }),
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    const res = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(res?.error || `Collaboration admission failed (${response.status}).`);
    }
    return res;
  }, []);

  const refreshBridgeToken = React.useCallback(async (): Promise<string | null> => {
    if (!roomId) return null;
    const ticket = ticketRef.current || activeTicket;
    if (!ticket) return null;
    try {
      const res = await requestAdmission(roomId, ticket);
      if (typeof res?.bridgeToken === "string" && res.bridgeToken) {
        bridgeTokenRef.current = res.bridgeToken;
        setBridgeToken(res.bridgeToken);
        setJoinedSession({
          meetingId: res.meetingId,
          oderId: res.oderId,
          userName: res.userName,
          meetingCode: res.meetingCode,
          authMode: "ticket",
        });
        return res.bridgeToken;
      }
      return null;
    } catch {
      return null;
    }
  }, [roomId, activeTicket, requestAdmission]);

  useEffect(() => {
    if (!roomId || !isPopupAuth) return;
    writeAuthHandoff({ roomId, theme, ticket: ticketValue || ticketRef.current || undefined, isPopup: true });
    try {
      window.localStorage.setItem("cv_collab_pending_popup", roomId);
    } catch { /* ignore */ }
  }, [isPopupAuth, roomId, theme, ticketValue]);

  useEffect(() => {
    setJoinError("");
    const storageKey = roomId ? `cv_collab_ticket:${roomId}` : "";
    const fragment = typeof window !== "undefined" ? new URLSearchParams(window.location.hash.slice(1)) : null;
    const resolvedTicket =
      fragment?.get("ticket") ||
      ticketRef.current ||
      (() => {
        if (!storageKey) return "";
        try {
          return window.sessionStorage.getItem(storageKey) || "";
        } catch {
          return "";
        }
      })();

    const strategy = chooseAdmissionStrategy({
      isPopupAuth,
      isClerkAuthenticated: isAuthenticated,
      isClerkLoading: isLoading,
      isInIframe,
      roomId,
      ticket: resolvedTicket,
    });

    if (strategy === "skip") return;
    if (strategy === "missing-room") {
      setJoinError("No meeting room ID supplied.");
      return;
    }
    if (strategy === "missing-ticket") {
      setJoinError("Waiting for room admission ticket. Retry from the meeting room.");
      return;
    }

    if (resolvedTicket) ticketRef.current = resolvedTicket;
    let active = true;
    if (strategy === "ticket") ticketAttemptedRef.current = true;

    async function initSession() {
      const currentTicket = ticketRef.current || resolvedTicket;
      try {
        const res = await requestAdmission(roomId, currentTicket);
        if (!active) return;
        if (res?.authMode === "ticket" && typeof res.bridgeToken === "string" && res.bridgeToken) {
          bridgeTokenRef.current = res.bridgeToken;
          setBridgeToken(res.bridgeToken);
        } else {
          bridgeTokenRef.current = "";
          setBridgeToken("");
        }
        setJoinedSession(res);
        setJoinError("");
        setAuthStalled(false);
        try {
          window.localStorage.removeItem(AUTH_HANDOFF_KEY);
          window.localStorage.removeItem("cv_collab_pending_popup");
        } catch { /* ignore */ }
      } catch (err) {
        if (active) {
          bridgeTokenRef.current = "";
          setBridgeToken("");
          setJoinedSession(null);
          setAuthStalled(false);
          setJoinError(
            err instanceof Error && err.message
              ? err.message
              : "Could not join collaboration. Check that the host has opened it.",
          );
        }
      }
    }
    void initSession();
    const renewal = setInterval(initSession, 10_000);
    return () => {
      active = false;
      clearInterval(renewal);
    };
    // Depend only on stable auth/room signals so ticketValue sync or Clerk loading churn
    // does not abort an active embedded ticket-admission request mid-flight.
  }, [roomId, isAuthenticated, isLoading, isInIframe, isPopupAuth, retry, requestAdmission]);

  const standaloneUrl =
    typeof window !== "undefined"
      ? `${window.location.pathname}${(() => {
          const p = new URLSearchParams(window.location.search);
          p.delete("popupAuth");
          if (roomId && !p.get("roomId")) p.set("roomId", roomId);
          if (theme && !p.get("theme")) p.set("theme", theme);
          const qs = p.toString();
          return qs ? `?${qs}` : "";
        })()}${activeTicket ? `#ticket=${encodeURIComponent(activeTicket)}` : ""}`
      : "";

  const popupAuthUrl =
    typeof window !== "undefined"
      ? (() => {
          const p = new URLSearchParams(window.location.search);
          p.set("popupAuth", "1");
          if (roomId && !p.get("roomId")) p.set("roomId", roomId);
          if (theme && !p.get("theme")) p.set("theme", theme);
          return `${window.location.pathname}?${p.toString()}${activeTicket ? `#ticket=${encodeURIComponent(activeTicket)}` : ""}`;
        })()
      : "";

  const popupReturnUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}${popupAuthUrl.split("#")[0]}`
      : "";

  const standaloneReturnUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}${standaloneUrl.split("#")[0]}`
      : "";

  useEffect(() => {
    if (!isPopupAuth || !isAuthenticated) return;
    try {
      window.localStorage.removeItem("cv_collab_pending_popup");
      window.localStorage.setItem("cv_collab_auth_sync", JSON.stringify({ roomId, ts: Date.now() }));
    } catch { /* ignore */ }
    try {
      const bc = new BroadcastChannel("cv-collab-auth");
      bc.postMessage({ type: "cv-collab-auth-complete", roomId });
      bc.close();
    } catch { /* ignore */ }
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage({ type: "cv-collab-auth-complete", roomId }, window.location.origin);
      }
    } catch { /* ignore */ }
    const t = setTimeout(() => {
      try { window.close(); } catch { /* ignore */ }
    }, 350);
    return () => clearTimeout(t);
  }, [isPopupAuth, isAuthenticated, roomId]);

  const hasTicketAuthActive = Boolean(
    joinedSession && joinedSession.authMode === "ticket" && bridgeToken,
  );

  useEffect(() => {
    if (!shouldReloadOnPopupAuthSync({ isInIframe, hasActiveAuth: isAuthenticated || hasTicketAuthActive })) {
      return;
    }
    const refreshAuth = () => {
      if (standaloneUrl) {
        window.location.assign(standaloneUrl);
      } else {
        window.location.reload();
      }
    };
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel("cv-collab-auth");
      bc.onmessage = (ev) => {
        if (ev.data?.type === "cv-collab-auth-complete") refreshAuth();
      };
    } catch { /* ignore */ }
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === "cv_collab_auth_sync" && ev.newValue) refreshAuth();
    };
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin === window.location.origin && ev.data?.type === "cv-collab-auth-complete") {
        refreshAuth();
      }
    };
    const onFocus = () => {
      // Only retry when unauthenticated and not already running ticket admission.
      if (!ticketAttemptedRef.current && !hasTicketAuthActive) {
        setRetry((v) => v + 1);
      }
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("message", onMessage);
    window.addEventListener("focus", onFocus);
    return () => {
      if (bc) bc.close();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("message", onMessage);
      window.removeEventListener("focus", onFocus);
    };
  }, [isInIframe, isAuthenticated, hasTicketAuthActive, standaloneUrl]);

  const toggleThemeButton = (
    <button
      type="button"
      onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
      aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
      className="fixed bottom-3 right-3 z-50 px-3 py-1.5 rounded-full text-xs font-semibold border border-border bg-card/90 text-foreground backdrop-blur shadow-md hover:opacity-90 cursor-pointer"
    >
      {theme === "dark" ? "Light" : "Dark"}
    </button>
  );

  if (isPopupAuth && !isInIframe) {
    const isDark = theme === "dark";
    return (
      <div className="w-full min-h-screen bg-background text-foreground flex items-center justify-center p-4">
        {toggleThemeButton}
        {!isLoading && !isAuthenticated ? (
          <div className="flex flex-col items-center gap-3">
            <p className="text-xs text-muted-foreground">
              Sign in with your ConnectVee participant Clerk account to open the shared room document.
            </p>
            <SignIn
              routing="hash"
              forceRedirectUrl={popupReturnUrl}
              fallbackRedirectUrl={popupReturnUrl}
              signUpForceRedirectUrl={popupReturnUrl}
              signUpFallbackRedirectUrl={popupReturnUrl}
            />
          </div>
        ) : isAuthenticated ? (
          <div className="max-w-sm w-full rounded-[24px] border border-border bg-card p-6 text-center shadow-lg space-y-3">
            <CollaborateInfinitySpinner isDark={isDark} />
            <h2 className="text-base font-semibold text-foreground">Authentication Complete</h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Returning to the shared document in your meeting room...
            </p>
            {standaloneUrl && (
              <a
                href={standaloneUrl}
                onClick={() => {
                  try { window.localStorage.removeItem("cv_collab_pending_popup"); } catch { /* ignore */ }
                }}
                className="inline-block w-full py-2.5 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95"
              >
                Open Shared Document Here
              </a>
            )}
          </div>
        ) : (
          <div className="space-y-2.5 text-center">
            <CollaborateInfinitySpinner isDark={isDark} />
            <p className="text-xs text-muted-foreground">Completing Clerk sign-in...</p>
          </div>
        )}
      </div>
    );
  }

  const hasActiveAuth = Boolean(
    joinedSession && (isAuthenticated || (joinedSession.authMode === "ticket" && bridgeToken)),
  );
  const attemptingTicketAuth = Boolean(
    !isAuthenticated && roomId && activeTicket && !joinError && (isInIframe || ticketAttemptedRef.current),
  );

  if (!hasActiveAuth) {
    const isDark = theme === "dark";
    return (
      <div className="w-full h-screen bg-background text-foreground flex items-center justify-center p-4">
        {toggleThemeButton}
        <div className="max-w-sm w-full rounded-[24px] border border-border bg-card p-6 text-center shadow-lg space-y-3.5">
          {!isLoading && !isAuthenticated && !attemptingTicketAuth && !joinError ? (
            <>
              <CollaborateInfinitySpinner isDark={isDark} />
              <h2 className="text-base font-semibold text-foreground">
                Sign in to Collaborate
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Authenticate with Clerk to view shared documents and request edit access in this room.
              </p>
              {isInIframe ? (
                <button
                  type="button"
                  onClick={() => {
                    if (roomId) {
                      writeAuthHandoff({ roomId, theme, ticket: activeTicket || undefined, isPopup: true });
                      try { window.localStorage.setItem("cv_collab_pending_popup", roomId); } catch { /* ignore */ }
                    }
                    const win = window.open(
                      popupAuthUrl || standaloneUrl,
                      "connectvee-collab-auth",
                      "popup=yes,width=520,height=720",
                    );
                    if (!win && standaloneUrl) {
                      writeAuthHandoff({ roomId, theme, ticket: activeTicket || undefined, isPopup: false });
                      window.open(standaloneUrl, "_blank", "noopener,noreferrer");
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer"
                >
                  Sign in to open collaboration
                </button>
              ) : (
                <SignInButton
                  mode="modal"
                  forceRedirectUrl={standaloneReturnUrl || undefined}
                  fallbackRedirectUrl={standaloneReturnUrl || undefined}
                  signUpForceRedirectUrl={standaloneReturnUrl || undefined}
                  signUpFallbackRedirectUrl={standaloneReturnUrl || undefined}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (roomId) {
                        writeAuthHandoff({ roomId, theme, ticket: activeTicket || undefined, isPopup: false });
                      }
                    }}
                    className="w-full py-2.5 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer"
                  >
                    Sign in to open collaboration
                  </button>
                </SignInButton>
              )}
              {standaloneUrl && (
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => {
                    if (roomId) {
                      writeAuthHandoff({ roomId, theme, ticket: activeTicket || undefined, isPopup: false });
                    }
                  }}
                  className="block text-[11px] text-primary hover:underline pt-1"
                >
                  Or open collaboration in a new tab
                </a>
              )}
            </>
          ) : joinError ? (
            <div role="alert" className="space-y-3">
              <h2 className="text-sm font-semibold text-destructive">Collaboration Sync Unavailable</h2>
              <p className="text-xs text-muted-foreground leading-relaxed">{joinError}</p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  className="w-full py-2.5 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer"
                  onClick={() => setRetry((value) => value + 1)}
                >
                  Retry Connection
                </button>
                {(joinError.toLowerCase().includes("already linked") ||
                  joinError.toLowerCase().includes("identity mismatch")) && (
                  <button
                    type="button"
                    className="w-full py-2 px-4 rounded-full border border-border text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                    onClick={() => {
                      void signOut().then(() => setRetry((value) => value + 1));
                    }}
                  >
                    Switch Clerk Account
                  </button>
                )}
                {standaloneUrl && (
                  <a
                    href={standaloneUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-2 px-4 rounded-full border border-border text-xs font-medium text-foreground hover:bg-muted"
                  >
                    Open in New Tab
                  </a>
                )}
              </div>
            </div>
          ) : authStalled ? (
            <div role="alert" className="space-y-3">
              <h2 className="text-sm font-semibold text-foreground">Authentication Taking Longer Than Expected</h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Browser iframe cookie restrictions may be blocking Clerk session initialization. Retry or open in a dedicated tab.
              </p>
              <div className="flex flex-col gap-2">
                {isInIframe && (
                  <button
                    type="button"
                    onClick={() => {
                      if (roomId) {
                        writeAuthHandoff({ roomId, theme, ticket: activeTicket || undefined, isPopup: true });
                        try { window.localStorage.setItem("cv_collab_pending_popup", roomId); } catch { /* ignore */ }
                      }
                      const win = window.open(
                        popupAuthUrl || standaloneUrl,
                        "connectvee-collab-auth",
                        "popup=yes,width=520,height=720",
                      );
                      if (!win && standaloneUrl) {
                        writeAuthHandoff({ roomId, theme, ticket: activeTicket || undefined, isPopup: false });
                        window.open(standaloneUrl, "_blank", "noopener,noreferrer");
                      }
                    }}
                    className="w-full py-2.5 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer"
                  >
                    Sign in in Popup Window
                  </button>
                )}
                <button
                  type="button"
                  className={`w-full py-2.5 px-4 rounded-full text-xs font-semibold cursor-pointer ${
                    isInIframe
                      ? "border border-border text-foreground hover:bg-muted"
                      : "bg-primary text-primary-foreground hover:opacity-95"
                  }`}
                  onClick={() => setRetry((value) => value + 1)}
                >
                  Retry Sync
                </button>
                {standaloneUrl && (
                  <a
                    href={standaloneUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-2 px-4 rounded-full border border-border text-xs font-medium text-foreground hover:bg-muted"
                  >
                    Open in New Tab
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 py-2">
              <CollaborateInfinitySpinner isDark={isDark} />
              <p className="text-xs font-medium text-muted-foreground">Syncing room collaboration...</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  const activeSession = joinedSession!;
  const roomNode = (
    <CollaborationRoom
      sessionId={roomId}
      meetingId={activeSession.meetingId}
      meetingCode={activeSession.meetingCode}
      oderId={activeSession.oderId}
      userName={activeSession.userName}
      onLeave={() => {}}
    />
  );

  return (
    <div className="w-full h-screen bg-background text-foreground">
      {toggleThemeButton}
      {!isAuthenticated && activeSession.authMode === "ticket" && bridgeToken ? (
        <BridgeConvexProvider token={bridgeToken} refreshToken={refreshBridgeToken}>
          {roomNode}
        </BridgeConvexProvider>
      ) : (
        roomNode
      )}
    </div>
  );
}

export default function CollaboratePage() {
  const clerkBypassed = useIsClerkBypassed();
  return (
    <Suspense
      fallback={
        <div className="w-full h-screen bg-background flex items-center justify-center">
          <div className="text-muted-foreground text-sm animate-pulse">Loading collaboration...</div>
        </div>
      }
    >
      {clerkBypassed ? <CollaborateEmbeddedContent /> : <CollaborateContent />}
    </Suspense>
  );
}

// Embedded iframe ticket-only path: never mounts ClerkProvider or invokes Clerk hooks,
// so Clerk dev-browser handshake redirects on accounts.dev cannot loop inside iframes.
function CollaborateEmbeddedContent() {
  const searchParams = useSearchParams();
  const roomId =
    searchParams.get("roomId") || searchParams.get("room") || searchParams.get("session") || "";
  const ticketRef = useRef("");
  const [ticketValue, setTicketValue] = useState(() => {
    if (typeof window === "undefined" || !roomId) return "";
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const fromHash = fragment.get("ticket") || "";
    if (fromHash) {
      ticketRef.current = fromHash;
      return fromHash;
    }
    try {
      const fromSession = window.sessionStorage.getItem(`cv_collab_ticket:${roomId}`) || "";
      if (fromSession) {
        ticketRef.current = fromSession;
        return fromSession;
      }
    } catch {
      // ignore storage errors
    }
    return "";
  });
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const paramTheme = searchParams.get("theme");
    if (paramTheme === "light" || paramTheme === "dark") return paramTheme;
    if (typeof window !== "undefined") {
      try {
        const saved = window.localStorage.getItem("connectvee_theme");
        if (saved === "light" || saved === "dark") return saved;
      } catch {
        // ignore storage failure
      }
    }
    return "dark";
  });
  const [joinError, setJoinError] = useState("");
  const [recoveryError, setRecoveryError] = useState("");
  const [retry, setRetry] = useState(0);
  const [bridgeToken, setBridgeToken] = useState("");
  const [authEpoch, setAuthEpoch] = useState(0);
  const bridgeTokenRef = useRef("");
  const [joinedSession, setJoinedSession] = useState<{
    meetingId: Id<"meetings">;
    oderId: string;
    userName: string;
    meetingCode: string;
  } | null>(null);
  const joinedSessionRef = useRef<typeof joinedSession>(null);
  const refreshInFlightRef = useRef<Promise<string | null> | null>(null);
  const lastAdmissionErrorRef = useRef<{ status: number; fatal: boolean; message: string } | null>(null);
  const consecutiveHeartbeatFailuresRef = useRef(0);
  const authRecoveryAttemptsRef = useRef(0);
  const recoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountedRef = useRef(false);

  useEffect(() => {
    joinedSessionRef.current = joinedSession;
  }, [joinedSession]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (recoveryTimerRef.current) {
        clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const paramTheme = searchParams.get("theme");
    if (paramTheme === "light" || paramTheme === "dark") setTheme(paramTheme);
  }, [searchParams]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem("connectvee_theme", theme);
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  useEffect(() => {
    if (!roomId) return;
    const storageKey = `cv_collab_ticket:${roomId}`;
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const fromHash = fragment.get("ticket");
    if (fromHash) {
      ticketRef.current = fromHash;
      setTicketValue(fromHash);
      try {
        window.sessionStorage.setItem(storageKey, fromHash);
      } catch {
        // ignore storage errors
      }
      try {
        if (window.localStorage.getItem("cv_collab_pending_popup") === roomId) {
          window.localStorage.removeItem("cv_collab_pending_popup");
        }
      } catch {
        // ignore storage errors
      }
      const qs = new URLSearchParams(window.location.search).toString();
      history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    }
  }, [roomId]);

  const requestAdmission = React.useCallback(async (targetRoomId: string, ticket: string) => {
    const response = await fetch("/api/meeting-admission", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId: targetRoomId, ticket }),
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    const res = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = res?.error || `Collaboration admission failed (${response.status}).`;
      throw new AdmissionRequestError(message, response.status, isFatalAdmissionStatus(response.status));
    }
    return res;
  }, []);

  const applyAdmissionSession = React.useCallback((res: any) => {
    if (typeof res?.bridgeToken !== "string" || !res.bridgeToken) {
      throw new AdmissionRequestError(
        "Embedded collaboration token unavailable. Reopen Collaboration from the meeting room.",
        502,
        false,
      );
    }
    bridgeTokenRef.current = res.bridgeToken;
    setBridgeToken((prev) => (prev === res.bridgeToken ? prev : res.bridgeToken));
    const nextSession = {
      meetingId: res.meetingId as Id<"meetings">,
      oderId: res.oderId as string,
      userName: res.userName as string,
      meetingCode: res.meetingCode as string,
    };
    setJoinedSession((prev) => (isSameJoinedSession(prev, nextSession) ? prev : nextSession));
    joinedSessionRef.current = nextSession;
    consecutiveHeartbeatFailuresRef.current = 0;
    authRecoveryAttemptsRef.current = 0;
    lastAdmissionErrorRef.current = null;
    setJoinError("");
    setRecoveryError("");
    return res.bridgeToken as string;
  }, []);

  const refreshBridgeToken = React.useCallback(async (): Promise<string | null> => {
    const ticket = ticketRef.current;
    if (!roomId || !ticket) return null;
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }
    const promise = (async () => {
      try {
        const res = await runWithTransientRetry(
          () => requestAdmission(roomId, ticketRef.current || ticket),
          {
            shouldAbort: () => unmountedRef.current,
            onRetry: (attempt, delayMs, err) => {
              console.warn("[CollaborateEmbedded] Transient token refresh failure; retrying", {
                attempt,
                delayMs,
                status: err instanceof AdmissionRequestError ? err.status : 0,
              });
            },
          },
        );
        if (unmountedRef.current) return null;
        const freshToken = applyAdmissionSession(res);
        const expMs = parseJwtExpMs(freshToken);
        console.info("[CollaborateEmbedded] Refreshed bridge JWT", {
          expiresInSeconds: expMs ? Math.round((expMs - Date.now()) / 1000) : null,
        });
        return freshToken;
      } catch (err) {
        const status = err instanceof AdmissionRequestError ? err.status : 0;
        const fatal = err instanceof AdmissionRequestError ? err.fatal : false;
        const message =
          err instanceof Error && err.message
            ? err.message
            : "Could not refresh collaboration session.";
        lastAdmissionErrorRef.current = { status, fatal, message };
        console.warn("[CollaborateEmbedded] Bridge JWT refresh failed", { status, fatal, message });
        return null;
      } finally {
        refreshInFlightRef.current = null;
      }
    })();
    refreshInFlightRef.current = promise;
    return promise;
  }, [roomId, requestAdmission, applyAdmissionSession]);

  useEffect(() => {
    setJoinError("");
    setRecoveryError("");
    consecutiveHeartbeatFailuresRef.current = 0;
    authRecoveryAttemptsRef.current = 0;
    if (!roomId) {
      setJoinError("No meeting room ID supplied.");
      return;
    }
    const ticket =
      ticketRef.current ||
      (() => {
        try {
          return window.sessionStorage.getItem(`cv_collab_ticket:${roomId}`) || "";
        } catch {
          return "";
        }
      })();
    if (!ticket) {
      setJoinError("Waiting for room admission ticket. Reopen Collaboration from the meeting room.");
      return;
    }
    ticketRef.current = ticket;
    let active = true;

    async function runLeaseHeartbeat(isInitial: boolean) {
      try {
        const res = await requestAdmission(roomId, ticketRef.current || ticket);
        if (!active) return;
        applyAdmissionSession(res);
      } catch (err) {
        if (!active) return;
        const status = err instanceof AdmissionRequestError ? err.status : 0;
        const fatal = err instanceof AdmissionRequestError ? err.fatal : false;
        const message =
          err instanceof Error && err.message
            ? err.message
            : "Could not join collaboration. Check that the host has opened it.";
        const hasActiveSession = Boolean(joinedSessionRef.current);
        consecutiveHeartbeatFailuresRef.current += 1;
        const keepAlive =
          !isInitial &&
          shouldKeepSessionAliveOnHeartbeatError({
            hasActiveSession,
            fatal,
            consecutiveFailures: consecutiveHeartbeatFailuresRef.current,
            maxTransientFailures: MAX_CONSECUTIVE_HEARTBEAT_FAILURES,
          });
        console.warn("[CollaborateEmbedded] Lease heartbeat error", {
          isInitial,
          status,
          fatal,
          consecutiveFailures: consecutiveHeartbeatFailuresRef.current,
          keepAlive,
        });
        if (keepAlive) {
          return;
        }
        bridgeTokenRef.current = "";
        setBridgeToken("");
        setJoinedSession(null);
        joinedSessionRef.current = null;
        setJoinError(message);
      }
    }

    void runLeaseHeartbeat(true);
    const renewal = setInterval(() => {
      void runLeaseHeartbeat(false);
    }, HEARTBEAT_INTERVAL_MS);
    const handleOnline = () => {
      if (!active) return;
      console.info("[CollaborateEmbedded] Browser back online; renewing session");
      void refreshBridgeToken().then((fresh) => {
        if (active && fresh) {
          setAuthEpoch((v) => v + 1);
        }
      });
    };
    window.addEventListener("online", handleOnline);
    return () => {
      active = false;
      clearInterval(renewal);
      window.removeEventListener("online", handleOnline);
    };
  }, [roomId, retry, requestAdmission, applyAdmissionSession, refreshBridgeToken]);

  const handleAuthRejected = React.useCallback(() => {
    if (recoveryTimerRef.current) {
      clearTimeout(recoveryTimerRef.current);
      recoveryTimerRef.current = null;
    }
    const attempt = authRecoveryAttemptsRef.current;
    if (attempt >= MAX_AUTH_RECOVERY_ATTEMPTS) {
      const detail = lastAdmissionErrorRef.current?.message;
      setRecoveryError(
        detail || "Shared workspace authentication failed or expired. Retry Connection.",
      );
      return;
    }
    authRecoveryAttemptsRef.current = attempt + 1;
    void refreshBridgeToken().then((fresh) => {
      if (unmountedRef.current) return;
      if (fresh) {
        // Bump authEpoch so ConvexProviderWithAuth re-calls client.setAuth() on the singleton.
        setAuthEpoch((v) => v + 1);
        setRecoveryError("");
        return;
      }
      const lastErr = lastAdmissionErrorRef.current;
      if (lastErr?.fatal) {
        setRecoveryError(
          lastErr.message || "Collaboration access is no longer active. Reopen from the meeting room.",
        );
        return;
      }
      if (authRecoveryAttemptsRef.current >= MAX_AUTH_RECOVERY_ATTEMPTS) {
        setRecoveryError(
          lastErr?.message || "Could not reconnect to the shared workspace. Retry Connection.",
        );
        return;
      }
      const waitMs = getRecoveryBackoffMs(attempt);
      console.warn("[CollaborateEmbedded] Scheduling auth recovery retry", {
        attempt: authRecoveryAttemptsRef.current,
        waitMs,
      });
      recoveryTimerRef.current = setTimeout(() => {
        recoveryTimerRef.current = null;
        if (!unmountedRef.current) {
          handleAuthRejected();
        }
      }, waitMs);
    });
  }, [refreshBridgeToken]);

  const handleManualRetry = React.useCallback(() => {
    if (recoveryTimerRef.current) {
      clearTimeout(recoveryTimerRef.current);
      recoveryTimerRef.current = null;
    }
    authRecoveryAttemptsRef.current = 0;
    consecutiveHeartbeatFailuresRef.current = 0;
    setRecoveryError("");
    setJoinError("");
    setAuthEpoch((v) => v + 1);
    setRetry((v) => v + 1);
  }, []);

  const toggleThemeButton = (
    <button
      type="button"
      onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
      aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
      className="fixed bottom-3 right-3 z-50 px-3 py-1.5 rounded-full text-xs font-semibold border border-border bg-card/90 text-foreground backdrop-blur shadow-md hover:opacity-90 cursor-pointer"
    >
      {theme === "dark" ? "Light" : "Dark"}
    </button>
  );

  const activeTicket = ticketValue || ticketRef.current;
  const standaloneUrl =
    typeof window !== "undefined"
      ? `${window.location.pathname}?roomId=${encodeURIComponent(roomId)}&theme=${encodeURIComponent(theme)}${activeTicket ? `#ticket=${encodeURIComponent(activeTicket)}` : ""}`
      : "";

  if (!joinedSession || !bridgeToken) {
    const isDark = theme === "dark";
    return (
      <div className="w-full h-screen bg-background text-foreground flex items-center justify-center p-4">
        {toggleThemeButton}
        <div className="max-w-sm w-full rounded-[24px] border border-border bg-card p-6 text-center shadow-lg space-y-3.5">
          {joinError ? (
            <div role="alert" className="space-y-3">
              <h2 className="text-sm font-semibold text-destructive">Collaboration Sync Unavailable</h2>
              <p className="text-xs text-muted-foreground leading-relaxed">{joinError}</p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  className="w-full py-2.5 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer"
                  onClick={handleManualRetry}
                >
                  Retry Connection
                </button>
                {standaloneUrl && (
                  <a
                    href={standaloneUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-2 px-4 rounded-full border border-border text-xs font-medium text-foreground hover:bg-muted"
                  >
                    Open in New Tab
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 py-2">
              <CollaborateInfinitySpinner isDark={isDark} />
              <p className="text-xs font-medium text-muted-foreground">Syncing room collaboration...</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-screen bg-background text-foreground">
      {toggleThemeButton}
      <BridgeConvexProvider
        token={bridgeToken}
        refreshToken={refreshBridgeToken}
        authEpoch={authEpoch}
        onAuthRejected={handleAuthRejected}
        recoveryError={recoveryError}
        onRetry={handleManualRetry}
      >
        <CollaborationRoom
          sessionId={roomId}
          meetingId={joinedSession.meetingId}
          meetingCode={joinedSession.meetingCode}
          oderId={joinedSession.oderId}
          userName={joinedSession.userName}
          onLeave={() => {}}
        />
      </BridgeConvexProvider>
    </div>
  );
}
