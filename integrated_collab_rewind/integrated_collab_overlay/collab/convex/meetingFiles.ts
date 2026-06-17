import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";

// Upload/share a file in the meeting
export const shareFile = mutation({
  args: {
    meetingId: v.id("meetings"),
    fileName: v.string(),
    fileType: v.string(),
    fileSize: v.number(),
    fileUrl: v.string(),
    fileContent: v.optional(v.string()),
    uploaderId: v.optional(v.string()),
    uploaderName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity();

    // Use provided userId or authenticated user or generate anonymous
    const uploaderId = args.uploaderId ?? user?.subject ?? `anon-${Date.now()}`;
    const uploaderName = args.uploaderName ?? user?.name ?? "Guest";

    const meeting = await ctx.db.get(args.meetingId);
    if (!meeting) {
      throw new ConvexError("Meeting not found");
    }

    // Check if there's already an active file
    const activeFile = await ctx.db
      .query("meetingFiles")
      .withIndex("by_meeting_and_active", (q) =>
        q.eq("meetingId", args.meetingId).eq("isActive", true),
      )
      .first();

    if (activeFile) {
      throw new ConvexError(
        "Another file is already being shared. Please wait for it to be closed.",
      );
    }

    // Create the file record
    const fileId = await ctx.db.insert("meetingFiles", {
      meetingId: args.meetingId,
      fileName: args.fileName,
      fileType: args.fileType,
      fileSize: args.fileSize,
      fileUrl: args.fileUrl,
      fileContent: args.fileContent,
      uploaderId,
      uploaderName,
      uploaderAvatar: user?.pictureUrl,
      isActive: true,
      uploadedAt: Date.now(),
    });

    return { fileId };
  },
});

// Close/deactivate a file (only uploader can do this)
export const closeFile = mutation({
  args: {
    fileId: v.id("meetingFiles"),
    oderId: v.optional(v.string()), // For anonymous users
  },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity();
    const userId = args.oderId ?? user?.subject;

    if (!userId) {
      throw new ConvexError("User ID required");
    }

    const file = await ctx.db.get(args.fileId);
    if (!file) {
      throw new ConvexError("File not found");
    }

    // Only uploader or host can close the file
    const meeting = await ctx.db.get(file.meetingId);
    if (!meeting) {
      throw new ConvexError("Meeting not found");
    }

    const participant = await ctx.db
      .query("meetingParticipants")
      .withIndex("by_meeting_and_user", (q) =>
        q.eq("meetingId", file.meetingId).eq("oderId", userId),
      )
      .first();

    const isHost = participant?.role === "host" || meeting.hostId === userId;

    if (file.uploaderId !== userId && !isHost) {
      throw new ConvexError("Only the file owner or host can close this file");
    }

    await ctx.db.patch(args.fileId, { isActive: false });

    // Clear all access permissions for this file
    const accessRecords = await ctx.db
      .query("fileEditAccess")
      .withIndex("by_file_id", (q) => q.eq("fileId", args.fileId))
      .collect();

    for (const record of accessRecords) {
      await ctx.db.delete(record._id);
    }

    // Clear pending requests
    const requests = await ctx.db
      .query("fileAccessRequests")
      .withIndex("by_file_id", (q) => q.eq("fileId", args.fileId))
      .collect();

    for (const req of requests) {
      await ctx.db.delete(req._id);
    }

    return { success: true };
  },
});

// Get the currently active file in a meeting
export const getActiveFile = query({
  args: { meetingId: v.id("meetings") },
  handler: async (ctx, { meetingId }) => {
    const file = await ctx.db
      .query("meetingFiles")
      .withIndex("by_meeting_and_active", (q) =>
        q.eq("meetingId", meetingId).eq("isActive", true),
      )
      .first();

    return file;
  },
});

// Update file content (for collaborative editing)
export const updateFileContent = mutation({
  args: {
    fileId: v.id("meetingFiles"),
    fileContent: v.string(),
    editorName: v.optional(v.string()),
    editorId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity();
    const editorId = args.editorId ?? user?.subject;

    if (!editorId) {
      throw new ConvexError("Editor ID is required");
    }

    const file = await ctx.db.get(args.fileId);
    if (!file) {
      throw new ConvexError("File not found");
    }

    // Check if user is uploader or has edit access
    const isUploader = file.uploaderId === editorId;

    const hasAccess = await ctx.db
      .query("fileEditAccess")
      .withIndex("by_file_and_user", (q) =>
        q.eq("fileId", args.fileId).eq("oderId", editorId),
      )
      .first();

    if (!isUploader && (!hasAccess || !hasAccess.canEdit)) {
      throw new ConvexError("You don't have permission to edit this file");
    }

    await ctx.db.patch(args.fileId, {
      fileContent: args.fileContent,
      lastEditedBy: editorId,
      lastEditedByName: args.editorName ?? user?.name ?? "Unknown",
      lastEditedAt: Date.now(),
    });

    return { success: true };
  },
});

// Update scroll position (for live scroll sync)
export const updateScrollPosition = mutation({
  args: {
    fileId: v.id("meetingFiles"),
    scrollTop: v.number(),
    scrollLeft: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const file = await ctx.db.get(args.fileId);
    if (!file) {
      throw new ConvexError("File not found");
    }

    await ctx.db.patch(args.fileId, {
      scrollTop: args.scrollTop,
      scrollLeft: args.scrollLeft ?? 0,
    });

    return { success: true };
  },
});

// Update current slide index (for PPT slide sync)
export const updateSlideIndex = mutation({
  args: {
    fileId: v.id("meetingFiles"),
    slideIndex: v.number(),
    editorId: v.optional(v.string()),
    editorName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const file = await ctx.db.get(args.fileId);
    if (!file) {
      throw new ConvexError("File not found");
    }

    await ctx.db.patch(args.fileId, {
      currentSlideIndex: args.slideIndex,
      lastEditedBy: args.editorId,
      lastEditedByName: args.editorName,
      lastEditedAt: Date.now(),
    });

    return { success: true };
  },
});

// Request edit access to a file
export const requestEditAccess = mutation({
  args: {
    fileId: v.id("meetingFiles"),
    requesterId: v.optional(v.string()),
    requesterName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity();

    // Use provided requesterId or authenticated user
    const requesterId = args.requesterId ?? user?.subject;
    const requesterName = args.requesterName ?? user?.name ?? "Anonymous";

    if (!requesterId) {
      throw new ConvexError("Requester ID is required");
    }

    const file = await ctx.db.get(args.fileId);
    if (!file) {
      throw new ConvexError("File not found");
    }

    // Check if user is the uploader
    if (file.uploaderId === requesterId) {
      throw new ConvexError("You own this file");
    }

    // Check for existing pending request
    const existingRequest = await ctx.db
      .query("fileAccessRequests")
      .withIndex("by_file_and_requester", (q) =>
        q.eq("fileId", args.fileId).eq("requesterId", requesterId),
      )
      .filter((q) => q.eq(q.field("status"), "pending"))
      .first();

    if (existingRequest) {
      return { requestId: existingRequest._id, status: "already_pending" };
    }

    const requestId = await ctx.db.insert("fileAccessRequests", {
      meetingId: file.meetingId,
      fileId: args.fileId,
      requesterId: requesterId,
      requesterName: requesterName,
      requesterAvatar: user?.pictureUrl,
      status: "pending",
      requestedAt: Date.now(),
    });

    return { requestId, status: "requested" };
  },
});

// Get pending access requests for a file (only uploader can see)
export const getPendingRequests = query({
  args: {
    fileId: v.id("meetingFiles"),
    uploaderId: v.optional(v.string()), // For anonymous uploaders
  },
  handler: async (ctx, { fileId, uploaderId }) => {
    const user = await ctx.auth.getUserIdentity();
    const requesterId = user?.subject || uploaderId;

    if (!requesterId) {
      return [];
    }

    const file = await ctx.db.get(fileId);
    if (!file || file.uploaderId !== requesterId) {
      return [];
    }

    const requests = await ctx.db
      .query("fileAccessRequests")
      .withIndex("by_file_and_status", (q) =>
        q.eq("fileId", fileId).eq("status", "pending"),
      )
      .collect();

    return requests;
  },
});

// Approve/deny access request
export const respondToRequest = mutation({
  args: {
    requestId: v.id("fileAccessRequests"),
    approve: v.boolean(),
    responderId: v.optional(v.string()), // For anonymous users
  },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity();
    const userId = args.responderId ?? user?.subject;

    if (!userId) {
      throw new ConvexError("User ID required");
    }

    const request = await ctx.db.get(args.requestId);
    if (!request) {
      throw new ConvexError("Request not found");
    }

    const file = await ctx.db.get(request.fileId);
    if (!file) {
      throw new ConvexError("File not found");
    }

    // Check if the user is the file owner (uploader) or meeting host
    const meeting = await ctx.db.get(file.meetingId);
    const isFileOwner = file.uploaderId === userId;
    const isMeetingHost = meeting?.hostId === userId;

    if (!isFileOwner && !isMeetingHost) {
      throw new ConvexError(
        "Only the file owner or meeting host can respond to requests",
      );
    }

    // Update request status
    await ctx.db.patch(args.requestId, {
      status: args.approve ? "approved" : "denied",
      respondedAt: Date.now(),
    });

    // If approved, grant edit access
    if (args.approve) {
      await ctx.db.insert("fileEditAccess", {
        meetingId: file.meetingId,
        fileId: request.fileId,
        oderId: request.requesterId,
        userName: request.requesterName,
        canEdit: true,
        grantedAt: Date.now(),
        grantedBy: userId,
      });
    }

    return { success: true };
  },
});

// Get user's access status for a file
export const getUserAccessStatus = query({
  args: {
    fileId: v.id("meetingFiles"),
    oderId: v.optional(v.string()), // For anonymous users
  },
  handler: async (ctx, { fileId, oderId }) => {
    const user = await ctx.auth.getUserIdentity();
    const userId = user?.subject || oderId;

    if (!userId) {
      return { isOwner: false, canEdit: false, requestStatus: null };
    }

    const file = await ctx.db.get(fileId);
    if (!file) {
      return { isOwner: false, canEdit: false, requestStatus: null };
    }

    const isOwner = file.uploaderId === userId;

    if (isOwner) {
      return { isOwner: true, canEdit: true, requestStatus: null };
    }

    // Check if user has edit access
    const access = await ctx.db
      .query("fileEditAccess")
      .withIndex("by_file_and_user", (q) =>
        q.eq("fileId", fileId).eq("oderId", userId),
      )
      .first();

    // Check request status
    const request = await ctx.db
      .query("fileAccessRequests")
      .withIndex("by_file_and_requester", (q) =>
        q.eq("fileId", fileId).eq("requesterId", userId),
      )
      .order("desc")
      .first();

    return {
      isOwner: false,
      canEdit: access?.canEdit ?? false,
      requestStatus: request?.status ?? null,
    };
  },
});

export const toggleUserAccess = mutation({
  args: {
    fileId: v.id("meetingFiles"),
    targetUserId: v.string(),
    targetUserName: v.string(),
    grantAccess: v.boolean(),
    oderId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity();
    const userId = args.oderId ?? user?.subject;

    if (!userId) {
      throw new ConvexError("User ID required");
    }

    const file = await ctx.db.get(args.fileId);
    if (!file) {
      throw new ConvexError("File not found");
    }

    if (file.uploaderId !== userId) {
      throw new ConvexError("Only the file owner can manage access");
    }

    const existingAccess = await ctx.db
      .query("fileEditAccess")
      .withIndex("by_file_and_user", (q) =>
        q.eq("fileId", args.fileId).eq("oderId", args.targetUserId),
      )
      .first();

    if (args.grantAccess) {
      if (!existingAccess) {
        await ctx.db.insert("fileEditAccess", {
          meetingId: file.meetingId,
          fileId: args.fileId,
          oderId: args.targetUserId,
          userName: args.targetUserName,
          canEdit: true,
          grantedAt: Date.now(),
          grantedBy: userId,
        });
      } else {
        await ctx.db.patch(existingAccess._id, { canEdit: true });
      }
    } else {
      if (existingAccess) {
        await ctx.db.delete(existingAccess._id);
      }
    }

    return { success: true };
  },
});

// Get all users with edit access to a file
export const getFileAccessList = query({
  args: {
    fileId: v.id("meetingFiles"),
    uploaderId: v.optional(v.string()), // For anonymous users
  },
  handler: async (ctx, { fileId }) => {
    const accessList = await ctx.db
      .query("fileEditAccess")
      .withIndex("by_file_id", (q) => q.eq("fileId", fileId))
      .collect();

    return accessList;
  },
});

// User cursor colors (for visual distinction)
const userColors = [
  "#e91e63",
  "#9c27b0",
  "#673ab7",
  "#3f51b5",
  "#2196f3",
  "#03a9f4",
  "#00bcd4",
  "#009688",
  "#4caf50",
  "#8bc34a",
  "#ff9800",
  "#ff5722",
  "#795548",
  "#607d8b",
];

// Update user cursor position
export const updateCursor = mutation({
  args: {
    fileId: v.id("meetingFiles"),
    oderId: v.string(),
    userName: v.string(),
    cursorPosition: v.optional(v.number()),
    selectionStart: v.optional(v.number()),
    selectionEnd: v.optional(v.number()),
    isTyping: v.boolean(),
    slideIndex: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const file = await ctx.db.get(args.fileId);
    if (!file) {
      throw new ConvexError("File not found");
    }

    // Check if cursor entry exists for this user
    const existingCursor = await ctx.db
      .query("fileCursors")
      .withIndex("by_file_and_user", (q) =>
        q.eq("fileId", args.fileId).eq("oderId", args.oderId),
      )
      .first();

    // Generate a consistent color for this user based on their ID
    const colorIndex =
      args.oderId.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0) %
      userColors.length;
    const userColor = userColors[colorIndex];

    if (existingCursor) {
      await ctx.db.patch(existingCursor._id, {
        cursorPosition: args.cursorPosition,
        selectionStart: args.selectionStart,
        selectionEnd: args.selectionEnd,
        isTyping: args.isTyping,
        slideIndex: args.slideIndex,
        lastUpdated: Date.now(),
      });
    } else {
      await ctx.db.insert("fileCursors", {
        fileId: args.fileId,
        oderId: args.oderId,
        userName: args.userName,
        userColor,
        cursorPosition: args.cursorPosition,
        selectionStart: args.selectionStart,
        selectionEnd: args.selectionEnd,
        isTyping: args.isTyping,
        slideIndex: args.slideIndex,
        lastUpdated: Date.now(),
      });
    }

    return { success: true };
  },
});

// Get all cursors for a file (excluding current user)
export const getFileCursors = query({
  args: {
    fileId: v.id("meetingFiles"),
    currentUserId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const cursors = await ctx.db
      .query("fileCursors")
      .withIndex("by_file_id", (q) => q.eq("fileId", args.fileId))
      .collect();

    // Filter out current user and stale cursors (older than 5 seconds)
    const now = Date.now();
    const activeCursors = cursors.filter(
      (c) => c.oderId !== args.currentUserId && now - c.lastUpdated < 5000,
    );

    return activeCursors;
  },
});

// Remove user cursor when they leave
export const removeCursor = mutation({
  args: {
    fileId: v.id("meetingFiles"),
    oderId: v.string(),
  },
  handler: async (ctx, args) => {
    const cursor = await ctx.db
      .query("fileCursors")
      .withIndex("by_file_and_user", (q) =>
        q.eq("fileId", args.fileId).eq("oderId", args.oderId),
      )
      .first();

    if (cursor) {
      await ctx.db.delete(cursor._id);
    }

    return { success: true };
  },
});

// =====================
// WHITEBOARD SYNC
// =====================

// Update whiteboard data
export const updateWhiteboard = mutation({
  args: {
    meetingId: v.id("meetings"),
    canvasData: v.string(),
    stickyNotes: v.optional(v.string()),
    textBoxes: v.optional(v.string()),
    updaterId: v.string(),
  },
  handler: async (ctx, args) => {
    // Check if whiteboard data exists for this meeting
    const existing = await ctx.db
      .query("whiteboardData")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", args.meetingId))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        canvasData: args.canvasData,
        stickyNotes: args.stickyNotes,
        textBoxes: args.textBoxes,
        lastUpdatedBy: args.updaterId,
        lastUpdatedAt: Date.now(),
      });
    } else {
      await ctx.db.insert("whiteboardData", {
        meetingId: args.meetingId,
        canvasData: args.canvasData,
        stickyNotes: args.stickyNotes,
        textBoxes: args.textBoxes,
        lastUpdatedBy: args.updaterId,
        lastUpdatedAt: Date.now(),
      });
    }

    return { success: true };
  },
});

// Get whiteboard data for a meeting
export const getWhiteboard = query({
  args: {
    meetingId: v.id("meetings"),
  },
  handler: async (ctx, args) => {
    const whiteboard = await ctx.db
      .query("whiteboardData")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", args.meetingId))
      .first();

    return whiteboard;
  },
});
// ========== PPT Large File Support ==========

// Generate upload URL for PPT image
export const generatePptImageUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    return await ctx.storage.generateUploadUrl();
  },
});

// Store PPT image record after upload
export const storePptImage = mutation({
  args: {
    meetingId: v.id("meetings"),
    fileId: v.string(), // Can be temp ID or actual file ID
    imageName: v.string(),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    // Get the URL for the stored image
    const imageUrl = await ctx.storage.getUrl(args.storageId);

    if (!imageUrl) {
      throw new ConvexError("Failed to get image URL");
    }

    const imageId = await ctx.db.insert("pptImages", {
      meetingId: args.meetingId,
      fileId: args.fileId,
      imageName: args.imageName,
      storageId: args.storageId,
      imageUrl,
      uploadedAt: Date.now(),
    });

    return { imageId, imageUrl };
  },
});

// Get all images for a PPT file
export const getPptImages = query({
  args: {
    fileId: v.string(),
  },
  handler: async (ctx, args) => {
    const images = await ctx.db
      .query("pptImages")
      .withIndex("by_file_id", (q) => q.eq("fileId", args.fileId))
      .collect();

    return images;
  },
});

// Store a PPT slide
export const storePptSlide = mutation({
  args: {
    meetingId: v.id("meetings"),
    fileId: v.string(), // Can be temp ID or actual file ID
    slideIndex: v.number(),
    content: v.string(),
    notes: v.optional(v.string()),
    backgroundColor: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Check if slide already exists
    const existing = await ctx.db
      .query("pptSlides")
      .withIndex("by_file_and_index", (q) =>
        q.eq("fileId", args.fileId).eq("slideIndex", args.slideIndex),
      )
      .first();

    if (existing) {
      // Update existing slide
      await ctx.db.patch(existing._id, {
        content: args.content,
        notes: args.notes,
        backgroundColor: args.backgroundColor,
        updatedAt: Date.now(),
      });
      return { slideId: existing._id };
    }

    // Create new slide
    const slideId = await ctx.db.insert("pptSlides", {
      meetingId: args.meetingId,
      fileId: args.fileId,
      slideIndex: args.slideIndex,
      content: args.content,
      notes: args.notes,
      backgroundColor: args.backgroundColor,
      createdAt: Date.now(),
    });

    return { slideId };
  },
});

// Get all slides for a PPT file
export const getPptSlides = query({
  args: {
    fileId: v.string(),
  },
  handler: async (ctx, args) => {
    const slides = await ctx.db
      .query("pptSlides")
      .withIndex("by_file_id", (q) => q.eq("fileId", args.fileId))
      .collect();

    // Sort by slideIndex
    return slides.sort((a, b) => a.slideIndex - b.slideIndex);
  },
});

// Update a PPT slide content
export const updatePptSlide = mutation({
  args: {
    slideId: v.id("pptSlides"),
    content: v.string(),
    notes: v.optional(v.string()),
    backgroundColor: v.optional(v.string()),
    editorId: v.optional(v.string()),
    editorName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const slide = await ctx.db.get(args.slideId);
    if (!slide) {
      throw new ConvexError("Slide not found");
    }

    await ctx.db.patch(args.slideId, {
      content: args.content,
      notes: args.notes,
      backgroundColor: args.backgroundColor,
      updatedAt: Date.now(),
    });

    return { success: true };
  },
});

// Delete all slides and images for a file (cleanup)
export const cleanupPptFile = mutation({
  args: {
    fileId: v.string(),
  },
  handler: async (ctx, args) => {
    // Delete slides
    const slides = await ctx.db
      .query("pptSlides")
      .withIndex("by_file_id", (q) => q.eq("fileId", args.fileId))
      .collect();

    for (const slide of slides) {
      await ctx.db.delete(slide._id);
    }

    // Delete image records and storage
    const images = await ctx.db
      .query("pptImages")
      .withIndex("by_file_id", (q) => q.eq("fileId", args.fileId))
      .collect();

    for (const image of images) {
      await ctx.storage.delete(image.storageId);
      await ctx.db.delete(image._id);
    }

    return { deletedSlides: slides.length, deletedImages: images.length };
  },
});

// ==================== CHAT FUNCTIONS ====================

// Send a chat message
export const sendChatMessage = mutation({
  args: {
    meetingId: v.id("meetings"),
    senderId: v.string(),
    senderName: v.string(),
    senderAvatar: v.optional(v.string()),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const meeting = await ctx.db.get(args.meetingId);
    if (!meeting) {
      throw new ConvexError("Meeting not found");
    }

    const messageId = await ctx.db.insert("chatMessages", {
      meetingId: args.meetingId,
      senderId: args.senderId,
      senderName: args.senderName,
      senderAvatar: args.senderAvatar,
      message: args.message,
      sentAt: Date.now(),
    });

    return { messageId };
  },
});

// Get chat messages for a meeting
export const getChatMessages = query({
  args: {
    meetingId: v.id("meetings"),
  },
  handler: async (ctx, args) => {
    const messages = await ctx.db
      .query("chatMessages")
      .withIndex("by_meeting_id", (q) => q.eq("meetingId", args.meetingId))
      .order("asc")
      .collect();

    return messages;
  },
});
