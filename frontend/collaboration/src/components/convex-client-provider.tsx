"use client";

import { ReactNode, Component, ErrorInfo, createContext, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { isEmbeddedTicketSession } from "@/app/meetings/collaborate/auth-flow";

const convex = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

const ClerkBypassContext = createContext(false);

export function useIsClerkBypassed(): boolean {
  return useContext(ClerkBypassContext);
}

// Authentication errors must not silently switch the app into anonymous mode.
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
  componentDidCatch(error: Error, _errorInfo: ErrorInfo) {
    console.warn("[ConvexClientProvider] Authentication initialization failed", error.name);
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isCollaborateRoute = Boolean(pathname?.startsWith("/meetings/collaborate"));
  const [collabMode, setCollabMode] = useState<"pending" | "embedded-ticket" | "clerk">(() =>
    isCollaborateRoute ? "pending" : "clerk",
  );

  useEffect(() => {
    if (!isCollaborateRoute) {
      setCollabMode("clerk");
      return;
    }
    const isInIframe = window.self !== window.top;
    const params = new URLSearchParams(window.location.search);
    const roomId = params.get("roomId") || params.get("room") || params.get("session") || "";
    let storedTicket = "";
    if (roomId) {
      try {
        storedTicket = window.sessionStorage.getItem(`cv_collab_ticket:${roomId}`) || "";
      } catch {
        // ignore storage restrictions in cross-origin iframes
      }
    }
    const embedded = isEmbeddedTicketSession({
      pathname: window.location.pathname,
      isInIframe,
      search: window.location.search,
      hash: window.location.hash,
      storedTicket,
    });
    setCollabMode(embedded ? "embedded-ticket" : "clerk");
  }, [isCollaborateRoute]);

  // On /meetings/collaborate, defer ClerkProvider until the client checks whether
  // this is an embedded ticket session, so Clerk's dev-browser handshake never runs
  // (or redirect-loops) inside cross-origin Meeting iframes.
  if (isCollaborateRoute && collabMode === "pending") {
    return (
      <div className="w-full h-screen bg-background flex items-center justify-center">
        <div className="text-muted-foreground text-sm animate-pulse">Loading collaboration...</div>
      </div>
    );
  }

  if (isCollaborateRoute && collabMode === "embedded-ticket") {
    return <ClerkBypassContext.Provider value={true}>{children}</ClerkBypassContext.Provider>;
  }

  return (
    <ClerkBypassContext.Provider value={false}>
      <ClerkErrorBoundary
        fallback={
          <div role="alert" className="p-6 text-center">
            Collaboration authentication is unavailable. Check your Clerk configuration and reload.
          </div>
        }
      >
        <ClerkProvider publishableKey={process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY!}>
          <ConvexProviderWithClerk useAuth={useAuth} client={convex}>
            {children}
          </ConvexProviderWithClerk>
        </ClerkProvider>
      </ClerkErrorBoundary>
    </ClerkBypassContext.Provider>
  );
}
