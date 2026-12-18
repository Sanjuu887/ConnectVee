import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../convex/_generated/api";

export async function POST(request: Request) {
  const { userId, getToken } = await auth();
  if (!userId) return Response.json({ error: "Sign in with Clerk to enter Collaboration." }, { status: 401 });

  const { roomId, ticket } = await request.json().catch(() => ({}));
  if (
    typeof roomId !== "string" ||
    !/^[a-f0-9]{16}$/.test(roomId) ||
    typeof ticket !== "string" ||
    !ticket ||
    ticket.length > 128
  ) {
    return Response.json(
      { error: "Missing or invalid room collaboration ticket. Reopen Collaboration from the meeting room." },
      { status: 400 },
    );
  }

  const secret = process.env.CONNECTVEE_COLLAB_BRIDGE_SECRET;
  if (!secret || secret.length < 32) {
    return Response.json({ error: "Collaboration bridge is not configured on the server." }, { status: 503 });
  }

  try {
    const backend = process.env.CONNECTVEE_MEETING_BACKEND_URL || "http://127.0.0.1:8000";
    const verified = await fetch(`${backend}/room/${roomId}/collaboration-verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Collab-Bridge": secret },
      body: JSON.stringify({ ticket, clerk_subject: userId }),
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
    const token = await getToken({ template: "convex" });
    if (!token) {
      return Response.json(
        { error: "Clerk Convex authentication token unavailable. Verify the Clerk 'convex' JWT template." },
        { status: 401 },
      );
    }

    const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
    if (!convexUrl) {
      return Response.json({ error: "Convex deployment URL is not configured." }, { status: 503 });
    }

    const convex = new ConvexHttpClient(convexUrl);
    convex.setAuth(token);
    const session = await convex.mutation(api.meetings.getOrCreate, {
      assertion: member.assertion,
      signature: member.signature,
    });
    return Response.json(session, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const msg =
      err instanceof Error && err.message
        ? err.message
        : "Collaboration admission unavailable.";
    return Response.json({ error: msg }, { status: 503 });
  }
}
