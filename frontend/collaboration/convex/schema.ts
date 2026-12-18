import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  documents: defineTable({
    title: v.string(),
    fileName: v.optional(v.string()),
    scrollTop: v.optional(v.number()),
    initialContent: v.optional(v.string()),
    ownerId: v.string(),
    roomId: v.optional(v.string()),
    organizationId: v.optional(v.string()),
  })
    .index("by_owner_id", ["ownerId"])
    .index("by_organization_id", ["organizationId"])
    .searchIndex("search_title", {
      searchField: "title",
      filterFields: ["ownerId", "organizationId"],
    }),

  // Meetings table for video conferencing
  meetings: defineTable({
    title: v.string(),
    hostId: v.string(),
    hostName: v.string(),
    hostAvatar: v.optional(v.string()),
    meetingCode: v.string(), // Unique meeting code for joining
    integratedRoom: v.optional(v.boolean()),
    documentId: v.optional(v.id("documents")), // Linked document if shared
    status: v.union(v.literal("scheduled"), v.literal("active"), v.literal("ended")),
    organizationId: v.optional(v.string()),
    startedAt: v.optional(v.number()),
    endedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_host_id", ["hostId"])
    .index("by_meeting_code", ["meetingCode"])
    .index("by_status", ["status"])
    .index("by_organization_id", ["organizationId"]),

  // Meeting participants with roles
  meetingParticipants: defineTable({
    meetingId: v.id("meetings"),
    oderId: v.string(),
    userName: v.string(),
    userAvatar: v.optional(v.string()),
    role: v.union(v.literal("host"), v.literal("editor"), v.literal("viewer")),
    isActive: v.boolean(),
    collaborationRevoked: v.optional(v.boolean()),
    bridgeMemberId: v.optional(v.string()),
    bridgeExpiresAt: v.optional(v.number()),
    joinedAt: v.number(),
    leftAt: v.optional(v.number()),
  })
    .index("by_meeting_id", ["meetingId"])
    .index("by_user_id", ["oderId"])
    .index("by_meeting_and_user", ["meetingId", "oderId"])
    .index("by_meeting_and_role", ["meetingId", "role"]),

  // Chat messages in meetings (real-time sync)
  chatMessages: defineTable({
    meetingId: v.id("meetings"),
    senderId: v.string(),
    senderName: v.string(),
    senderAvatar: v.optional(v.string()),
    message: v.string(),
    sentAt: v.number(),
  })
    .index("by_meeting_id", ["meetingId"])
    .index("by_meeting_and_time", ["meetingId", "sentAt"]),

  // Access requests for edit permissions
  accessRequests: defineTable({
    meetingId: v.id("meetings"),
    oderId: v.string(),
    userName: v.string(),
    userAvatar: v.optional(v.string()),
    requestCode: v.string(), // Unique code for the request
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("denied")),
    requestedAt: v.number(),
    respondedAt: v.optional(v.number()),
    respondedBy: v.optional(v.string()),
  })
    .index("by_meeting_id", ["meetingId"])
    .index("by_user_id", ["oderId"])
    .index("by_request_code", ["requestCode"])
    .index("by_meeting_and_status", ["meetingId", "status"]),

  // Shared files in meetings (real-time sync)
  meetingFiles: defineTable({
    meetingId: v.id("meetings"),
    fileName: v.string(),
    fileType: v.string(),
    fileSize: v.number(),
    fileUrl: v.string(), // Could be a storage URL or base64
    fileContent: v.optional(v.string()), // For text/HTML content
    uploaderId: v.string(),
    uploaderName: v.string(),
    uploaderAvatar: v.optional(v.string()),
    isActive: v.boolean(), // Is this file currently being viewed
    uploadedAt: v.number(),
    // Real-time sync fields
    scrollTop: v.optional(v.number()), // Current scroll position
    scrollLeft: v.optional(v.number()), // Horizontal scroll position
    currentSlideIndex: v.optional(v.number()), // For PPT slide sync
    lastEditedBy: v.optional(v.string()), // User ID of last editor
    lastEditedByName: v.optional(v.string()), // Name of last editor
    lastEditedAt: v.optional(v.number()), // Timestamp of last edit
  })
    .index("by_meeting_id", ["meetingId"])
    .index("by_meeting_and_active", ["meetingId", "isActive"])
    .index("by_uploader", ["uploaderId"]),

  // File edit access permissions
  fileEditAccess: defineTable({
    meetingId: v.id("meetings"),
    fileId: v.id("meetingFiles"),
    oderId: v.string(),
    userName: v.string(),
    canEdit: v.boolean(),
    grantedAt: v.number(),
    grantedBy: v.string(),
  })
    .index("by_file_id", ["fileId"])
    .index("by_meeting_id", ["meetingId"])
    .index("by_file_and_user", ["fileId", "oderId"]),

  // File access requests
  fileAccessRequests: defineTable({
    meetingId: v.id("meetings"),
    fileId: v.id("meetingFiles"),
    requesterId: v.string(),
    requesterName: v.string(),
    requesterAvatar: v.optional(v.string()),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("denied")),
    requestedAt: v.number(),
    respondedAt: v.optional(v.number()),
  })
    .index("by_file_id", ["fileId"])
    .index("by_meeting_id", ["meetingId"])
    .index("by_file_and_status", ["fileId", "status"])
    .index("by_file_and_requester", ["fileId", "requesterId"]),

  // User cursors for real-time collaboration
  fileCursors: defineTable({
    fileId: v.id("meetingFiles"),
    oderId: v.string(),
    userName: v.string(),
    userColor: v.string(), // Unique color for each user
    cursorPosition: v.optional(v.number()), // Character offset in document
    selectionStart: v.optional(v.number()), // Selection start position
    selectionEnd: v.optional(v.number()), // Selection end position
    isTyping: v.boolean(),
    slideIndex: v.optional(v.number()), // Current slide index for PPT
    lastUpdated: v.number(),
  })
    .index("by_file_id", ["fileId"])
    .index("by_file_and_user", ["fileId", "oderId"]),

  // Whiteboard data for real-time collaboration
  whiteboardData: defineTable({
    meetingId: v.id("meetings"),
    canvasData: v.string(), // Base64 or data URL of canvas
    stickyNotes: v.optional(v.string()), // JSON string of sticky notes
    textBoxes: v.optional(v.string()), // JSON string of text boxes
    lastUpdatedBy: v.string(),
    lastUpdatedAt: v.number(),
  })
    .index("by_meeting_id", ["meetingId"]),

  // PPT images stored separately to handle large files
  pptImages: defineTable({
    meetingId: v.id("meetings"),
    fileId: v.string(), // Can be temp ID before file is shared, or actual file ID
    imageName: v.string(), // Original image filename
    storageId: v.id("_storage"), // Convex storage ID
    imageUrl: v.string(), // URL to access the image
    uploadedAt: v.number(),
  })
    .index("by_file_id", ["fileId"])
    .index("by_meeting_id", ["meetingId"]),

  // PPT slides stored separately for large presentations
  pptSlides: defineTable({
    meetingId: v.id("meetings"),
    fileId: v.string(), // Can be temp ID before file is shared, or actual file ID
    slideIndex: v.number(), // Slide number (0-indexed)
    content: v.string(), // HTML content of the slide
    notes: v.optional(v.string()),
    backgroundColor: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_file_id", ["fileId"])
    .index("by_file_and_index", ["fileId", "slideIndex"])
    .index("by_meeting_id", ["meetingId"]),
});
