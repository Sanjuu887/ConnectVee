"use client";

import { ReactNode, useCallback, useEffect, useMemo, useRef } from "react";
import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";

// Dedicated in-memory Convex client for embedded iframe ticket authentication.
// Never stores bridge JWTs in cookies or localStorage, and never affects Clerk routes.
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
  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const client = useMemo(() => new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!), []);
  useEffect(() => {
    return () => {
      void client.close();
    };
  }, [client]);

  const useBridgeAuth = useCallback(
    () => ({
      isLoading: false,
      isAuthenticated: Boolean(tokenRef.current),
      fetchAccessToken: async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
        if (forceRefreshToken) {
          const fresh = await refreshToken().catch(() => null);
          if (fresh) {
            tokenRef.current = fresh;
            return fresh;
          }
          return null;
        }
        return tokenRef.current || null;
      },
    }),
    [refreshToken],
  );

  return (
    <ConvexProviderWithAuth client={client} useAuth={useBridgeAuth}>
      {children}
    </ConvexProviderWithAuth>
  );
}
