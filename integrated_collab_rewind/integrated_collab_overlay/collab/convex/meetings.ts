import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";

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
    const user = await ctx.auth.getUserIdentity();

    // Allow anonymous users to create meetings
    let hostId: string;
    let hostName: string;
    let hostAvatar: string | undefined;
    let organizationId: string | undefined;

    if (user) {
      hostId = user.subject;
      hostName = user.name ?? "Anonymous";
      hostAvatar = user.pictureUrl;
      organizationId = (user.organization_id ?? undefined) as
        | string
        | undefined;
    } else {
      // Generate anonymous host identity
      hostId = `host-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
      hostName = `Host ${Math.floor(Math.random() * 9000) + 1000}`;
      hostAvatar = undefined;
      organizationId = undefined;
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
    const meeting = await ctx.db.get(args.meetingId);
    if (!meeting) {
      throw new ConvexError("Meeting not found");
    }

    // Check authorization - either via auth or via hostId param
    const user = await ctx.auth.getUserIdentity();
    const requestHostId = user?.subject || args.hostId;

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
    const user = await ctx.auth.getUserIdentity();

    // Generate anonymous user if not logged in
    const oderId =
      user?.subject ??
      `anon-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const userName = user?.name ?? `Guest ${Math.floor(Math.random() * 1000)}`;
    const userAvatar = user?.pictureUrl;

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
export const getOrCreate = mutation({
  args: {
    meetingCode: v.string(),
    userName: v.string(),
    isHost: v.boolean(),
    userId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Check if the meeting exists
    const meetings = await ctx.db
      .query("meetings")
      .withIndex("by_meeting_code", (q) =>
        q.eq("meetingCode", args.meetingCode),
      )
      .collect();

    let meeting = meetings[0];
    const oderId =
      args.userId ||
      `user-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
    let role: "host" | "editor" | "viewer" = args.isHost ? "host" : "viewer";

    if (!meeting) {
      // Create new meeting
      const meetingId = await ctx.db.insert("meetings", {
        title: "Collaboration Session",
        hostId: oderId,
        hostName: args.userName,
        meetingCode: args.meetingCode,
        status: "active",
        createdAt: Date.now(),
        startedAt: Date.now(),
      });

      await ctx.db.insert("meetingParticipants", {
        meetingId,
        oderId,
        userName: args.userName,
        role: "host",
        isActive: true,
        joinedAt: Date.now(),
      });

      return {
        meetingId,
        role: "host",
        oderId,
        userName: args.userName,
        meetingCode: args.meetingCode,
      };
    } else {
      // Join existing meeting
      const existingParticipant = await ctx.db
        .query("meetingParticipants")
        .withIndex("by_meeting_and_user", (q) =>
          q.eq("meetingId", meeting._id).eq("oderId", oderId),
        )
        .first();

      if (existingParticipant) {
        // Update user
        await ctx.db.patch(existingParticipant._id, {
          isActive: true,
          userName: args.userName,
          role: existingParticipant.role === "host" ? "host" : role,
        });
        role = existingParticipant.role === "host" ? "host" : role;
      } else {
        await ctx.db.insert("meetingParticipants", {
          meetingId: meeting._id,
          oderId,
          userName: args.userName,
          role,
          isActive: true,
          joinedAt: Date.now(),
        });
      }

      return {
        meetingId: meeting._id,
        role,
        oderId,
        userName: args.userName,
        meetingCode: args.meetingCode,
      };
    }
  },
});

export const leave = mutation({
  args: { meetingId: v.id("meetings") },
  handler: async (ctx, args) => {
    return { success: true };
  },
});

// Get meeting by ID
export const getById = query({
  args: { meetingId: v.id("meetings") },
  handler: async (ctx, { meetingId }) => {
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
    const resolvedUserId = user?.subject || userId;

    if (!resolvedUserId) {
      return null;
    }

    const participant = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_and_user", (q) =>
        q.eq("meetingId", meetingId).eq("oderId", resolvedUserId),
      )
      .first();

    return participant?.role ?? null;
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

    const meeting = await ctx.db.get(args.meetingId);
    if (!meeting) {
      throw new ConvexError("Meeting not found");
    }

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
