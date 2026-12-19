import { isBridgeIdentity, isCurrentParticipant, requireClerkIdentity, requireIdentity, requireRoom } from "./roomAccess";
import { ConvexError, v } from "convex/values";
import { mutation, query, internalMutation, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";

async function deleteTableRowsByMeeting(ctx: MutationCtx, tableName: any, meetingId: Id<"meetings">) {
  try {
    const rows = await ctx.db
      .query(tableName)
      .withIndex("by_meeting_id", (q: any) => q.eq("meetingId", meetingId))
      .collect();
    for (const row of rows) {
      if (tableName === "pptImages" && (row as any).storageId && ctx.storage?.delete) {
        try {
          await ctx.storage.delete((row as any).storageId);
        } catch {
          // ignore already-deleted storage item
        }
      }
      await ctx.db.delete(row._id);
    }
    return rows;
  } catch {
    return [];
  }
}

export async function clearRoomIfEmpty(ctx: MutationCtx, meetingId: Id<"meetings">) {
  const meeting = await ctx.db.get(meetingId);
  if (!meeting) return false;
  const participants = await ctx.db
    .query("meetingParticipants")
    .withIndex("by_meeting_id", (q) => q.eq("meetingId", meetingId))
    .collect();
  const hasActive = participants.some((p) => isCurrentParticipant(meeting, p));
  if (hasActive) return false;

  const deletedFiles = await deleteTableRowsByMeeting(ctx, "meetingFiles", meetingId);
  for (const file of deletedFiles) {
    try {
      const cursors = await ctx.db
        .query("fileCursors")
        .withIndex("by_file_id", (q) => q.eq("fileId", file._id))
        .collect();
      for (const cursor of cursors) {
        await ctx.db.delete(cursor._id);
      }
    } catch {
      // ignore missing cursors table in mocks
    }
  }
  await deleteTableRowsByMeeting(ctx, "fileEditAccess", meetingId);
  await deleteTableRowsByMeeting(ctx, "fileAccessRequests", meetingId);
  await deleteTableRowsByMeeting(ctx, "accessRequests", meetingId);
  await deleteTableRowsByMeeting(ctx, "whiteboardData", meetingId);
  await deleteTableRowsByMeeting(ctx, "pptSlides", meetingId);
  await deleteTableRowsByMeeting(ctx, "pptImages", meetingId);
  await deleteTableRowsByMeeting(ctx, "chatMessages", meetingId);
  await ctx.db.patch(meetingId, { status: "ended", endedAt: Date.now(), documentId: undefined });
  return true;
}

// Generate a unique meeting code
function generateMeetingCode(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < 3; i++) {
    if (i > 0) code += "-";
    for (let j = 0; j < 4; j++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
  }
  return code;
}

// Generate a unique access request code
function generateRequestCode(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// Create a new meeting
export const create = mutation({
  args: {
    title: v.string(),
    documentId: v.optional(v.id("documents")),
  },
  handler: async (ctx, args) => {
    const user = await requireClerkIdentity(ctx);
    const hostId = user.subject;
    const hostName = user.name ?? "Host";
    const hostAvatar = user.pictureUrl;
    const organizationId = (user.organization_id ?? undefined) as string | undefined;
    if (args.documentId) {
      const doc = await ctx.db.get(args.documentId);
      if (!doc || (doc.ownerId !== user.subject && (!doc.organizationId || doc.organizationId !== organizationId)))
        throw new ConvexError("Document access denied");
    }

    const meetingCode = generateMeetingCode();

    const meetingId = await ctx.db.insert("meetings", {
      title: args.title,
      hostId,
      hostName,
      hostAvatar,
      meetingCode,
      documentId: args.documentId,
      status: "scheduled",
      organizationId,
      createdAt: Date.now(),
    });

    // Add host as participant
    await ctx.db.insert("meetingParticipants", {
      meetingId,
      oderId: hostId,
      userName: hostName,
      userAvatar: hostAvatar,
      role: "host",
      isActive: true,
      joinedAt: Date.now(),
    });

    return { meetingId, meetingCode, oderId: hostId, userName: hostName };
  },
});

// Start meeting
export const start = mutation({
  args: {
    meetingId: v.id("meetings"),
    hostId: v.optional(v.string()), // Allow passing hostId for anonymous users
  },
  handler: async (ctx, args) => {
    await requireRoom(ctx, args.meetingId);
    const meeting = await ctx.db.get(args.meetingId);
    if (!meeting) {
      throw new ConvexError("Meeting not found");
    }

    // Check authorization - either via auth or via hostId param
    const user = await ctx.auth.getUserIdentity();
    const requestHostId = user?.subject;

    if (!requestHostId || meeting.hostId !== requestHostId) {
      throw new ConvexError("Only the host can start the meeting");
    }

    await ctx.db.patch(args.meetingId, {
      status: "active",
      startedAt: Date.now(),
    });

    return { success: true };
  },
});

// End meeting
export const end = mutation({
  args: { meetingId: v.id("meetings") },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity();
    if (!user) {
      throw new ConvexError("Unauthorized");
    }

    await requireRoom(ctx, args.meetingId);
    const meeting = await ctx.db.get(args.meetingId);
    if (!meeting) {
      throw new ConvexError("Meeting not found");
    }

    if (meeting.hostId !== user.subject) {
      throw new ConvexError("Only the host can end the meeting");
    }

    await ctx.db.patch(args.meetingId, {
      status: "ended",
      endedAt: Date.now(),
    });

    // Mark all participants as inactive
    const participants = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", args.meetingId))
      .collect();

    for (const participant of participants) {
      await ctx.db.patch(participant._id, {
        isActive: false,
        leftAt: Date.now(),
      });
    }

    return { success: true };
  },
});

// Join meeting
export const join = mutation({
  args: { meetingCode: v.string() },
  handler: async (ctx, args) => {
    const user = await requireClerkIdentity(ctx);
    if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(args.meetingCode))
      throw new ConvexError("Integrated rooms require verified meeting admission");
    const oderId = user.subject;
    const userName = user.name ?? "Participant";
    const userAvatar = user.pictureUrl;

    const meetings = await ctx.db
      .query("meetings")
      .withIndex("by_meeting_code", (q) =>
        q.eq("meetingCode", args.meetingCode),
      )
      .collect();

    const meeting = meetings[0];
    if (!meeting) {
      throw new ConvexError("Meeting not found");
    }

    if (meeting.status === "ended") {
      throw new ConvexError("Meeting has ended");
    }

    // Check if user is already a participant
    const existingParticipant = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_and_user", (q) =>
        q.eq("meetingId", meeting._id).eq("oderId", oderId),
      )
      .first();

    if (existingParticipant) {
      // Rejoin if already a participant
      await ctx.db.patch(existingParticipant._id, {
        isActive: true,
        leftAt: undefined,
      });
      return {
        meetingId: meeting._id,
        role: existingParticipant.role,
        oderId,
        userName,
      };
    }

    // Determine role - host gets host role, others get viewer by default
    const role = user && meeting.hostId === user.subject ? "host" : "viewer";

    await ctx.db.insert("meetingParticipants", {
      meetingId: meeting._id,
      oderId,
      userName,
      userAvatar,
      role,
      isActive: true,
      joinedAt: Date.now(),
    });

    return { meetingId: meeting._id, role, oderId, userName };
  },
});

// Get or Create meeting by code
// Integrated meeting admission is available only through the trusted Next.js
// bridge, which verifies the live FastAPI membership and the Clerk account.
export const getOrCreate = mutation({
  args: { assertion: v.string(), signature: v.string() },
  handler: async (ctx, proof) => {
    const user = await requireIdentity(ctx);
    const secret = process.env.CONNECTVEE_COLLAB_BRIDGE_SECRET;
    if (!secret || secret.length < 32 || proof.assertion.length > 4096 || !/^[a-f0-9]{64}$/.test(proof.signature))
      throw new ConvexError("Verified meeting admission required");
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const signature = Uint8Array.from(proof.signature.match(/.{2}/g)!, pair => parseInt(pair, 16));
    if (!await crypto.subtle.verify("HMAC", key, signature, encoder.encode(proof.assertion)))
      throw new ConvexError("Invalid meeting admission signature");
    let claims;
    try { claims = JSON.parse(proof.assertion); } catch { throw new ConvexError("Invalid meeting admission"); }
    if (!claims || user.subject !== claims.clerk || !/^[a-f0-9]{16}$/.test(claims.room) ||
        typeof claims.name !== "string" || !/^(host|guest)-[a-f0-9]{24}$/.test(claims.member) ||
        !["host", "participant"].includes(claims.role) ||
        (claims.purpose !== undefined && claims.purpose !== "collaboration-admission") ||
        !Number.isFinite(claims.exp) ||
        claims.exp <= Date.now() || claims.exp > Date.now() + 15_000)
      throw new ConvexError("Invalid or expired meeting admission");
    if (isBridgeIdentity(user) && (user as any).collab_room !== claims.room)
      throw new ConvexError("Room access denied");
    const args = { meetingCode: claims.room as string, userName: claims.name as string,
      isHost: claims.role === "host", memberId: claims.member as string };
    const meetingCode = "integrated:" + args.meetingCode;
    const existingMeetings = await ctx.db
      .query("meetings")
      .withIndex("by_meeting_code", (q) => q.eq("meetingCode", meetingCode))
      .collect();
    let meeting = existingMeetings.find((m) => m.status !== "ended") ?? null;
    if (!meeting) {
      if (!args.isHost) throw new ConvexError("The host has not opened collaboration");
      const id = await ctx.db.insert("meetings", {
        title: "Collaboration Session", hostId: user.subject, hostName: args.userName,
        meetingCode, integratedRoom: true, status: "active", createdAt: Date.now(), startedAt: Date.now(),
      });
      meeting = await ctx.db.get(id);
    }
    if (!meeting || meeting.status === "ended" || !meeting.integratedRoom)
      throw new ConvexError("Room identity mismatch");

    let participant = await ctx.db.query("meetingParticipants").withIndex("by_meeting_and_user",
      q => q.eq("meetingId", meeting!._id).eq("oderId", user.subject)).first();

    // Seamlessly promote an iframe placeholder subject ("cv:<room>:<member>") when the
    // exact same verified participant later signs into Clerk in a standalone tab.
    if (!participant && !user.subject.startsWith("cv:")) {
      const roomParticipants = await ctx.db
        .query("meetingParticipants")
        .withIndex("by_meeting_id", (q) => q.eq("meetingId", meeting!._id))
        .collect();
      const placeholder = roomParticipants.find(
        (p) => p.bridgeMemberId === args.memberId && p.oderId.startsWith("cv:"),
      );
      if (placeholder) {
        const previousId = placeholder.oderId;
        await ctx.db.patch(placeholder._id, { oderId: user.subject });
        if (meeting.hostId === previousId && args.isHost) {
          await ctx.db.patch(meeting._id, { hostId: user.subject });
          meeting = { ...meeting, hostId: user.subject };
        }
        const files = await ctx.db
          .query("meetingFiles")
          .withIndex("by_meeting_id", (q) => q.eq("meetingId", meeting!._id))
          .collect();
        for (const f of files) {
          if (f.uploaderId === previousId) {
            await ctx.db.patch(f._id, { uploaderId: user.subject });
          }
        }
        const grants = await ctx.db
          .query("fileEditAccess")
          .withIndex("by_meeting_id", (q) => q.eq("meetingId", meeting!._id))
          .collect();
        for (const g of grants) {
          if (g.oderId === previousId) {
            await ctx.db.patch(g._id, { oderId: user.subject });
          }
        }
        participant = { ...placeholder, oderId: user.subject };
      }
    }

    if (args.isHost !== (meeting.hostId === user.subject))
      throw new ConvexError("Room identity mismatch");
    if (participant?.bridgeMemberId && participant.bridgeMemberId !== args.memberId)
      throw new ConvexError("Participant identity mismatch");
    const wasRevoked = Boolean(participant?.collaborationRevoked);
    const role: "host" | "editor" | "viewer" = args.isHost
      ? "host"
      : !wasRevoked && participant?.role === "editor"
        ? "editor"
        : "viewer";
    const values = { userName: args.userName, role, isActive: true, collaborationRevoked: false, bridgeMemberId: args.memberId,
      bridgeExpiresAt: claims.exp + 20_000 };
    let participantId;
    if (participant) {
      participantId = participant._id;
      await ctx.db.patch(participantId, values);
    } else participantId = await ctx.db.insert("meetingParticipants", {
      meetingId: meeting._id, oderId: user.subject, joinedAt: Date.now(), ...values,
    });
    // Expire the persisted lease too, so reactive queries lose access even
    // when no other document changes occur. An older scheduled job cannot
    // revoke a newer lease.
    await ctx.scheduler.runAt(values.bridgeExpiresAt, internal.meetings.expireBridgeMembership, {
      participantId, expectedExpiry: values.bridgeExpiresAt,
    });
    return { meetingId: meeting._id, role, oderId: user.subject, userName: args.userName, meetingCode: args.meetingCode };
  },
});

export const expireBridgeMembership = internalMutation({
  args: { participantId: v.id("meetingParticipants"), expectedExpiry: v.number() },
  handler: async (ctx, args) => {
    const participant = await ctx.db.get(args.participantId);
    if (participant?.bridgeExpiresAt === args.expectedExpiry && args.expectedExpiry <= Date.now()) {
      await ctx.db.patch(participant._id, { isActive: false, leftAt: Date.now() });
      await clearRoomIfEmpty(ctx, participant.meetingId);
    }
  },
});

export const leave = mutation({
  args: { meetingId: v.id("meetings") },
  handler: async (ctx, args) => {
    const { user } = await requireRoom(ctx, args.meetingId);
    const participant = await ctx.db.query("meetingParticipants").withIndex("by_meeting_and_user",
      q => q.eq("meetingId", args.meetingId).eq("oderId", user.subject)).first();
    if (participant) await ctx.db.patch(participant._id, { isActive: false, bridgeExpiresAt: 0, leftAt: Date.now() });
    await clearRoomIfEmpty(ctx, args.meetingId);
    return { success: true };
  },
});

// Get meeting by ID
export const getById = query({
  args: { meetingId: v.id("meetings") },
  handler: async (ctx, { meetingId }) => {
    await requireRoom(ctx, meetingId);
    const meeting = await ctx.db.get(meetingId);
    if (!meeting) {
      throw new ConvexError("Meeting not found");
    }
    return meeting;
  },
});

// Get meeting by code
export const getByCode = query({
  args: { meetingCode: v.string() },
  handler: async (ctx, { meetingCode }) => {
    await requireIdentity(ctx);
    if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(meetingCode)) return null;
    const meetings = await ctx.db
      .query("meetings")
      .withIndex("by_meeting_code", (q) => q.eq("meetingCode", meetingCode))
      .collect();

    return meetings[0] ?? null;
  },
});

// Get user's meetings
export const getUserMeetings = query({
  args: {},
  handler: async (ctx) => {
    const user = await ctx.auth.getUserIdentity();
    if (!user) {
      throw new ConvexError("Unauthorized");
    }

    const meetings = await ctx.db
      .query("meetings")
      .withIndex("by_host_id", (q) => q.eq("hostId", user.subject))
      .order("desc")
      .collect();

    return meetings;
  },
});

// Get active meetings for organization
export const getOrganizationMeetings = query({
  args: {},
  handler: async (ctx) => {
    const user = await ctx.auth.getUserIdentity();
    if (!user) {
      throw new ConvexError("Unauthorized");
    }

    const organizationId = (user.organization_id ?? undefined) as
      | string
      | undefined;
    if (!organizationId) {
      return [];
    }

    const meetings = await ctx.db
      .query("meetings")
      .withIndex("by_organization_id", (q) =>
        q.eq("organizationId", organizationId),
      )
      .filter((q) => q.neq(q.field("status"), "ended"))
      .collect();

    return meetings;
  },
});

// Get meeting participants
export const getParticipants = query({
  args: { meetingId: v.id("meetings") },
  handler: async (ctx, { meetingId }) => {
    await requireRoom(ctx, meetingId);
    const participants = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", meetingId))
      .collect();

    return participants.filter((p) => p.isActive);
  },
});

// Get current user's role in meeting
export const getUserRole = query({
  args: { meetingId: v.id("meetings"), userId: v.optional(v.string()) },
  handler: async (ctx, { meetingId, userId }) => {
    const user = await ctx.auth.getUserIdentity();
    const resolvedUserId = user?.subject;

    if (!resolvedUserId) {
      return null;
    }

    const participant = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_and_user", (q) =>
        q.eq("meetingId", meetingId).eq("oderId", resolvedUserId),
      )
      .first();

    if (!participant?.isActive) return null;
    await requireRoom(ctx, meetingId);
    return participant.role;
  },
});

// Share document in meeting
export const shareDocument = mutation({
  args: {
    meetingId: v.id("meetings"),
    documentId: v.id("documents"),
  },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity();
    if (!user) {
      throw new ConvexError("Unauthorized");
    }

    await requireRoom(ctx, args.meetingId);
    const meeting = await ctx.db.get(args.meetingId);
    if (!meeting) {
      throw new ConvexError("Meeting not found");
    }

    const document = await ctx.db.get(args.documentId);
    if (!document || (document.ownerId !== user.subject &&
        (!document.organizationId || document.organizationId !== user.organization_id)))
      throw new ConvexError("Document access denied");
    // Any participant can share a document
    const participant = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_and_user", (q) =>
        q.eq("meetingId", args.meetingId).eq("oderId", user.subject),
      )
      .first();

    if (!participant || !participant.isActive) {
      throw new ConvexError("You are not a participant in this meeting");
    }

    await ctx.db.patch(args.meetingId, {
      documentId: args.documentId,
    });

    return { success: true };
  },
});

// Stop sharing document
export const stopSharingDocument = mutation({
  args: { meetingId: v.id("meetings") },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity();
    if (!user) {
      throw new ConvexError("Unauthorized");
    }

    await requireRoom(ctx, args.meetingId);
    const meeting = await ctx.db.get(args.meetingId);
    if (!meeting) {
      throw new ConvexError("Meeting not found");
    }

    if (meeting.hostId !== user.subject) {
      throw new ConvexError("Only the host can stop sharing");
    }

    await ctx.db.patch(args.meetingId, {
      documentId: undefined,
    });

    // Reset all non-host participants to viewer
    const participants = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", args.meetingId))
      .collect();

    for (const participant of participants) {
      if (participant.role !== "host") {
        await ctx.db.patch(participant._id, { role: "viewer" });
      }
    }

    return { success: true };
  },
});

export const revokeCollaborationAccess = mutation({
  args: {
    meetingId: v.id("meetings"),
    targetUserId: v.optional(v.string()),
    bridgeMemberId: v.optional(v.string()),
  },
  handler: async (ctx, { meetingId, targetUserId, bridgeMemberId }) => {
    const { user, host } = await requireRoom(ctx, meetingId);
    if (!host) throw new ConvexError("Only the host can revoke collaboration access");
    const allParticipants = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", meetingId))
      .collect();
    const target = allParticipants.find(
      (p) =>
        p.role !== "host" &&
        ((targetUserId && p.oderId === targetUserId) ||
          (bridgeMemberId && p.bridgeMemberId === bridgeMemberId)),
    );
    if (!target || target.oderId === user.subject) {
      return { success: true, updated: false };
    }
    await ctx.db.patch(target._id, {
      collaborationRevoked: true,
      role: "viewer",
      isActive: false,
      bridgeExpiresAt: 0,
      leftAt: Date.now(),
    });
    const fileGrants = await ctx.db
      .query("fileEditAccess")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", meetingId))
      .collect();
    for (const grant of fileGrants) {
      if (grant.oderId === target.oderId && grant.canEdit) {
        await ctx.db.patch(grant._id, { canEdit: false });
      }
    }
    const reqs = await ctx.db
      .query("accessRequests")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", meetingId))
      .collect();
    for (const req of reqs) {
      if (req.oderId === target.oderId && req.status === "pending") {
        await ctx.db.patch(req._id, { status: "denied", respondedAt: Date.now(), respondedBy: user.subject });
      }
    }
    return { success: true, updated: true };
  },
});

export const restoreCollaborationAccess = mutation({
  args: {
    meetingId: v.id("meetings"),
    targetUserId: v.optional(v.string()),
    bridgeMemberId: v.optional(v.string()),
  },
  handler: async (ctx, { meetingId, targetUserId, bridgeMemberId }) => {
    const { host } = await requireRoom(ctx, meetingId);
    if (!host) throw new ConvexError("Only the host can restore collaboration access");
    const allParticipants = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", meetingId))
      .collect();
    const target = allParticipants.find(
      (p) =>
        p.role !== "host" &&
        ((targetUserId && p.oderId === targetUserId) ||
          (bridgeMemberId && p.bridgeMemberId === bridgeMemberId)),
    );
    if (!target) return { success: true, updated: false };
    await ctx.db.patch(target._id, {
      collaborationRevoked: false,
      role: "viewer",
    });
    return { success: true, updated: true };
  },
});
