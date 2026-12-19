"use client";

import { ReactNode, useCallback, useEffect, useRef } from "react";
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
  onAuthRejected,
  children,
}: {
  onAuthRejected?: () => void;
  children: ReactNode;
}) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const rejectedRef = useRef(false);

  useEffect(() => {
    if (isAuthenticated) {
      rejectedRef.current = false;
      return;
    }
    if (!isLoading && !isAuthenticated && !rejectedRef.current) {
      rejectedRef.current = true;
      onAuthRejected?.();
    }
  }, [isLoading, isAuthenticated, onAuthRejected]);

  if (!isAuthenticated) {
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

  return <>{children}</>;
}

// Dedicated in-memory Convex client for embedded iframe ticket authentication.
// Never stores bridge JWTs in cookies or localStorage, never affects Clerk routes,
// never calls client.close() during React rerenders/remounts, and gates children
// until Convex confirms the RS256 JWT so queries never fire unauthenticated.
export function BridgeConvexProvider({
  token,
  refreshToken,
  onAuthRejected,
  children,
}: {
  token: string;
  refreshToken: () => Promise<string | null>;
  onAuthRejected?: () => void;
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

  const fetchAccessToken = useCallback(
    async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
      if (forceRefreshToken) {
        const fresh = await refreshTokenRef.current().catch(() => null);
        if (fresh) {
          tokenRef.current = fresh;
          return fresh;
        }
        return null;
      }
      return tokenRef.current || null;
    },
    [],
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
      <BridgeAuthGate onAuthRejected={onAuthRejected}>{children}</BridgeAuthGate>
    </ConvexProviderWithAuth>
  );
}
