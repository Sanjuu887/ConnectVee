"use client";

import { ReactNode } from "react";
import { ConvexClientProvider } from "@/components/convex-client-provider";

// Delegate to the authenticated Clerk + Convex provider so this module can
// never silently downgrade /meetings/collaborate to unauthenticated Convex access.
export function CollabConvexProvider({ children }: { children: ReactNode }) {
  return <ConvexClientProvider>{children}</ConvexClientProvider>;
}
