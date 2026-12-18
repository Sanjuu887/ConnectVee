import { ConvexError } from "convex/values";
import type { Id, Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";

export async function requireIdentity(ctx: Pick<QueryCtx, "auth">) {
  const user = await ctx.auth.getUserIdentity();
  if (!user) throw new ConvexError("Authentication required");
  return user;
}

export function isCurrentParticipant(
  meeting: Doc<"meetings"> | null,
  participant: Doc<"meetingParticipants"> | null,
): participant is Doc<"meetingParticipants"> {
  return Boolean(meeting && meeting.status !== "ended" && participant?.isActive &&
    !participant.collaborationRevoked &&
    (!meeting.integratedRoom || (participant.bridgeMemberId &&
      participant.bridgeExpiresAt && participant.bridgeExpiresAt > Date.now())));
}

export async function requireRoom(ctx: QueryCtx, meetingId: Id<"meetings">, edit = false) {
  const user = await requireIdentity(ctx);
  const meeting = await ctx.db.get(meetingId);
  const participant = await ctx.db.query("meetingParticipants").withIndex("by_meeting_and_user",
    (q) => q.eq("meetingId", meetingId).eq("oderId", user.subject)).first();
  const host = meeting?.hostId === user.subject;
  // Legacy iframe-created records cannot be promoted to trusted membership.
  if (meeting?.meetingCode && !meeting.integratedRoom &&
      !/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(meeting.meetingCode))
    throw new ConvexError("Verified meeting admission required");
  if (participant?.collaborationRevoked) {
    throw new ConvexError("Collaboration access was revoked by the host");
  }
  if (meeting?.integratedRoom && (!participant?.isActive || !participant.bridgeMemberId ||
      !participant.bridgeExpiresAt || participant.bridgeExpiresAt <= Date.now()))
    throw new ConvexError("Meeting membership expired");
  if (!meeting || meeting.status === "ended" || !participant?.isActive ||
      (edit && !host && participant?.role !== "editor")) {
    throw new ConvexError("Room access denied");
  }
  return { user, host, participant };
}

export async function requireActiveFile(ctx: QueryCtx, fileId: Id<"meetingFiles">, edit = false) {
  const file = await ctx.db.get(fileId);
  if (!file?.isActive) throw new ConvexError("File unavailable");
  const { user, host, participant } = await requireRoom(ctx, file.meetingId);
  if (edit && !host && file.uploaderId !== user.subject) {
    const grant = await ctx.db.query("fileEditAccess").withIndex("by_file_and_user",
      (q) => q.eq("fileId", fileId).eq("oderId", user.subject)).first();
    const isRoomEditor = participant?.role === "editor";
    if (!(grant ? grant.canEdit : isRoomEditor)) throw new ConvexError("File edit access denied");
  }
  return { file, user, host, participant };
}
