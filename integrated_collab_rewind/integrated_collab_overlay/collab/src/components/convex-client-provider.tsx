"use client";

import { ReactNode, Component, ErrorInfo } from "react";
import { FullscreenLoader } from "./fullscreen-loader";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ClerkProvider, useAuth, SignIn } from "@clerk/nextjs";
import {
  ConvexReactClient,
  ConvexProvider,
  Authenticated,
  Unauthenticated,
  AuthLoading,
} from "convex/react";

const convex = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

// Detect if we're on a LAN/non-localhost address where Clerk dev keys won't work
function isNonLocalhostOrigin(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return host !== "localhost" && host !== "127.0.0.1" && host !== "::1";
}

// Error boundary that catches Clerk initialization failures (e.g. on LAN IPs)
class ClerkErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode; fallback: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.warn(
      "[ConvexClientProvider] Clerk failed to initialize (likely LAN/non-localhost access). Falling back to unauthenticated mode.",
      error.message,
    );
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

// Plain Convex provider without Clerk auth — used as fallback on LAN
function PlainConvexProvider({ children }: { children: ReactNode }) {
  return <ConvexProvider client={convex}>{children}</ConvexProvider>;
}

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  // On non-localhost origins, Clerk dev keys will fail with 401.
  // Skip Clerk entirely and use a plain Convex provider.
  if (isNonLocalhostOrigin()) {
    return <PlainConvexProvider>{children}</PlainConvexProvider>;
  }

  return (
    <ClerkErrorBoundary
      fallback={<PlainConvexProvider>{children}</PlainConvexProvider>}
    >
      <ClerkProvider
        publishableKey={process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY!}
      >
        <ConvexProviderWithClerk useAuth={useAuth} client={convex}>
          {children}
        </ConvexProviderWithClerk>
      </ClerkProvider>
    </ClerkErrorBoundary>
  );
}
