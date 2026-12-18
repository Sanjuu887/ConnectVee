import { requireRoom, isCurrentParticipant } from "./roomAccess";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";

// Generate a unique access request code
function generateRequestCode(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// Request edit access
export const requestEditAccess = mutation({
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

    if (meeting.status !== "active") {
      throw new ConvexError("Meeting is not active");
    }

    // Check if user is a participant
    const participant = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_and_user", (q) =>
        q.eq("meetingId", args.meetingId).eq("oderId", user.subject)
      )
      .first();

    if (!participant || !participant.isActive) {
      throw new ConvexError("You are not a participant in this meeting");
    }

    // Check if user already has edit access
    if (participant.role === "host" || participant.role === "editor") {
      throw new ConvexError("You already have edit access");
    }

    // Check for existing pending request
    const existingRequest = await ctx.db
      .query("accessRequests")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", args.meetingId))
      .filter((q) =>
        q.and(
          q.eq(q.field("oderId"), user.subject),
          q.eq(q.field("status"), "pending")
        )
      )
      .first();

    if (existingRequest) {
      return { requestId: existingRequest._id, requestCode: existingRequest.requestCode };
    }

    const requestCode = generateRequestCode();

    const requestId = await ctx.db.insert("accessRequests", {
      meetingId: args.meetingId,
      oderId: user.subject,
      userName: user.name ?? "Anonymous",
      userAvatar: user.pictureUrl,
      requestCode,
      status: "pending",
      requestedAt: Date.now(),
    });

    return { requestId, requestCode };
  },
});

// Get pending access requests for a meeting (host only)
export const getPendingRequests = query({
  args: { 
    meetingId: v.id("meetings"),
    hostId: v.optional(v.string()), // For anonymous hosts
  },
  handler: async (ctx, { meetingId, hostId }) => {
    const user = await ctx.auth.getUserIdentity();
    const requesterId = user?.subject;
    
    if (!requesterId) {
      return []; // Return empty if no way to identify the requester
    }

    await requireRoom(ctx, meetingId);
    const meeting = await ctx.db.get(meetingId);
    if (!meeting) {
      return [];
    }

    // Only host can see pending requests
    if (meeting.hostId !== requesterId) {
      return [];
    }

    const requests = await ctx.db
      .query("accessRequests")
      .withIndex("by_meeting_and_status", (q) =>
        q.eq("meetingId", meetingId).eq("status", "pending")
      )
      .collect();

    return requests;
  },
});

// Get user's access request status
export const getUserRequestStatus = query({
  args: { 
    meetingId: v.id("meetings"),
    oderId: v.optional(v.string()), // For anonymous users
  },
  handler: async (ctx, { meetingId, oderId }) => {
    const user = await ctx.auth.getUserIdentity();
    const userId = user?.subject;
    
    if (!userId) {
      return null;
    }

    await requireRoom(ctx, meetingId);
    const request = await ctx.db
      .query("accessRequests")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", meetingId))
      .filter((q) => q.eq(q.field("oderId"), userId))
      .order("desc")
      .first();

    return request;
  },
});

// Approve access request (host only)
export const approveRequest = mutation({
  args: { requestId: v.id("accessRequests") },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity();
    if (!user) {
      throw new ConvexError("Unauthorized");
    }

    const request = await ctx.db.get(args.requestId);
    if (!request) {
      throw new ConvexError("Request not found");
    }

    await requireRoom(ctx, request.meetingId);
    const meeting = await ctx.db.get(request.meetingId);
    if (!meeting) {
      throw new ConvexError("Meeting not found");
    }

    if (meeting.hostId !== user.subject) {
      throw new ConvexError("Only the host can approve requests");
    }

    if (request.status !== "pending") {
      throw new ConvexError("Request has already been processed");
    }

    // Update request status
    await ctx.db.patch(args.requestId, {
      status: "approved",
      respondedAt: Date.now(),
      respondedBy: user.subject,
    });

    // Update participant role to editor
    const participant = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_and_user", (q) =>
        q.eq("meetingId", request.meetingId).eq("oderId", request.oderId)
      )
      .first();

    if (!isCurrentParticipant(meeting, participant) || participant.role === "host")
      throw new ConvexError("Requester is no longer an eligible participant");
    await ctx.db.patch(participant._id, { role: "editor" });

    // Also grant file-level edit access to any room files so editors can publish edits immediately
    const roomFiles = await ctx.db
      .query("meetingFiles")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", request.meetingId))
      .collect();
    for (const roomFile of roomFiles) {
      const existingFileAccess = await ctx.db
        .query("fileEditAccess")
        .withIndex("by_file_and_user", (q) =>
          q.eq("fileId", roomFile._id).eq("oderId", request.oderId)
        )
        .first();
      if (existingFileAccess) {
        await ctx.db.patch(existingFileAccess._id, { canEdit: true, grantedAt: Date.now(), grantedBy: user.subject });
      } else {
        await ctx.db.insert("fileEditAccess", {
          meetingId: request.meetingId,
          fileId: roomFile._id,
          oderId: request.oderId,
          userName: participant.userName ?? request.userName ?? "Participant",
          canEdit: true,
          grantedAt: Date.now(),
          grantedBy: user.subject,
        });
      }
    }

    return { success: true };
  },
});

// Deny access request (host only)
export const denyRequest = mutation({
  args: { requestId: v.id("accessRequests") },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity();
    if (!user) {
      throw new ConvexError("Unauthorized");
    }

    const request = await ctx.db.get(args.requestId);
    if (!request) {
      throw new ConvexError("Request not found");
    }

    await requireRoom(ctx, request.meetingId);
    const meeting = await ctx.db.get(request.meetingId);
    if (!meeting) {
      throw new ConvexError("Meeting not found");
    }

    if (meeting.hostId !== user.subject) {
      throw new ConvexError("Only the host can deny requests");
    }

    if (request.status !== "pending") {
      throw new ConvexError("Request has already been processed");
    }

    await ctx.db.patch(args.requestId, {
      status: "denied",
      respondedAt: Date.now(),
      respondedBy: user.subject,
    });

    return { success: true };
  },
});

// Change participant role (host only)
export const changeParticipantRole = mutation({
  args: {
    meetingId: v.id("meetings"),
    oderId: v.string(),
    newRole: v.union(v.literal("editor"), v.literal("viewer")),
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

    if (meeting.hostId !== user.subject) {
      throw new ConvexError("Only the host can change roles");
    }

    const participant = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_and_user", (q) =>
        q.eq("meetingId", args.meetingId).eq("oderId", args.oderId)
      )
      .first();

    if (!participant) {
      throw new ConvexError("Participant not found");
    }

    if (participant.role === "host") {
      throw new ConvexError("Cannot change host role");
    }

    if (args.newRole === "editor" && !isCurrentParticipant(meeting, participant))
      throw new ConvexError("Recipient is not an active participant");
    await ctx.db.patch(participant._id, { role: args.newRole });

    if (args.newRole === "viewer") {
      const grants = await ctx.db
        .query("fileEditAccess")
        .withIndex("by_meeting_id", (q) => q.eq("meetingId", args.meetingId))
        .collect();
      for (const grant of grants) {
        if (grant.oderId === args.oderId && grant.canEdit) {
          await ctx.db.patch(grant._id, { canEdit: false });
        }
      }
    }

    return { success: true };
  },
});

// Revoke edit access (host only)
export const revokeEditAccess = mutation({
  args: {
    meetingId: v.id("meetings"),
    oderId: v.string(),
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

    if (meeting.hostId !== user.subject) {
      throw new ConvexError("Only the host can revoke access");
    }

    const participant = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_and_user", (q) =>
        q.eq("meetingId", args.meetingId).eq("oderId", args.oderId)
      )
      .first();

    if (!participant) {
      throw new ConvexError("Participant not found");
    }

    if (participant.role === "host") {
      throw new ConvexError("Cannot revoke host access");
    }

    await ctx.db.patch(participant._id, { role: "viewer" });

    const grants = await ctx.db
      .query("fileEditAccess")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", args.meetingId))
      .collect();
    for (const grant of grants) {
      if (grant.oderId === args.oderId && grant.canEdit) {
        await ctx.db.patch(grant._id, { canEdit: false });
      }
    }

    return { success: true };
  },
});

// Cancel access request (by requester)
export const cancelRequest = mutation({
  args: { requestId: v.id("accessRequests") },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity();
    if (!user) {
      throw new ConvexError("Unauthorized");
    }

    const request = await ctx.db.get(args.requestId);
    if (!request) {
      throw new ConvexError("Request not found");
    }

    await requireRoom(ctx, request.meetingId);
    if (request.oderId !== user.subject) {
      throw new ConvexError("You can only cancel your own requests");
    }

    if (request.status !== "pending") {
      throw new ConvexError("Request has already been processed");
    }

    await ctx.db.delete(args.requestId);

    return { success: true };
  },
});
