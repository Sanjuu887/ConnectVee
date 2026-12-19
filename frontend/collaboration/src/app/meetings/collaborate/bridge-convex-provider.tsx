"use client";

import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ConvexProviderWithAuth, ConvexReactClient, useConvexAuth } from "convex/react";

let bridgeClient: ConvexReactClient | null = null;
let bridgeClientUrl: string | null = null;

export function getBridgeConvexClient(
  url: string = process.env.NEXT_PUBLIC_CONVEX_URL!,
): ConvexReactClient {
  if (!bridgeClient || bridgeClientUrl !== url) {
    bridgeClient = new ConvexReactClient(url);
    bridgeClientUrl = url;
  }
  return bridgeClient;
}

function BridgeAuthGate({
  client,
  onAuthRejected,
  recoveryError,
  onRetry,
  children,
}: {
  client: ConvexReactClient;
  onAuthRejected?: () => void;
  recoveryError?: string;
  onRetry?: () => void;
  children: ReactNode;
}) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const hasAuthenticatedOnceRef = useRef(false);
  const rejectedRef = useRef(false);
  const [wsConnected, setWsConnected] = useState(true);

  if (isAuthenticated) {
    hasAuthenticatedOnceRef.current = true;
  }

  useEffect(() => {
    if (isAuthenticated) {
      if (rejectedRef.current) {
        console.info("[BridgeConvexProvider] Shared workspace authentication restored");
      }
      rejectedRef.current = false;
      return;
    }
    if (!isLoading && !isAuthenticated && !rejectedRef.current) {
      rejectedRef.current = true;
      console.warn("[BridgeConvexProvider] Convex authentication dropped; triggering recovery", {
        hasAuthenticatedOnce: hasAuthenticatedOnceRef.current,
        isWebSocketConnected:
          typeof client.connectionState === "function"
            ? Boolean(client.connectionState()?.isWebSocketConnected)
            : null,
      });
      onAuthRejected?.();
    }
  }, [isLoading, isAuthenticated, onAuthRejected, client]);

  useEffect(() => {
    if (typeof client.connectionState !== "function") return;
    const syncConnection = () => {
      try {
        const connected = Boolean(client.connectionState()?.isWebSocketConnected);
        setWsConnected((prev) => (prev === connected ? prev : connected));
      } catch {
        // ignore transient connection inspection failures
      }
    };
    syncConnection();
    const timer = setInterval(syncConnection, 2000);
    const onOnline = () => syncConnection();
    const onOffline = () => setWsConnected(false);
    if (typeof window !== "undefined") {
      window.addEventListener("online", onOnline);
      window.addEventListener("offline", onOffline);
    }
    return () => {
      clearInterval(timer);
      if (typeof window !== "undefined") {
        window.removeEventListener("online", onOnline);
        window.removeEventListener("offline", onOffline);
      }
    };
  }, [client]);

  // Fatal recovery failure after retries exhausted (or revoked/expired ticket)
  if (recoveryError && !isAuthenticated) {
    return (
      <div className="w-full h-screen bg-background text-foreground flex items-center justify-center p-4">
        <div
          role="alert"
          className="max-w-sm w-full rounded-[24px] border border-border bg-card p-6 text-center shadow-lg space-y-3"
        >
          <h2 className="text-sm font-semibold text-destructive">Shared Workspace Disconnected</h2>
          <p className="text-xs text-muted-foreground leading-relaxed">{recoveryError}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="w-full py-2.5 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 cursor-pointer"
            >
              Retry Connection
            </button>
          )}
        </div>
      </div>
    );
  }

  // Before the very first confirmed Convex auth, block children so room queries
  // never fire unauthenticated.
  if (!hasAuthenticatedOnceRef.current && !isAuthenticated) {
    return (
      <div className="w-full h-screen bg-background text-foreground flex items-center justify-center p-4">
        <div className="max-w-sm w-full rounded-[24px] border border-border bg-card p-6 text-center shadow-lg space-y-2.5">
          <div className="w-6 h-6 mx-auto rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <p className="text-xs font-medium text-muted-foreground">
            {isLoading ? "Authenticating shared workspace..." : "Reconnecting shared workspace..."}
          </p>
        </div>
      </div>
    );
  }

  // After initial auth succeeded, NEVER unmount CollaborationRoom on temporary
  // WebSocket drops or JWT refreshes — show a non-blocking banner so unsaved
  // document edits and whiteboard state are preserved.
  const showReconnectingBanner = !isAuthenticated || !wsConnected;
  return (
    <>
      {showReconnectingBanner && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full border border-border bg-card/95 px-4 py-1.5 text-xs font-medium text-foreground shadow-md backdrop-blur"
        >
          <span className="w-3 h-3 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <span>
            {recoveryError
              ? recoveryError
              : "Reconnecting shared workspace... Your edits are preserved."}
          </span>
        </div>
      )}
      {children}
    </>
  );
}

// Dedicated in-memory Convex client for embedded iframe ticket authentication.
// Never stores bridge JWTs in cookies or localStorage, never affects Clerk routes,
// never calls client.close() during React rerenders/remounts, gates initial mount
// until Convex confirms the RS256 JWT, and preserves mounted workspace state across
// temporary disconnects and JWT refreshes.
export function BridgeConvexProvider({
  token,
  refreshToken,
  authEpoch = 0,
  onAuthRejected,
  recoveryError,
  onRetry,
  children,
}: {
  token: string;
  refreshToken: () => Promise<string | null>;
  authEpoch?: number;
  onAuthRejected?: () => void;
  recoveryError?: string;
  onRetry?: () => void;
  children: ReactNode;
}) {
  const tokenRef = useRef(token);
  const refreshTokenRef = useRef(refreshToken);

  tokenRef.current = token;
  refreshTokenRef.current = refreshToken;

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    refreshTokenRef.current = refreshToken;
  }, [refreshToken]);

  const client = getBridgeConvexClient();

  // Keep identity stable across normal 10s lease heartbeats (authEpoch unchanged).
  // Incrementing authEpoch after an auth drop forces ConvexProviderWithAuth to call
  // client.setAuth() again with the newly refreshed JWT on the same live singleton.
  const fetchAccessToken = useCallback(
    async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
      if (forceRefreshToken) {
        console.info("[BridgeConvexProvider] Refreshing bridge JWT", { authEpoch });
        const fresh = await refreshTokenRef.current().catch((err) => {
          console.warn("[BridgeConvexProvider] Bridge JWT refresh threw", {
            message: err instanceof Error ? err.message : "unknown",
          });
          return null;
        });
        if (fresh) {
          tokenRef.current = fresh;
          return fresh;
        }
        console.warn("[BridgeConvexProvider] Bridge JWT refresh returned no token", { authEpoch });
        return null;
      }
      return tokenRef.current || null;
    },
    [authEpoch],
  );

  const isAuthenticated = Boolean(token);

  const useBridgeAuth = useCallback(
    () => ({
      isLoading: false,
      isAuthenticated,
      fetchAccessToken,
    }),
    [isAuthenticated, fetchAccessToken],
  );

  return (
    <ConvexProviderWithAuth client={client} useAuth={useBridgeAuth}>
      <BridgeAuthGate
        client={client}
        onAuthRejected={onAuthRejected}
        recoveryError={recoveryError}
        onRetry={onRetry}
      >
        {children}
      </BridgeAuthGate>
    </ConvexProviderWithAuth>
  );
}
