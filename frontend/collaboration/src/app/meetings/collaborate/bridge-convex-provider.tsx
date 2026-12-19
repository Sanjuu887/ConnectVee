"use client";

import { ReactNode, useCallback, useEffect, useRef } from "react";
import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";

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

// Dedicated in-memory Convex client for embedded iframe ticket authentication.
// Never stores bridge JWTs in cookies or localStorage, never affects Clerk routes,
// and never calls client.close() during React rerenders, StrictMode remounts, or
// auth transitions (ConvexProviderWithAuth already manages setAuth/clearAuth).
export function BridgeConvexProvider({
  token,
  refreshToken,
  children,
}: {
  token: string;
  refreshToken: () => Promise<string | null>;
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
      {children}
    </ConvexProviderWithAuth>
  );
}
