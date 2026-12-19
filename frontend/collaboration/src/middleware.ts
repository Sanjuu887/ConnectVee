import { NextResponse } from "next/server";
import type { NextFetchEvent, NextRequest } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isPublicRoute = createRouteMatcher([
  "/meetings/collaborate(.*)",
  "/api/meeting-admission",
]);

const clerkHandler = clerkMiddleware(async (auth, req) => {
  if (!isPublicRoute(req)) {
    await auth.protect();
  }
});

// Embedded Meeting iframes authenticate via room-scoped ticket (#ticket=...) and
// cannot persist Clerk dev-browser cookies across sites. Skip clerkMiddleware
// completely for iframe navigations to /meetings/collaborate so Clerk never
// emits a 307 handshake redirect loop to accounts.dev before the page boots.
export default function middleware(req: NextRequest, event: NextFetchEvent) {
  const pathname = req.nextUrl.pathname;
  const isCollaboratePage =
    pathname === "/meetings/collaborate" || pathname.startsWith("/meetings/collaborate/");
  const secFetchDest = req.headers?.get("sec-fetch-dest")?.toLowerCase() ?? "";
  if (isCollaboratePage && secFetchDest === "iframe") {
    return NextResponse.next();
  }
  return clerkHandler(req, event);
}

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
