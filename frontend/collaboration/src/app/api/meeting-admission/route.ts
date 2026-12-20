import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../convex/_generated/api";
import { getCollabBridgePrivateKeyPem, signCollabBridgeJwt } from "@/lib/collab-bridge-jwt";

export async function POST(request: Request) {
  const { userId, getToken } = await auth();
  const { roomId, ticket } = await request.json().catch(() => ({}));
  if (
    typeof roomId !== "string" ||
    !/^[a-f0-9]{16}$/.test(roomId) ||
    typeof ticket !== "string" ||
    !ticket ||
    ticket.length > 128
  ) {
    if (!userId) {
      return Response.json(
        { error: "Sign in with Clerk or open Collaboration from the meeting room with a valid ticket." },
        { status: 401 },
      );
    }
    return Response.json(
      { error: "Missing or invalid room collaboration ticket. Reopen Collaboration from the meeting room." },
      { status: 400 },
    );
  }

  const secret = process.env.CONNECTVEE_COLLAB_BRIDGE_SECRET;
  if (!secret || secret.length < 32) {
    return Response.json({ error: "Collaboration bridge is not configured on the server." }, { status: 503 });
  }

  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!convexUrl) {
    return Response.json({ error: "Convex deployment URL is not configured." }, { status: 503 });
  }

  const ticketOnly = !userId;
  if (ticketOnly) {
    const privateKeyPem = getCollabBridgePrivateKeyPem();
    if (!privateKeyPem) {
      console.error(
        "[meeting-admission] Missing COLLAB_BRIDGE_JWT_PRIVATE_KEY for embedded collaboration ticket auth.",
      );
      return Response.json(
        {
          error:
            "Embedded collaboration ticket auth is not configured on the server. Set COLLAB_BRIDGE_JWT_PRIVATE_KEY on the Collaboration app and matching COLLAB_BRIDGE_JWT_ISSUER / COLLAB_BRIDGE_JWKS_DATA_URI on Convex.",
        },
        { status: 503 },
      );
    }
  }

  try {
    const backend = (process.env.CONNECTVEE_MEETING_BACKEND_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
    const verifyPayload = ticketOnly
      ? { ticket, auth_mode: "ticket" }
      : { ticket, clerk_subject: userId };

    const verified = await fetch(`${backend}/room/${roomId}/collaboration-verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Collab-Bridge": secret },
      body: JSON.stringify(verifyPayload),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });

    if (!verified.ok) {
      const detail = await verified.json().catch(() => ({}));
      return Response.json(
        { error: detail?.detail || "Meeting collaboration access denied." },
        { status: verified.status },
      );
    }

    const member = await verified.json();
    let claims: {
      room?: string;
      member?: string;
      name?: string;
      role?: "host" | "participant";
      clerk?: string;
      purpose?: string;
    };
    try {
      claims = JSON.parse(member.assertion);
    } catch {
      return Response.json({ error: "Invalid verification assertion." }, { status: 502 });
    }

    if (
      claims.room !== roomId ||
      (claims.purpose !== undefined && claims.purpose !== "collaboration-admission") ||
      typeof claims.clerk !== "string" ||
      !claims.clerk ||
      typeof claims.member !== "string" ||
      (claims.role !== "host" && claims.role !== "participant")
    ) {
      return Response.json({ error: "Verification assertion mismatch." }, { status: 403 });
    }

    let convexAuthToken: string;
    let bridgeToken: string | undefined;
    let bridgeExpiresAt: number | undefined;

    if (ticketOnly) {
      const minted = signCollabBridgeJwt({
        subject: claims.clerk,
        name: typeof claims.name === "string" && claims.name ? claims.name : "Participant",
        roomId: claims.room,
        memberId: claims.member,
        role: claims.role,
      });
      convexAuthToken = minted.token;
      bridgeToken = minted.token;
      bridgeExpiresAt = minted.expiresAt;
    } else {
      const clerkToken = await getToken({ template: "convex" });
      if (!clerkToken) {
        return Response.json(
          { error: "Clerk Convex authentication token unavailable. Verify the Clerk 'convex' JWT template." },
          { status: 401 },
        );
      }
      convexAuthToken = clerkToken;
    }

    const convex = new ConvexHttpClient(convexUrl);
    convex.setAuth(convexAuthToken);
    const session = await convex.mutation(api.meetings.getOrCreate, {
      assertion: member.assertion,
      signature: member.signature,
    });

    return Response.json(
      {
        ...session,
        authMode: ticketOnly ? "ticket" : "clerk",
        ...(bridgeToken ? { bridgeToken, bridgeExpiresAt } : {}),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const msg =
      err instanceof Error && err.message
        ? err.message
        : "Collaboration admission unavailable.";
    return Response.json({ error: msg }, { status: 503 });
  }
}
