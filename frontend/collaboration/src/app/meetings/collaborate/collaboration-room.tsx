"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import mammoth from "mammoth";
import { Button } from "@/components/ui/button";
import { WordEditor } from "./word-editor";
import {
  PPTEditor,
  parsePPTX,
  parsePPTXWithStorage,
  slidesToJson,
  jsonToSlides,
  Slide,
} from "./ppt-editor";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  MicIcon,
  MicOffIcon,
  VideoIcon,
  VideoOffIcon,
  PenToolIcon,
  UsersIcon,
  MessageSquareIcon,
  UploadIcon,
  SettingsIcon,
  PlusIcon,
  XIcon,
  CheckIcon,
  MousePointerIcon,
  TypeIcon,
  StickyNoteIcon,
  ZoomInIcon,
  ZoomOutIcon,
  SendIcon,
  EraserIcon,
  Trash2Icon,
  DownloadIcon,
  ExternalLinkIcon,
  CopyIcon,
  FileIcon,
  FileTextIcon,
  ImageIcon,
  ShieldIcon,
  UserCheckIcon,
  UserXIcon,
  BellIcon,
  LockIcon,
  UnlockIcon,
  CrownIcon,
  HandIcon,
  LoaderIcon,
  FilePlusIcon,
  UndoIcon,
  RedoIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useConvexAuth, useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";

interface Participant {
  id: string;
  name: string;
  isHost: boolean;
  isMuted: boolean;
  isVideoOff: boolean;
  isSpeaking: boolean;
  role?: "host" | "editor" | "viewer";
  bridgeMemberId?: string;
  avatar?: string;
}

interface RoomCollabMember {
  memberId: string;
  name: string;
  role: string;
  status: "invited" | "pending" | "accepted" | "declined" | "revoked";
  connected: boolean;
}

interface UploadedFile {
  id: string;
  name: string;
  url: string;
  type: string;
  size: number;
  ownerId: string;
  ownerName: string;
}

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  message: string;
  timestamp: Date;
}

interface StickyNote {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  isEditingName?: string;
  isEditingId?: string;
}

interface TextBox {
  id: string;
  x: number;
  y: number;
  text: string;
  isEditingName?: string;
  isEditingId?: string;
}

interface AccessRequest {
  id: string;
  fileId: string;
  requesterId: string;
  requesterName: string;
  status: "pending" | "approved" | "denied";
  timestamp: Date;
}

interface FileAccess {
  fileId: string;
  userId: string;
  userName: string;
  canEdit: boolean;
}

interface CollaborationRoomProps {
  sessionId: string;
  meetingId?: Id<"meetings">;
  meetingCode?: string;
  oderId?: string;
  userName?: string;
  onLeave: () => void;
}

export function CollaborationRoom({
  sessionId,
  meetingId,
  meetingCode,
  oderId,
  userName,
  onLeave,
}: CollaborationRoomProps) {
  // User ID and name - from props (anonymous) or generate for demo
  const [currentUserId] = useState(() => oderId ?? `user-${Date.now()}`);
  const [currentUserName] = useState(userName ?? "You");
  const { isAuthenticated: isConvexAuthenticated } = useConvexAuth();
  const canQueryRoom = Boolean(meetingId && isConvexAuthenticated);

  // Convex queries for real-time data (gated on verified Convex auth)
  const convexParticipants = useQuery(
    api.meetings.getParticipants,
    canQueryRoom ? { meetingId: meetingId! } : "skip",
  );
  const userRole = useQuery(
    api.meetings.getUserRole,
    canQueryRoom ? { meetingId: meetingId!, userId: oderId } : "skip",
  );

  // Real-time file sharing queries
  const activeSharedFile = useQuery(
    api.meetingFiles.getActiveFile,
    canQueryRoom ? { meetingId: meetingId! } : "skip",
  );
  const roomFiles = useQuery(
    api.meetingFiles.listRoomFiles,
    canQueryRoom ? { meetingId: meetingId! } : "skip",
  );
  const selectActiveFileMutation = useMutation(
    api.meetingFiles.selectActiveFile,
  );

  // File access queries (only when authenticated and there's an active file)
  const fileAccessStatus = useQuery(
    api.meetingFiles.getUserAccessStatus,
    canQueryRoom && activeSharedFile
      ? { fileId: activeSharedFile._id, oderId: oderId }
      : "skip",
  );
  const filePendingRequests = useQuery(
    api.meetingFiles.getPendingRequests,
    canQueryRoom && activeSharedFile
      ? { fileId: activeSharedFile._id, uploaderId: oderId }
      : "skip",
  );
  const fileAccessListQuery = useQuery(
    api.meetingFiles.getFileAccessList,
    canQueryRoom && activeSharedFile
      ? { fileId: activeSharedFile._id, uploaderId: oderId }
      : "skip",
  );

  // Real-time cursor tracking
  const remoteCursors = useQuery(
    api.meetingFiles.getFileCursors,
    canQueryRoom && activeSharedFile
      ? { fileId: activeSharedFile._id, currentUserId: currentUserId }
      : "skip",
  );

  // Whiteboard sync
  const whiteboardData = useQuery(
    api.meetingFiles.getWhiteboard,
    canQueryRoom ? { meetingId: meetingId! } : "skip",
  );
  const updateWhiteboardMutation = useMutation(
    api.meetingFiles.updateWhiteboard,
  );

  // File sharing mutations
  const shareFileMutation = useMutation(api.meetingFiles.shareFile);
  const closeFileMutation = useMutation(api.meetingFiles.closeFile);
  const updateFileContentMutation = useMutation(
    api.meetingFiles.updateFileContent,
  );
  const updateScrollPositionMutation = useMutation(
    api.meetingFiles.updateScrollPosition,
  );
  const updateSlideIndexMutation = useMutation(
    api.meetingFiles.updateSlideIndex,
  );
  const updateCursorMutation = useMutation(api.meetingFiles.updateCursor);
  const removeCursorMutation = useMutation(api.meetingFiles.removeCursor);
  const requestFileAccessMutation = useMutation(
    api.meetingFiles.requestEditAccess,
  );
  const respondToRequestMutation = useMutation(
    api.meetingFiles.respondToRequest,
  );
  const toggleFileAccessMutation = useMutation(
    api.meetingFiles.toggleUserAccess,
  );

  // PPT storage mutations for large files
  const generatePptUploadUrl = useMutation(
    api.meetingFiles.generatePptImageUploadUrl,
  );
  const storePptImageMutation = useMutation(api.meetingFiles.storePptImage);
  const storePptSlideMutation = useMutation(api.meetingFiles.storePptSlide);

  // Chat mutations and queries
  const sendChatMessageMutation = useMutation(api.meetingFiles.sendChatMessage);
  const convexChatMessages = useQuery(
    api.meetingFiles.getChatMessages,
    canQueryRoom ? { meetingId: meetingId! } : "skip",
  );

  // Legacy access request queries (keep for demo mode)
  const pendingRequests = useQuery(
    api.accessRequests.getPendingRequests,
    canQueryRoom ? { meetingId: meetingId!, hostId: oderId } : "skip",
  );
  const userRequestStatus = useQuery(
    api.accessRequests.getUserRequestStatus,
    canQueryRoom ? { meetingId: meetingId!, oderId: oderId } : "skip",
  );

  // Convex mutations
  const requestEditAccessMutation = useMutation(
    api.accessRequests.requestEditAccess,
  );
  const approveRequestMutation = useMutation(api.accessRequests.approveRequest);
  const denyRequestMutation = useMutation(api.accessRequests.denyRequest);
  const changeRoleMutation = useMutation(
    api.accessRequests.changeParticipantRole,
  );
  const revokeAccessMutation = useMutation(api.accessRequests.revokeEditAccess);
  const revokeCollabAccessMutation = useMutation(
    api.meetings.revokeCollaborationAccess,
  );
  const restoreCollabAccessMutation = useMutation(
    api.meetings.restoreCollaborationAccess,
  );
  const [roomCollabMembers, setRoomCollabMembers] = useState<RoomCollabMember[]>([]);
  const lastAnnouncedFileRef = useRef<string>("");
  const lastWhiteboardNotifyAtRef = useRef<number>(0);

  const notifyMeetingHost = useCallback((payload: Record<string, unknown>) => {
    if (payload.type === "cv-collab-doc-shared") {
      // Switching to a shared document resets whiteboard cooldown so a later whiteboard session notifies again.
      lastWhiteboardNotifyAtRef.current = 0;
    }
    const message = { roomId: sessionId, ...payload };
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(message, "*");
      }
    } catch { /* ignore */ }
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage(message, "*");
      }
    } catch { /* ignore */ }
  }, [sessionId]);

  useEffect(() => {
    if (!meetingId) return;
    notifyMeetingHost({ type: "cv-collab-request-state" });
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "cv-collab-room-state" && event.data?.roomId === sessionId) {
        const list = event.data?.state?.members;
        if (Array.isArray(list)) {
          setRoomCollabMembers(list);
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [meetingId, sessionId, notifyMeetingHost]);

  // Determine if current user is host
  const isHost = userRole === "host";
  const canEdit = userRole === "host" || userRole === "editor";

  // File ownership and access
  const isFileOwner = activeSharedFile ? fileAccessStatus?.isOwner : false;
  const canEditFile = activeSharedFile
    ? Boolean(fileAccessStatus?.isOwner || fileAccessStatus?.canEdit || canEdit)
    : canEdit;
  const fileRequestStatus = fileAccessStatus?.requestStatus;

  // For demo mode (no meetingId), use mock participants
  const [mockParticipants] = useState<Participant[]>([
    {
      id: "demo-host",
      name: "You (Host)",
      isHost: true,
      isMuted: false,
      isVideoOff: false,
      isSpeaking: true,
    },
    {
      id: "demo-2",
      name: "Sarah Jenkins",
      isHost: false,
      isMuted: true,
      isVideoOff: false,
      isSpeaking: false,
    },
    {
      id: "demo-3",
      name: "Michael Chen",
      isHost: false,
      isMuted: false,
      isVideoOff: false,
      isSpeaking: false,
    },
    {
      id: "demo-4",
      name: "Jordan Smith",
      isHost: false,
      isMuted: false,
      isVideoOff: false,
      isSpeaking: true,
    },
  ]);

  // Convert Convex participants to our Participant interface, or use mock
  const participants: Participant[] =
    meetingId && convexParticipants
      ? convexParticipants.map((p) => ({
          id: p.oderId,
          name: p.userName,
          isHost: p.role === "host",
          isMuted: false, // Audio state would come from WebRTC
          isVideoOff: false, // Video state would come from WebRTC
          isSpeaking: false,
          role: p.role,
          bridgeMemberId: p.bridgeMemberId,
          avatar: p.userAvatar,
        }))
      : meetingId
        ? []
        : mockParticipants;

  // For demo mode, simulate host status
  const currentUser = meetingId
    ? { id: currentUserId, name: currentUserName, isHost }
    : { id: "demo-host", name: "You (Host)", isHost: true };

  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [activeTab, setActiveTab] = useState<"whiteboard" | "file">(
    "whiteboard",
  );
  const [showPeoplePanel, setShowPeoplePanel] = useState(false);
  const [showChatPanel, setShowChatPanel] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const lastChatCountRef = useRef(0);
  const [allowWhiteboardEditing, setAllowWhiteboardEditing] = useState(true);
  const [forceSpotlight, setForceSpotlight] = useState(false);
  const [selectedTool, setSelectedTool] = useState<string>("cursor");
  const [zoomLevel, setZoomLevel] = useState(85);
  const [duration, setDuration] = useState(0);

  const [showFileViewer, setShowFileViewer] = useState(false);
  const [viewingFile, setViewingFile] = useState<UploadedFile | null>(null);
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  const [showSettingsDialog, setShowSettingsDialog] = useState(false);
  const [currentFile, setCurrentFile] = useState<UploadedFile | null>(null);
  const [showAnnotationTools, setShowAnnotationTools] = useState(false);
  const [docxHtml, setDocxHtml] = useState<string>("");
  const [pptSlides, setPptSlides] = useState<Slide[]>([]);
  const [isLoadingDoc, setIsLoadingDoc] = useState(false);
  const annotationCanvasRef = useRef<HTMLCanvasElement>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [isDrawing, setIsDrawing] = useState(false);
  const [penColor, setPenColor] = useState("#0ea5e9");
  const [penWidth, setPenWidth] = useState(3);
  const [lastPoint, setLastPoint] = useState<{ x: number; y: number } | null>(
    null,
  );

  const [stickyNotes, setStickyNotes] = useState<StickyNote[]>([]);
  const [textBoxes, setTextBoxes] = useState<TextBox[]>([]);
  const stickyNotesRef = useRef<StickyNote[]>(stickyNotes);
  const textBoxesRef = useRef<TextBox[]>(textBoxes);
  stickyNotesRef.current = stickyNotes;
  textBoxesRef.current = textBoxes;
  const whiteboardDataRef = useRef<typeof whiteboardData>(whiteboardData);
  whiteboardDataRef.current = whiteboardData;
  const hasHydratedWhiteboardRef = useRef(false);
  const whiteboardLoadSeqRef = useRef(0);
  const lastWhiteboardSyncErrorAtRef = useRef(0);
  const [editingStickyId, setEditingStickyId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  const [history, setHistory] = useState<
    {
      canvasData: string | null;
      stickyNotes: StickyNote[];
      textBoxes: TextBox[];
    }[]
  >([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Helper to commit actions to undo history stack
  const saveStateToHistory = useCallback((override?: {
    canvasData?: string | null;
    stickyNotes?: StickyNote[];
    textBoxes?: TextBox[];
  }) => {
    const canvas = canvasRef.current;
    if (!canvas && !override?.canvasData) return;
    const canvasData = override?.canvasData ?? canvas!.toDataURL("image/jpeg", 0.5);
    const notesSnapshot = override?.stickyNotes ?? stickyNotesRef.current;
    const boxesSnapshot = override?.textBoxes ?? textBoxesRef.current;
    const newState = {
      canvasData,
      stickyNotes: JSON.parse(JSON.stringify(notesSnapshot)),
      textBoxes: JSON.parse(JSON.stringify(boxesSnapshot)),
    };
    setHistory((prev) => {
      const base = prev.slice(0, Math.min(historyIndex + 1, prev.length));
      base.push(newState);
      if (base.length > 30) base.shift(); // Max 30 steps
      setHistoryIndex(base.length - 1);
      return base;
    });
  }, [historyIndex]);

  // Handle undo functionality natively
  const handleUndo = () => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      restoreState(history[newIndex]);
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      setHistoryIndex(newIndex);
      restoreState(history[newIndex]);
    }
  };

  const restoreState = (state: {
    canvasData: string | null;
    stickyNotes: StickyNote[];
    textBoxes: TextBox[];
  } | undefined) => {
    if (!state) return;
    const nextNotes = state.stickyNotes ?? [];
    const nextBoxes = state.textBoxes ?? [];
    setStickyNotes(nextNotes);
    setTextBoxes(nextBoxes);
    stickyNotesRef.current = nextNotes;
    textBoxesRef.current = nextBoxes;
    const canvas = canvasRef.current;
    if (canvas && state.canvasData) {
      const ctx = canvas.getContext("2d");
      const img = new Image();
      img.onload = () => {
        if (!ctx) return;
        ctx.fillStyle = "#f5f5f5";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        syncWhiteboard({
          canvasData: state.canvasData!,
          stickyNotes: nextNotes,
          textBoxes: nextBoxes,
        });
      };
      img.src = state.canvasData;
    } else if (state.canvasData) {
      syncWhiteboard({
        canvasData: state.canvasData,
        stickyNotes: nextNotes,
        textBoxes: nextBoxes,
      });
    }
  };

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: "1",
      senderId: "2",
      senderName: "Sarah Jenkins",
      message: "Hey everyone! Ready to collaborate?",
      timestamp: new Date(Date.now() - 60000),
    },
    {
      id: "2",
      senderId: "3",
      senderName: "Michael Chen",
      message: "Yes! Let's get started",
      timestamp: new Date(Date.now() - 30000),
    },
  ]);
  const [newMessage, setNewMessage] = useState("");

  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);

  // Access Control State (for demo mode) & revision tracking
  const [showAccessDialog, setShowAccessDialog] = useState(false);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [fileAccessList, setFileAccessList] = useState<FileAccess[]>([]);
  const [demoPendingCount, setDemoPendingCount] = useState(0);
  const [hasDirtyChanges, setHasDirtyChanges] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [revisionConflict, setRevisionConflict] = useState<{
    by: string;
    at: number;
  } | null>(null);
  const [roomRequestCode, setRoomRequestCode] = useState<string | null>(null);
  const [loadedRevision, setLoadedRevision] = useState<number>(0);
  const loadedFileIdRef = useRef<string | null>(null);
  const loadedRevisionRef = useRef<number | undefined>(undefined);
  const dirtyRef = useRef(false);
  dirtyRef.current = hasDirtyChanges;

  // Chat notification effect - show toast and badge when new messages arrive
  useEffect(() => {
    const messages =
      meetingId && convexChatMessages ? convexChatMessages : chatMessages;
    const currentCount = messages.length;

    // Check if there are new messages (not from current user)
    if (
      currentCount > lastChatCountRef.current &&
      lastChatCountRef.current > 0
    ) {
      const newMessages = messages.slice(lastChatCountRef.current);
      const otherUserMessages = newMessages.filter(
        (msg) => msg.senderId !== currentUserId,
      );

      if (otherUserMessages.length > 0) {
        // Show toast for each new message from others
        otherUserMessages.forEach((msg) => {
          toast.info(
            `${msg.senderName}: ${msg.message.slice(0, 50)}${msg.message.length > 50 ? "..." : ""}`,
            {
              duration: 4000,
              position: "top-right",
              action: {
                label: "View",
                onClick: () => {
                  setShowChatPanel(true);
                  setShowPeoplePanel(false);
                  setUnreadChatCount(0);
                },
              },
            },
          );
        });

        // Increment unread count if chat panel is closed
        if (!showChatPanel) {
          setUnreadChatCount((prev) => prev + otherUserMessages.length);
        }
      }
    }

    lastChatCountRef.current = currentCount;
  }, [
    convexChatMessages,
    chatMessages,
    meetingId,
    currentUserId,
    showChatPanel,
  ]);

  // Reset unread count when opening chat panel
  useEffect(() => {
    if (showChatPanel) {
      setUnreadChatCount(0);
    }
  }, [showChatPanel]);

  // Sync shared file from Convex to local state (conflict-safe: never overwrite local unpublished edits)
  const applySharedFileContent = useCallback((fileDoc: any) => {
    if (!fileDoc) return;
    if (fileDoc.fileContent) {
      const isPPT =
        fileDoc.fileName.endsWith(".pptx") ||
        fileDoc.fileName.endsWith(".ppt") ||
        fileDoc.fileType.includes("presentationml");
      if (isPPT) {
        try {
          setPptSlides(jsonToSlides(fileDoc.fileContent));
          setDocxHtml("");
        } catch {
          setPptSlides([]);
        }
      } else {
        setDocxHtml(fileDoc.fileContent);
        setPptSlides([]);
      }
    } else {
      setDocxHtml("");
      setPptSlides([]);
    }
    const nextRevision = fileDoc.lastEditedAt ?? fileDoc.uploadedAt ?? 0;
    loadedRevisionRef.current = nextRevision;
    setLoadedRevision(nextRevision);
    setHasDirtyChanges(false);
    setRevisionConflict(null);
  }, []);

  useEffect(() => {
    if (meetingId && activeSharedFile) {
      const sharedFile: UploadedFile = {
        id: activeSharedFile._id,
        name: activeSharedFile.fileName,
        url: activeSharedFile.fileUrl,
        type: activeSharedFile.fileType,
        size: activeSharedFile.fileSize,
        ownerId: activeSharedFile.uploaderId,
        ownerName: activeSharedFile.uploaderName,
      };
      setCurrentFile(sharedFile);
      setActiveTab("file");
      setShowAnnotationTools(true);

      const incomingRev =
        activeSharedFile.lastEditedAt ?? activeSharedFile.uploadedAt ?? 0;
      const isNewFile = loadedFileIdRef.current !== activeSharedFile._id;
      if (isNewFile) {
        loadedFileIdRef.current = activeSharedFile._id;
        applySharedFileContent(activeSharedFile);
      }
      if (isHost) {
        const announceKey = `${activeSharedFile._id}:${activeSharedFile.fileName}`;
        if (lastAnnouncedFileRef.current !== announceKey) {
          lastAnnouncedFileRef.current = announceKey;
          notifyMeetingHost({
            type: "cv-collab-doc-shared",
            documentTitle: activeSharedFile.fileName,
            fileId: activeSharedFile._id,
          });
        }
      }
      if (!isNewFile &&
        loadedRevisionRef.current !== undefined &&
        incomingRev !== loadedRevisionRef.current
      ) {
        if (dirtyRef.current && activeSharedFile.lastEditedBy !== currentUserId) {
          setRevisionConflict({
            by: activeSharedFile.lastEditedByName || "Another editor",
            at: incomingRev,
          });
        } else {
          applySharedFileContent(activeSharedFile);
        }
      }
    } else if (meetingId && activeSharedFile === null) {
      loadedFileIdRef.current = null;
      lastAnnouncedFileRef.current = "";
      loadedRevisionRef.current = undefined;
      setLoadedRevision(0);
      setHasDirtyChanges(false);
      setRevisionConflict(null);
      setCurrentFile(null);
      setActiveTab("whiteboard");
      setShowAnnotationTools(false);
      setDocxHtml("");
      setPptSlides([]);
    }
  }, [meetingId, activeSharedFile, currentUserId, isHost, applySharedFileContent, notifyMeetingHost]);

  // Draw a Convex whiteboard snapshot scaled to the local canvas dimensions.
  const applyWhiteboardSnapshot = useCallback(
    (snapshot: NonNullable<typeof whiteboardData>) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");

      if (snapshot.stickyNotes) {
        try {
          const notes = JSON.parse(snapshot.stickyNotes);
          if (Array.isArray(notes)) {
            setStickyNotes(notes);
            stickyNotesRef.current = notes;
          }
        } catch {
          // ignore malformed snapshot
        }
      }

      if (snapshot.textBoxes) {
        try {
          const boxes = JSON.parse(snapshot.textBoxes);
          if (Array.isArray(boxes)) {
            setTextBoxes(boxes);
            textBoxesRef.current = boxes;
          }
        } catch {
          // ignore malformed snapshot
        }
      }

      if (snapshot.canvasData && canvas && ctx) {
        const seq = ++whiteboardLoadSeqRef.current;
        const img = new Image();
        img.onload = () => {
          if (seq !== whiteboardLoadSeqRef.current) return;
          ctx.fillStyle = "#f5f5f5";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        };
        img.src = snapshot.canvasData;
      }
    },
    [],
  );

  // Sync whiteboard from Convex: always hydrate the first snapshot (including after
  // reload/reconnect/tab switch), then apply all updates from other participants.
  useEffect(() => {
    if (!whiteboardData) return;
    if (!hasHydratedWhiteboardRef.current) {
      hasHydratedWhiteboardRef.current = true;
      applyWhiteboardSnapshot(whiteboardData);
      return;
    }
    if (whiteboardData.lastUpdatedBy === currentUserId) return;
    applyWhiteboardSnapshot(whiteboardData);
  }, [whiteboardData, currentUserId, applyWhiteboardSnapshot]);

  useEffect(() => {
    const timer = setInterval(() => setDuration((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resizeCanvas = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return;
      const previousData =
        canvas.width > 0 && canvas.height > 0
          ? canvas.toDataURL("image/jpeg", 0.5)
          : null;
      canvas.width = rect.width;
      canvas.height = rect.height;
      ctx.fillStyle = "#f5f5f5";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Re-hydrate shared Convex snapshot (or previous local pixels) so resize / tab switch never erases drawings.
      const latest = whiteboardDataRef.current;
      if (latest?.canvasData) {
        hasHydratedWhiteboardRef.current = true;
        applyWhiteboardSnapshot(latest);
      } else if (previousData) {
        const img = new Image();
        img.onload = () => {
          ctx.fillStyle = "#f5f5f5";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        };
        img.src = previousData;
      }
    };

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    return () => window.removeEventListener("resize", resizeCanvas);
  }, [activeTab, applyWhiteboardSnapshot]);

  const formatDuration = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  // Listen for the first load to capture initial history blank slate
  useEffect(() => {
    if (history.length === 0 && canvasRef.current) {
      setTimeout(() => saveStateToHistory(), 500);
    }
  }, [history.length, saveStateToHistory]);

  const canEditWhiteboard = meetingId ? canEdit && allowWhiteboardEditing : allowWhiteboardEditing;

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canEditWhiteboard) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    // Use proper scaling math mapping screen size to canvas pixel width
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    if (selectedTool === "pen" || selectedTool === "eraser") {
      setIsDrawing(true);
      setLastPoint({ x, y });
    } else if (selectedTool === "text") {
      const newText: TextBox = {
        id: `text-${Date.now()}`,
        x,
        y,
        text: "",
        isEditingName: currentUserName,
        isEditingId: currentUserId,
      };
      const nextBoxes = [...textBoxesRef.current, newText];
      textBoxesRef.current = nextBoxes;
      setTextBoxes(nextBoxes);
      setEditingTextId(newText.id);
      setSelectedTool("cursor");
      syncWhiteboard({ textBoxes: nextBoxes });
    } else if (selectedTool === "sticky") {
      const colors = ["#fef08a", "#fca5a5", "#86efac", "#7dd3fc", "#c4b5fd"];
      const newSticky: StickyNote = {
        id: `sticky-${Date.now()}`,
        x,
        y,
        text: "Click to edit",
        color: colors[Math.floor(Math.random() * colors.length)],
        isEditingName: currentUserName,
        isEditingId: currentUserId,
      };
      const nextNotes = [...stickyNotesRef.current, newSticky];
      stickyNotesRef.current = nextNotes;
      setStickyNotes(nextNotes);
      setEditingStickyId(newSticky.id);
      setSelectedTool("cursor");
      syncWhiteboard({ stickyNotes: nextNotes });
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !lastPoint) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    ctx.beginPath();
    ctx.strokeStyle = selectedTool === "eraser" ? "#f5f5f5" : penColor;
    ctx.lineWidth = selectedTool === "eraser" ? 20 : penWidth;
    ctx.lineCap = "round";
    ctx.moveTo(lastPoint.x, lastPoint.y);
    ctx.lineTo(x, y);
    ctx.stroke();

    setLastPoint({ x, y });

    // Throttled live sync while drawing
    throttledSyncRef.current();
  };

  // Sync whiteboard to other users (uses JPEG for speed & compact Convex payloads)
  const syncWhiteboard = useCallback(
    (override?: {
      canvasData?: string;
      stickyNotes?: StickyNote[];
      textBoxes?: TextBox[];
      notify?: boolean;
    }) => {
      if (!meetingId || !canEdit) return;
      const canvas = canvasRef.current;
      const canvasData =
        override?.canvasData ??
        (canvas ? canvas.toDataURL("image/jpeg", 0.5) : "");
      if (!canvasData) return;

      const notes = override?.stickyNotes ?? stickyNotesRef.current;
      const boxes = override?.textBoxes ?? textBoxesRef.current;
      const shouldNotify = override?.notify !== false;

      updateWhiteboardMutation({
        meetingId,
        canvasData,
        stickyNotes: JSON.stringify(notes),
        textBoxes: JSON.stringify(boxes),
        updaterId: currentUserId,
      })
        .then(() => {
          if (!shouldNotify || !isHost) return;
          const now = Date.now();
          if (now - lastWhiteboardNotifyAtRef.current < 60_000) return;
          lastWhiteboardNotifyAtRef.current = now;
          notifyMeetingHost({
            type: "cv-collab-whiteboard-shared",
            documentTitle: "Shared Whiteboard",
          });
        })
        .catch((err: any) => {
          const now = Date.now();
          if (now - lastWhiteboardSyncErrorAtRef.current > 5000) {
            lastWhiteboardSyncErrorAtRef.current = now;
            toast.error(err?.message || "Failed to sync whiteboard changes");
          }
        });
    },
    [meetingId, canEdit, isHost, currentUserId, updateWhiteboardMutation, notifyMeetingHost],
  );

  // Throttle ref for live sync during drawing (every 300ms)
  const lastSyncTimeRef = useRef(0);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const throttledSyncRef = useRef(() => {});
  throttledSyncRef.current = () => {
    const now = Date.now();
    if (now - lastSyncTimeRef.current > 300) {
      lastSyncTimeRef.current = now;
      syncWhiteboard();
    } else if (!syncTimerRef.current) {
      // Schedule a sync for the remaining time
      syncTimerRef.current = setTimeout(
        () => {
          syncTimerRef.current = null;
          lastSyncTimeRef.current = Date.now();
          syncWhiteboard();
        },
        300 - (now - lastSyncTimeRef.current),
      );
    }
  };

  const handleCanvasMouseUp = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    setLastPoint(null);

    // Clear any pending throttled sync
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }

    // Final sync to ensure complete stroke is sent
    syncWhiteboard();
    saveStateToHistory(); // Commit stroke locally to undo buffer
  };

  const clearWhiteboard = () => {
    if (meetingId && !canEditWhiteboard) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#f5f5f5";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    stickyNotesRef.current = [];
    textBoxesRef.current = [];
    setStickyNotes([]);
    setTextBoxes([]);
    const clearedData = canvas.toDataURL("image/jpeg", 0.5);
    toast.success("Whiteboard cleared");

    // Sync cleared whiteboard with explicit empty notes/text boxes (do not trigger sharing notification)
    syncWhiteboard({ canvasData: clearedData, stickyNotes: [], textBoxes: [], notify: false });
    saveStateToHistory({ canvasData: clearedData, stickyNotes: [], textBoxes: [] });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (meetingId && userRole === undefined) {
      toast.info("Still syncing your room permissions. Please try again in a moment.");
      e.target.value = "";
      return;
    }

    if (meetingId && !canEdit) {
      toast.error("View-only participants cannot upload files. Request edit access first.");
      e.target.value = "";
      return;
    }

    // Strict per-file limit: 500 KB max, and 8 files max per collaboration room
    const MAX_FILE_SIZE = 500 * 1024; // 500 KB
    const STORAGE_THRESHOLD = 450 * 1024;

    if (file.size > MAX_FILE_SIZE) {
      toast.error("File exceeds maximum allowed size of 500 KB");
      e.target.value = "";
      return;
    }

    if (meetingId && (roomFiles?.length ?? 0) >= 8) {
      toast.error("Maximum limit of 8 files per collaboration room reached");
      e.target.value = "";
      return;
    }

    const lowerName = file.name.toLowerCase();
    const extMimeMap: Record<string, string> = {
      ".pdf": "application/pdf",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".gif": "image/gif",
      ".webp": "image/webp",
      ".txt": "text/plain",
      ".csv": "text/csv",
      ".doc": "application/msword",
      ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ".ppt": "application/vnd.ms-powerpoint",
      ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      ".xls": "application/vnd.ms-excel",
      ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    };
    const matchedExt = Object.keys(extMimeMap).find((ext) => lowerName.endsWith(ext));
    const effectiveMime = file.type || (matchedExt ? extMimeMap[matchedExt] : "application/octet-stream");

    // Check file type - PPT must be checked BEFORE Word because PPTX mime type contains "document"
    const isPPT =
      lowerName.endsWith(".pptx") ||
      lowerName.endsWith(".ppt") ||
      effectiveMime.includes("presentationml") ||
      effectiveMime.includes("ms-powerpoint");
    const isWord =
      (lowerName.endsWith(".docx") ||
        lowerName.endsWith(".doc") ||
        effectiveMime.includes("wordprocessingml") ||
        effectiveMime === "application/msword") &&
      !isPPT;
    const isPlainText =
      lowerName.endsWith(".txt") ||
      lowerName.endsWith(".csv") ||
      effectiveMime.startsWith("text/");

    const fileUrl = URL.createObjectURL(file);
    let fileContent: string | undefined;
    let fileDataUrl: string = fileUrl;

    // Encode all non-Word/non-PPT files (PDF, images, TXT, CSV, XLS/XLSX, etc.)
    // as data URLs so other participants can preview and download them (never dead blob: URLs).
    if (!isPPT && !isWord) {
      try {
        const arrayBuffer = await file.arrayBuffer();
        const bytes = new Uint8Array(arrayBuffer);
        let binary = "";
        const chunkSize = 8192;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          const chunk = bytes.subarray(i, i + chunkSize);
          binary += String.fromCharCode.apply(null, Array.from(chunk));
        }
        fileDataUrl = `data:${effectiveMime};base64,${btoa(binary)}`;
        if (isPlainText) {
          fileContent = new TextDecoder("utf-8").decode(bytes);
        }
      } catch (error) {
        console.error("Error encoding file for sharing:", error);
        toast.error("Could not read file for sharing");
        URL.revokeObjectURL(fileUrl);
        e.target.value = "";
        return;
      }
    }

    // Convert PowerPoint to editable slides
    if (isPPT) {
      setIsLoadingDoc(true);
      setDocxHtml("");
      setPptSlides([]);

      // For large PPT files, use storage-based parsing
      const usesStorage = file.size >= STORAGE_THRESHOLD && meetingId;

      try {
        if (usesStorage) {
          // Large PPT: Upload images to Convex storage
          toast.info("Processing large presentation...");

          // Create a temporary file ID for storing images before the main file is shared
          const tempFileId = `temp-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

          const slides = await parsePPTXWithStorage(
            file,
            async (imageName: string, imageBlob: Blob) => {
              // Upload image to Convex storage
              const uploadUrl = await generatePptUploadUrl();
              const response = await fetch(uploadUrl, {
                method: "POST",
                headers: { "Content-Type": imageBlob.type || "application/octet-stream" },
                body: imageBlob,
              });
              if (!response.ok) {
                throw new Error(`Presentation image upload failed (${response.status})`);
              }
              const { storageId } = await response.json();

              // Get the image URL
              const imageRecord = await storePptImageMutation({
                meetingId,
                fileId: tempFileId,
                imageName,
                storageId,
              });

              return imageRecord.imageUrl;
            },
            (message: string) => {
              toast.info(message, { id: "ppt-progress" });
            },
          );

          setPptSlides(slides);
          // Mark as storage-based with the temp file ID for later association
          fileContent = JSON.stringify({
            storageMode: true,
            tempFileId,
            slideCount: slides.length,
            slides: slides.map((s) => ({ ...s, id: s.id })), // Store full slides for real-time sync
          });
          toast.success(
            `Loaded ${slides.length} slide(s) from large presentation`,
          );
        } else {
          // Small PPT: Use inline base64 (original method)
          const slides = await parsePPTX(file);
          setPptSlides(slides);
          fileContent = slidesToJson(slides);
          toast.success(`Loaded ${slides.length} slide(s)`);
        }
      } catch (error) {
        console.error("Error converting presentation:", error);
        toast.error("Could not parse presentation");
        URL.revokeObjectURL(fileUrl);
        e.target.value = "";
        return;
      } finally {
        setIsLoadingDoc(false);
      }
    } else if (isWord) {
      // Convert Word documents to HTML
      setIsLoadingDoc(true);
      setDocxHtml("");
      setPptSlides([]);
      try {
        const arrayBuffer = await file.arrayBuffer();
        // Convert document to HTML (mammoth preserves basic formatting)
        const result = await mammoth.convertToHtml({
          arrayBuffer,
        });
        fileContent = result.value;
        setDocxHtml(result.value);
      } catch (error) {
        console.error("Error converting document:", error);
        toast.error("Could not preview document");
        URL.revokeObjectURL(fileUrl);
        e.target.value = "";
        return;
      } finally {
        setIsLoadingDoc(false);
      }
    } else {
      setDocxHtml("");
      setPptSlides([]);
    }

    if (fileContent && new TextEncoder().encode(fileContent).length > MAX_FILE_SIZE) {
      toast.error(
        "Parsed document content exceeds 500 KB (e.g. embedded images). Please compress or remove large images and retry.",
      );
      URL.revokeObjectURL(fileUrl);
      e.target.value = "";
      return;
    }

    // If using Convex (real meeting), share file to all participants
    if (meetingId) {
      try {
        const urlToStore = isPPT || isWord ? "content-based" : fileDataUrl;

        await shareFileMutation({
          meetingId,
          fileName: file.name,
          fileType: effectiveMime,
          fileSize: file.size,
          fileUrl: urlToStore,
          fileContent: fileContent,
          uploaderId: currentUserId,
          uploaderName: currentUserName,
        });
        URL.revokeObjectURL(fileUrl);
        if (isHost) {
          notifyMeetingHost({
            type: "cv-collab-doc-shared",
            documentTitle: file.name,
          });
        }
        toast.success(`File "${file.name}" shared with all participants`);
      } catch (error: any) {
        URL.revokeObjectURL(fileUrl);
        toast.error(error?.message || "Failed to share file");
        e.target.value = "";
        return;
      }
    } else {
      // Demo mode - just set local state
      const newFile: UploadedFile = {
        id: `file-${Date.now()}`,
        name: file.name,
        url: fileUrl,
        type: effectiveMime,
        size: file.size,
        ownerId: currentUser.id,
        ownerName: currentUser.name,
      };
      setUploadedFiles((prev) => [...prev, newFile]);
      setCurrentFile(newFile);
      setActiveTab("file");
      setShowAnnotationTools(true);
      toast.success(`File "${file.name}" uploaded and opened`);
    }

    e.target.value = "";
  };

  const closeFileView = async () => {
    // Remove cursor when closing file
    if (meetingId && activeSharedFile) {
      try {
        await removeCursorMutation({
          fileId: activeSharedFile._id,
          oderId: currentUserId,
        });
      } catch (e) {
        // Silent fail
      }
    }

    // If using Convex and user is file owner or host, close file for everyone
    if (meetingId && activeSharedFile && (isFileOwner || isHost)) {
      try {
        await closeFileMutation({
          fileId: activeSharedFile._id,
          oderId: currentUserId, // Pass current user ID for anonymous users
        });
        toast.success("File closed for all participants");
      } catch (error: any) {
        toast.error(error.message || "Failed to close file");
        return;
      }
    }
    // Local state cleanup (for demo mode or after Convex close)
    setCurrentFile(null);
    setActiveTab("whiteboard");
    setShowAnnotationTools(false);
    setDocxHtml("");
    setPptSlides([]);
  };

  const handleOpenFile = (file: UploadedFile) => {
    setViewingFile(file);
    setShowFileViewer(true);
  };

  const handleDownloadFile = (file: UploadedFile) => {
    const lowerFileName = file.name.toLowerCase();
    const matchedRoomFile =
      activeSharedFile?._id === file.id
        ? activeSharedFile
        : roomFiles?.find((rf) => rf._id === file.id);

    // For Word documents, download the edited content
    if (
      lowerFileName.endsWith(".docx") ||
      lowerFileName.endsWith(".doc") ||
      file.type.includes("word")
    ) {
      // Get the current content from Convex or local state
      const currentContent = matchedRoomFile?.fileContent ?? (activeSharedFile?._id === file.id ? docxHtml : "");

      if (currentContent) {
        // Create a full HTML document with styles
        const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${file.name}</title>
  <style>
    body { font-family: Calibri, Arial, sans-serif; font-size: 11pt; line-height: 1.5; margin: 1in; }
    h1 { font-size: 24pt; color: #2563eb; font-weight: bold; }
    h2 { font-size: 18pt; color: #1d4ed8; font-weight: bold; }
    h3 { font-size: 14pt; font-weight: bold; }
    strong { font-weight: bold; }
    em { font-style: italic; }
    u { text-decoration: underline; }
    ul, ol { margin-left: 20px; }
    li { margin-bottom: 5px; }
  </style>
</head>
<body>
${currentContent}
</body>
</html>`;

        // Download as HTML file (can be opened in Word)
        const blob = new Blob([htmlContent], { type: "text/html" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        // Change extension to .html so it opens properly
        link.download = file.name.replace(/\.(docx?|doc)$/i, ".html");
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        toast.success(
          `Downloading edited document as ${file.name.replace(/\.(docx?|doc)$/i, ".html")}`,
        );
        return;
      }
    }

    // For PowerPoint, download the edited slides as HTML
    if (
      lowerFileName.endsWith(".pptx") ||
      lowerFileName.endsWith(".ppt") ||
      file.type.includes("presentation")
    ) {
      const currentSlides = matchedRoomFile?.fileContent
        ? jsonToSlides(matchedRoomFile.fileContent)
        : pptSlides;

      if (currentSlides.length > 0) {
        const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${file.name}</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 0; padding: 0; }
    .slide { 
      width: 100%; 
      min-height: 100vh; 
      page-break-after: always; 
      display: flex; 
      align-items: center; 
      justify-content: center;
      padding: 40px;
      box-sizing: border-box;
      border-bottom: 2px solid #ddd;
    }
    .slide-content { max-width: 1200px; width: 100%; }
    .slide-number { position: absolute; bottom: 10px; right: 20px; font-size: 12px; color: #999; }
    @media print {
      .slide { page-break-after: always; border-bottom: none; }
    }
  </style>
</head>
<body>
  ${currentSlides
    .map(
      (slide, index) => `
    <div class="slide" style="background-color: ${slide.backgroundColor}; position: relative;">
      <div class="slide-content">
        ${slide.content}
      </div>
      <div class="slide-number">Slide ${index + 1} of ${currentSlides.length}</div>
    </div>
  `,
    )
    .join("")}
</body>
</html>`;

        const blob = new Blob([htmlContent], { type: "text/html" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.name.replace(/\.(pptx?|ppt)$/i, ".html");
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        toast.success(
          `Downloading edited presentation as ${file.name.replace(/\.(pptx?|ppt)$/i, ".html")}`,
        );
        return;
      }
    }

    // For other files, download the original data URL / URL or text content fallback
    const downloadUrl =
      file.url && file.url !== "content-based"
        ? file.url
        : matchedRoomFile?.fileUrl && matchedRoomFile.fileUrl !== "content-based"
          ? matchedRoomFile.fileUrl
          : "";
    if (!downloadUrl) {
      if (matchedRoomFile?.fileContent) {
        const blob = new Blob([matchedRoomFile.fileContent], {
          type: file.type || "text/plain;charset=utf-8",
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        toast.success(`Downloading ${file.name}`);
        return;
      }
      toast.error("File content is not available for download.");
      return;
    }
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(`Downloading ${file.name}`);
  };

  const handleSendMessage = async () => {
    if (!newMessage.trim()) return;

    if (meetingId) {
      // Real meeting - send via Convex
      try {
        await sendChatMessageMutation({
          meetingId,
          senderId: currentUserId,
          senderName: currentUserName,
          message: newMessage.trim(),
        });
        setNewMessage("");
      } catch (error) {
        toast.error("Failed to send message");
      }
    } else {
      // Demo mode - local state only
      const message: ChatMessage = {
        id: `msg-${Date.now()}`,
        senderId: currentUser.id,
        senderName: currentUser.name,
        message: newMessage,
        timestamp: new Date(),
      };
      setChatMessages((prev) => [...prev, message]);
      setNewMessage("");
    }
  };

  const handleMuteAll = () => {
    toast.success("All participants muted");
  };

  const copyInviteLink = () => {
    const link = `${window.location.origin}/meetings/collaborate?roomId=${encodeURIComponent(sessionId)}`;
    navigator.clipboard.writeText(link);
    toast.success("Invite link copied!");
  };

  // Create a new blank document for collaboration
  const createNewDocument = async () => {
    if (meetingId && !canEdit) {
      toast.error("View-only participants cannot create files. Request edit access first.");
      return;
    }
    if (meetingId && (roomFiles?.length ?? 0) >= 8) {
      toast.error("Maximum limit of 8 files per collaboration room reached.");
      return;
    }

    const newDocName = `New Document ${new Date().toLocaleTimeString()}.docx`;
    const blankContent = `<p>Start typing here...</p>`;

    setDocxHtml(blankContent);
    setIsLoadingDoc(false);

    if (meetingId) {
      try {
        await shareFileMutation({
          meetingId,
          fileName: newDocName,
          fileType:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          fileSize: 0,
          fileUrl: "",
          fileContent: blankContent,
          uploaderId: currentUserId,
          uploaderName: currentUserName,
        });
        if (isHost) {
          notifyMeetingHost({
            type: "cv-collab-doc-shared",
            documentTitle: newDocName,
          });
        }
        toast.success(`New document "${newDocName}" created and shared`);
      } catch (error: any) {
        toast.error(error.message || "Failed to create document");
        return;
      }
    } else {
      // Demo mode
      const newFile: UploadedFile = {
        id: `file-${Date.now()}`,
        name: newDocName,
        url: "",
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size: 0,
        ownerId: currentUser.id,
        ownerName: currentUser.name,
      };
      setUploadedFiles((prev) => [...prev, newFile]);
      setCurrentFile(newFile);
      setActiveTab("file");
      setShowAnnotationTools(true);
      toast.success(`New document "${newDocName}" created`);
    }
  };

  // Access Control Functions - Updated for real-time file sharing
  const hasEditAccess = (fileId: string) => {
    // If using Convex with active file
    if (meetingId && activeSharedFile) {
      return fileAccessStatus?.isOwner || fileAccessStatus?.canEdit;
    }
    // Demo mode: check local access list
    if (currentFile?.ownerId === currentUser.id) return true;
    return fileAccessList.some(
      (a) => a.fileId === fileId && a.userId === currentUser.id && a.canEdit,
    );
  };

  const requestRoomEditAccess = async () => {
    if (!meetingId) {
      requestEditAccess();
      return;
    }
    try {
      const res = await requestEditAccessMutation({ meetingId });
      if (res?.requestCode) {
        setRoomRequestCode(res.requestCode);
        toast.success(`Edit request sent to host (Code: ${res.requestCode})`);
      } else {
        toast.success("Edit access request sent to host");
      }
      if (activeSharedFile && !isFileOwner && !canEditFile) {
        await requestFileAccessMutation({
          fileId: activeSharedFile._id,
          requesterId: currentUserId,
          requesterName: currentUserName,
        }).catch(() => {});
      }
    } catch (error: any) {
      toast.error(error?.message || "Failed to request edit access");
    }
  };

  const publishFileChanges = async (overrideContent?: string) => {
    if (!meetingId || !activeSharedFile) {
      toast.success("Changes saved!");
      setHasDirtyChanges(false);
      return;
    }
    if (!isFileOwner && !canEditFile) {
      toast.error("View-only participants cannot publish changes");
      return;
    }
    const isPPT =
      activeSharedFile.fileName.endsWith(".pptx") ||
      activeSharedFile.fileName.endsWith(".ppt") ||
      activeSharedFile.fileType.includes("presentationml");
    const contentToPublish =
      overrideContent ?? (isPPT ? slidesToJson(pptSlides) : docxHtml);

    setIsPublishing(true);
    try {
      const res = await updateFileContentMutation({
        fileId: activeSharedFile._id,
        fileContent: contentToPublish,
        editorName: currentUserName,
        editorId: currentUserId,
        expectedLastEditedAt: loadedRevisionRef.current,
      });
      if (res?.lastEditedAt) {
        loadedRevisionRef.current = res.lastEditedAt;
        setLoadedRevision(res.lastEditedAt);
      }
      setHasDirtyChanges(false);
      setRevisionConflict(null);
      toast.success("Changes published to room");
    } catch (error: any) {
      const message = error?.message || "Failed to publish changes";
      if (message.toLowerCase().includes("stale revision")) {
        setRevisionConflict({
          by: activeSharedFile.lastEditedByName || "Another editor",
          at: activeSharedFile.lastEditedAt ?? Date.now(),
        });
      }
      toast.error(message);
    } finally {
      setIsPublishing(false);
    }
  };

  const requestEditAccess = async () => {
    // If using Convex, issue a unique room edit request code (and file access if active)
    if (meetingId) {
      await requestRoomEditAccess();
      return;
    }

    // Demo mode: use local state
    if (!currentFile) return;

    const existingRequest = accessRequests.find(
      (r) =>
        r.fileId === currentFile.id &&
        r.requesterId === currentUser.id &&
        r.status === "pending",
    );

    if (existingRequest) {
      toast.info("You have already requested access to this file");
      return;
    }

    const newRequest: AccessRequest = {
      id: `req-${Date.now()}`,
      fileId: currentFile.id,
      requesterId: currentUser.id,
      requesterName: currentUser.name,
      status: "pending",
      timestamp: new Date(),
    };

    setAccessRequests((prev) => [...prev, newRequest]);
    setDemoPendingCount((prev) => prev + 1);
    toast.success("Edit access request sent to file owner");
  };

  const handleAccessRequest = async (requestId: string, approve: boolean) => {
    // If using Convex with file access requests
    if (meetingId && activeSharedFile) {
      try {
        await respondToRequestMutation({
          requestId: requestId as Id<"fileAccessRequests">,
          approve,
          responderId: currentUserId, // Pass current user ID for anonymous users
        });
        toast.success(approve ? "Access granted" : "Access denied");
      } catch (error: any) {
        toast.error(error.message || "Failed to process request");
      }
      return;
    }

    // Demo mode: use local state
    setAccessRequests((prev) =>
      prev.map((req) => {
        if (req.id === requestId) {
          if (approve) {
            const newAccess: FileAccess = {
              fileId: req.fileId,
              userId: req.requesterId,
              userName: req.requesterName,
              canEdit: true,
            };
            setFileAccessList((prevAccess) => [...prevAccess, newAccess]);
            toast.success(`Edit access granted to ${req.requesterName}`);
          } else {
            toast.info(`Edit access denied for ${req.requesterName}`);
          }
          return { ...req, status: approve ? "approved" : ("denied" as const) };
        }
        return req;
      }),
    );
    setDemoPendingCount((prev) => Math.max(0, prev - 1));
  };

  const toggleUserAccess = async (
    userId: string,
    userName: string,
    hasAccess: boolean,
  ) => {
    // If using Convex with active file
    if (meetingId && activeSharedFile) {
      try {
        await toggleFileAccessMutation({
          fileId: activeSharedFile._id,
          targetUserId: userId,
          targetUserName: userName,
          grantAccess: !hasAccess,
          oderId: currentUserId,
        });
        toast.success(
          hasAccess
            ? `Edit access removed from ${userName}`
            : `Edit access granted to ${userName}`,
        );
      } catch (error: any) {
        toast.error(error.message || "Failed to change access");
      }
      return;
    }

    // Demo mode: use local state
    if (!currentFile) return;

    const existingAccess = fileAccessList.find(
      (a) => a.fileId === currentFile.id && a.userId === userId,
    );

    if (existingAccess) {
      setFileAccessList((prev) =>
        prev.filter(
          (a) => !(a.fileId === currentFile.id && a.userId === userId),
        ),
      );
      toast.info(`Edit access removed from ${userName}`);
    } else {
      // Grant access
      const newAccess: FileAccess = {
        fileId: currentFile.id,
        userId,
        userName,
        canEdit: true,
      };
      setFileAccessList((prev) => [...prev, newAccess]);
      toast.success(`Edit access granted to ${userName}`);
    }
  };

  const getPendingRequestsForCurrentFile = () => {
    // Use Convex data if available
    if (meetingId && activeSharedFile && filePendingRequests) {
      return filePendingRequests.map((r) => ({
        id: r._id,
        fileId: r.fileId,
        requesterId: r.requesterId,
        requesterName: r.requesterName,
        status: r.status,
        timestamp: new Date(r.requestedAt),
      }));
    }
    if (!currentFile) return [];
    return accessRequests.filter(
      (r) => r.fileId === currentFile.id && r.status === "pending",
    );
  };

  const getUserAccessStatus = (userId: string) => {
    // Use Convex data if available
    if (meetingId && activeSharedFile && fileAccessListQuery) {
      return fileAccessListQuery.some((a) => a.oderId === userId && a.canEdit);
    }
    if (!currentFile) return false;
    return fileAccessList.some(
      (a) => a.fileId === currentFile.id && a.userId === userId && a.canEdit,
    );
  };

  // Computed values for UI
  const roomPendingCount = isHost && pendingRequests ? pendingRequests.length : 0;
  const filePendingCount =
    meetingId && filePendingRequests
      ? filePendingRequests.length
      : getPendingRequestsForCurrentFile().length;
  const pendingRequestCount = roomPendingCount + filePendingCount;
  const effectiveRequestCode =
    userRequestStatus?.status === "pending"
      ? userRequestStatus.requestCode
      : roomRequestCode;

  const handleRoomRequestDecision = async (requestId: string, approve: boolean) => {
    try {
      if (approve) {
        await approveRequestMutation({ requestId: requestId as Id<"accessRequests"> });
        toast.success("Edit access approved");
      } else {
        await denyRequestMutation({ requestId: requestId as Id<"accessRequests"> });
        toast.info("Edit request denied");
      }
    } catch (error: any) {
      toast.error(error?.message || "Failed to update request");
    }
  };

  const handleRevokeRoomEditor = async (targetUserId: string, name: string) => {
    if (!meetingId) return;
    try {
      await revokeAccessMutation({ meetingId, oderId: targetUserId });
      toast.info(`Revoked edit access from ${name}`);
    } catch (error: any) {
      toast.error(error?.message || "Failed to revoke access");
    }
  };

  const handleCollabAccessAction = async (
    member: RoomCollabMember,
    action: "revoke" | "restore",
  ) => {
    if (!meetingId || !isHost) return;
    const convexParticipant = participants.find(
      (p) => p.bridgeMemberId && p.bridgeMemberId === member.memberId,
    );
    try {
      if (action === "revoke") {
        await revokeCollabAccessMutation({
          meetingId,
          bridgeMemberId: member.memberId,
          targetUserId: convexParticipant?.id,
        }).catch(() => {});
        notifyMeetingHost({
          type: "cv-collab-access-action",
          targetMemberId: member.memberId,
          targetName: member.name,
          action: "revoke",
        });
        toast.info(`Collaboration access revoked for ${member.name}`);
      } else {
        await restoreCollabAccessMutation({
          meetingId,
          bridgeMemberId: member.memberId,
          targetUserId: convexParticipant?.id,
        }).catch(() => {});
        notifyMeetingHost({
          type: "cv-collab-access-action",
          targetMemberId: member.memberId,
          targetName: member.name,
          action: "restore",
        });
        toast.success(`Collaboration invitation restored for ${member.name} (View Only)`);
      }
    } catch (error: any) {
      toast.error(error?.message || "Failed to update collaboration access");
    }
  };

  const tools = [
    { id: "cursor", icon: MousePointerIcon, label: "Select" },
    { id: "pen", icon: PenToolIcon, label: "Draw" },
    { id: "eraser", icon: EraserIcon, label: "Eraser" },
    { id: "text", icon: TypeIcon, label: "Text" },
    { id: "sticky", icon: StickyNoteIcon, label: "Sticky Note" },
  ];

  const penColors = [
    "#0ea5e9",
    "#ef4444",
    "#22c55e",
    "#f59e0b",
    "#8b5cf6",
    "#000000",
  ];

  return (
    <div className="h-screen bg-background text-foreground flex flex-col overflow-hidden font-[Inter]">
      {/* Collaboration Workspace Status, File Switcher & Permissions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-border bg-card/95 backdrop-blur z-30">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wide border",
              isHost
                ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                : canEdit
                  ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                  : "bg-sky-500/15 text-sky-400 border-sky-500/30",
            )}
          >
            {isHost ? "Host" : canEdit ? "Editor" : "View Only"}
          </span>
          <span className="text-xs text-muted-foreground hidden sm:inline">
            {participants.length} in room
          </span>
          {meetingId && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  if (activeTab === "file" && activeSharedFile && (isHost || isFileOwner)) {
                    void closeFileView();
                  } else {
                    setActiveTab("whiteboard");
                  }
                }}
                className={cn(
                  "px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer",
                  activeTab === "whiteboard"
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-muted/60 text-foreground border-border hover:bg-muted",
                )}
              >
                Whiteboard
              </button>
              {(roomFiles ?? []).map((rf) => (
                <button
                  key={rf._id}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => {
                    if (!canEdit) return;
                    void selectActiveFileMutation({ meetingId, fileId: rf._id }).catch((err) =>
                      toast.error(err?.message || "Could not switch file"),
                    );
                  }}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-xs font-medium border truncate max-w-[160px] transition-colors",
                    rf.isActive
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-muted/60 text-foreground border-border",
                    canEdit ? "cursor-pointer hover:bg-muted" : "opacity-80 cursor-default",
                  )}
                  title={`${rf.fileName} (${Math.max(1, Math.round(rf.fileSize / 1024))} KB)`}
                >
                  {rf.fileName}
                </button>
              ))}
              <span className="text-[11px] text-muted-foreground px-1">
                {roomFiles?.length ?? 0}/8 files · max 500 KB
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {meetingId && !canEdit && (
            effectiveRequestCode ? (
              <span className="px-2.5 py-1 rounded-full text-xs font-mono font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                Pending · Code {effectiveRequestCode}
              </span>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs rounded-full border-primary/40 text-primary hover:bg-primary/10"
                onClick={() => void requestRoomEditAccess()}
              >
                <HandIcon className="size-3.5 mr-1.5" />
                Request Edit Access
              </Button>
            )
          )}

          {meetingId && activeSharedFile && activeTab === "file" && (isFileOwner || canEditFile) && (
            <Button
              size="sm"
              className="h-8 text-xs rounded-full"
              disabled={!hasDirtyChanges || isPublishing}
              onClick={() => void publishFileChanges()}
            >
              {isPublishing ? (
                <LoaderIcon className="size-3.5 mr-1.5 animate-spin" />
              ) : (
                <CheckIcon className="size-3.5 mr-1.5" />
              )}
              {hasDirtyChanges ? "Publish Changes" : "Published"}
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            title="Manage workspace participants, invitations, and edit permissions"
            className="relative h-8 text-xs rounded-full border-border bg-card hover:bg-muted px-3"
            onClick={() => {
              notifyMeetingHost({ type: "cv-collab-request-state" });
              setShowAccessDialog(true);
            }}
          >
            <ShieldIcon className="size-3.5 mr-1.5 text-primary" />
            Manage Access
            {(isFileOwner || isHost) && pendingRequestCount > 0 && (
              <span className="ml-1.5 bg-destructive text-destructive-foreground text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center">
                {pendingRequestCount}
              </span>
            )}
          </Button>
        </div>
      </div>

      {revisionConflict && (
        <div
          role="alert"
          className="px-4 py-2 bg-amber-500/15 border-b border-amber-500/30 text-xs flex items-center justify-between gap-3"
        >
          <span>
            Newer revision published by <strong>{revisionConflict.by}</strong>. Load latest changes before publishing to avoid overwriting.
          </span>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs shrink-0"
            onClick={() => activeSharedFile && applySharedFileContent(activeSharedFile)}
          >
            Load Latest Revision
          </Button>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden">
        <div className="flex-1 flex flex-col bg-background min-w-0 relative">
          <div className="flex-1 relative p-4">
            <div className="absolute left-6 top-1/2 -translate-y-1/2 bg-card/95 backdrop-blur-xl rounded-2xl p-2.5 shadow-lg border border-border z-20 flex flex-col gap-1.5">
              <div className="flex flex-col gap-1.5 items-center">
                <button
                  onClick={handleUndo}
                  className={cn(
                    "p-2.5 rounded-xl transition-all duration-150",
                    historyIndex > 0
                      ? "text-foreground hover:bg-muted"
                      : "text-muted-foreground/30 cursor-not-allowed",
                  )}
                  title="Undo"
                >
                  <UndoIcon className="size-[18px]" />
                </button>
                <button
                  onClick={handleRedo}
                  className={cn(
                    "p-2.5 rounded-xl transition-all duration-150",
                    historyIndex < history.length - 1
                      ? "text-foreground hover:bg-muted"
                      : "text-muted-foreground/30 cursor-not-allowed",
                  )}
                  title="Redo"
                >
                  <RedoIcon className="size-[18px]" />
                </button>
                <div className="h-px w-8 bg-border my-1" />
                {tools.map((tool) => (
                  <button
                    key={tool.id}
                    onClick={() => setSelectedTool(tool.id)}
                    className={cn(
                      "p-2.5 rounded-xl transition-all duration-150",
                      selectedTool === tool.id
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted",
                    )}
                    title={tool.label}
                  >
                    <tool.icon className="size-[18px]" />
                  </button>
                ))}
                <div className="h-px w-8 bg-border my-1" />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="p-2.5 rounded-xl transition-all duration-150 text-muted-foreground hover:text-foreground hover:bg-muted"
                  title="Upload File"
                >
                  <UploadIcon className="size-[18px]" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  onChange={handleFileUpload}
                  className="hidden"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.png,.jpg,.jpeg,.gif,.webp"
                />
                <button
                  onClick={createNewDocument}
                  className="p-2.5 rounded-xl transition-all duration-150 text-muted-foreground hover:text-foreground hover:bg-muted"
                  title="New Document"
                >
                  <FilePlusIcon className="size-[18px]" />
                </button>
                <div className="h-px w-8 bg-border my-1" />
                <button
                  onClick={clearWhiteboard}
                  className="p-2.5 rounded-xl transition-all duration-150 text-destructive hover:bg-destructive/10"
                  title="Clear"
                >
                  <Trash2Icon className="size-[18px]" />
                </button>
              </div>
              {/* Color palette popup */}
              {selectedTool === "pen" && (
                <div className="absolute left-[calc(100%+12px)] top-1/2 -translate-y-1/2 bg-card/95 backdrop-blur-xl rounded-2xl p-2.5 shadow-lg border border-border z-10">
                  <div className="flex flex-col gap-2 items-center">
                    {penColors.map((color) => (
                      <button
                        key={color}
                        onClick={() => setPenColor(color)}
                        className={cn(
                          "w-[24px] h-[24px] rounded-full border-2 transition-transform hover:scale-110",
                          penColor === color
                            ? "border-primary scale-110"
                            : "border-transparent",
                        )}
                        style={{ backgroundColor: color }}
                        title={color}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="absolute inset-4 ml-24 bg-[#f5f5f5] rounded-3xl overflow-hidden shadow-inner border border-gray-200">
              {activeTab === "whiteboard" && (
                <React.Fragment>
                  {/* Global Live Drawing Indicator */}
                  {whiteboardData?.lastUpdatedBy &&
                    whiteboardData.lastUpdatedBy !== currentUserId &&
                    Date.now() - whiteboardData.lastUpdatedAt < 4000 && (
                      <div className="absolute top-4 right-4 bg-blue-600/90 text-white px-4 py-2 rounded-full text-sm font-medium z-30 flex items-center gap-2 shadow-lg backdrop-blur-sm transition-all duration-300 animate-in fade-in slide-in-from-top-4">
                        <div className="w-2 h-2 bg-white rounded-full animate-pulse" />
                        {participants.find(
                          (p) => p.id === whiteboardData.lastUpdatedBy,
                        )?.name || "Someone"}{" "}
                        is drawing...
                      </div>
                    )}
                  <div
                    className="w-full h-full relative transition-transform duration-200"
                    style={{
                      transform: `scale(${zoomLevel / 100})`,
                      transformOrigin: "center center",
                    }}
                  >
                    <canvas
                      ref={canvasRef}
                      className={cn(
                        "absolute inset-0 w-full h-full",
                        selectedTool === "pen" && "cursor-crosshair",
                        selectedTool === "eraser" && "cursor-cell",
                        selectedTool === "text" && "cursor-text",
                        selectedTool === "sticky" && "cursor-copy",
                        !canEditWhiteboard && "pointer-events-none",
                      )}
                      onMouseDown={handleCanvasMouseDown}
                      onMouseMove={handleCanvasMouseMove}
                      onMouseUp={handleCanvasMouseUp}
                      onMouseLeave={handleCanvasMouseUp}
                    />

                    {stickyNotes.map((note) => (
                      <div
                        key={note.id}
                        className="absolute p-3 rounded shadow-lg w-40 cursor-move"
                        style={{
                          left: note.x,
                          top: note.y,
                          backgroundColor: note.color,
                          zIndex: 10,
                        }}
                      >
                        {editingStickyId === note.id ? (
                          <textarea
                            autoFocus
                            className="w-full bg-transparent resize-none text-sm text-gray-800 outline-none"
                            value={note.text}
                            onChange={(e) => {
                              setStickyNotes((prev) =>
                                prev.map((n) =>
                                  n.id === note.id
                                    ? { ...n, text: e.target.value }
                                    : n,
                                ),
                              );
                              throttledSyncRef.current(); // Live typing sync
                            }}
                            onBlur={() => {
                              setEditingStickyId(null);
                              setStickyNotes((prev) =>
                                prev.map((n) =>
                                  n.id === note.id
                                    ? {
                                        ...n,
                                        isEditingName: undefined,
                                        isEditingId: undefined,
                                      }
                                    : n,
                                ),
                              );
                              saveStateToHistory(); // Save snapshot
                              syncWhiteboard();
                            }}
                            rows={3}
                          />
                        ) : (
                          <div className="relative">
                            {(note as any).isEditingName &&
                              (note as any).isEditingId !== currentUserId && (
                                <span className="absolute -top-6 -left-2 bg-blue-500 text-white text-[10px] px-2 py-0.5 rounded shadow whitespace-nowrap animate-pulse">
                                  {(note as any).isEditingName} is typing...
                                </span>
                              )}
                            <p
                              className="text-sm text-gray-800 cursor-text min-h-[40px]"
                              onClick={() => {
                                setEditingStickyId(note.id);
                                setStickyNotes((prev) =>
                                  prev.map((n) =>
                                    n.id === note.id
                                      ? {
                                          ...n,
                                          isEditingName: currentUserName,
                                          isEditingId: currentUserId,
                                        }
                                      : n,
                                  ),
                                );
                                syncWhiteboard();
                              }}
                            >
                              {note.text}
                            </p>
                          </div>
                        )}
                        <button
                          className="absolute -top-2 -right-2 p-1 bg-red-500 rounded-full text-white shadow hover:scale-110 transition-transform"
                          onClick={() => {
                            setStickyNotes((prev) =>
                              prev.filter((n) => n.id !== note.id),
                            );
                            saveStateToHistory();
                            syncWhiteboard();
                          }}
                        >
                          <XIcon className="size-3" />
                        </button>
                      </div>
                    ))}

                    {textBoxes.map((box) => (
                      <div
                        key={box.id}
                        className="absolute"
                        style={{ left: box.x, top: box.y, zIndex: 10 }}
                      >
                        {editingTextId === box.id ? (
                          <input
                            autoFocus
                            type="text"
                            className="bg-transparent border-b-2 border-blue-500 px-1 py-1 text-gray-800 min-w-[150px] outline-none"
                            value={box.text}
                            onChange={(e) => {
                              setTextBoxes((prev) =>
                                prev.map((t) =>
                                  t.id === box.id
                                    ? { ...t, text: e.target.value }
                                    : t,
                                ),
                              );
                              throttledSyncRef.current(); // Sync live text edits over network
                            }}
                            onBlur={() => {
                              setEditingTextId(null);
                              setTextBoxes((prev) =>
                                prev.map((t) =>
                                  t.id === box.id
                                    ? {
                                        ...t,
                                        isEditingName: undefined,
                                        isEditingId: undefined,
                                      }
                                    : t,
                                ),
                              );
                              saveStateToHistory();
                              syncWhiteboard();
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                setEditingTextId(null);
                                setTextBoxes((prev) =>
                                  prev.map((t) =>
                                    t.id === box.id
                                      ? {
                                          ...t,
                                          isEditingName: undefined,
                                          isEditingId: undefined,
                                        }
                                      : t,
                                  ),
                                );
                                saveStateToHistory();
                                syncWhiteboard();
                              }
                            }}
                            placeholder="Type..."
                          />
                        ) : (
                          <div className="flex items-center gap-1 group relative">
                            {(box as any).isEditingName &&
                              (box as any).isEditingId !== currentUserId && (
                                <span className="absolute -top-5 left-0 bg-blue-500 text-white text-[10px] px-2 py-0.5 rounded shadow whitespace-nowrap animate-pulse">
                                  {(box as any).isEditingName} is typing...
                                </span>
                              )}
                            <span
                              className="text-gray-800 cursor-text px-2 py-1 font-medium"
                              onClick={() => {
                                setEditingTextId(box.id);
                                setTextBoxes((prev) =>
                                  prev.map((t) =>
                                    t.id === box.id
                                      ? {
                                          ...t,
                                          isEditingName: currentUserName,
                                          isEditingId: currentUserId,
                                        }
                                      : t,
                                  ),
                                );
                                syncWhiteboard();
                              }}
                            >
                              {box.text || "Click to edit"}
                            </span>
                            <button
                              className="p-1 bg-red-500 rounded text-white opacity-0 group-hover:opacity-100 transition-opacity"
                              onClick={() => {
                                setTextBoxes((prev) =>
                                  prev.filter((t) => t.id !== box.id),
                                );
                                saveStateToHistory();
                                syncWhiteboard();
                              }}
                            >
                              <XIcon className="size-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}

                    {selectedTool !== "cursor" && (
                      <div className="absolute top-4 left-4 bg-blue-600 text-white px-3 py-1.5 rounded-full text-sm font-medium z-20">
                        {selectedTool === "pen" && "Draw Mode"}
                        {selectedTool === "eraser" && "Eraser Mode"}
                        {selectedTool === "text" && "Text Mode"}
                        {selectedTool === "sticky" && "Sticky Note"}
                      </div>
                    )}
                    {!canEditWhiteboard && (
                      <div className="absolute top-4 left-4 bg-slate-900/90 text-white px-3 py-1.5 rounded-full text-xs font-medium z-20 border border-white/15">
                        {!canEdit ? "View Only — Request edit access to draw" : "Editing disabled"}
                      </div>
                    )}
                  </div>{" "}
                  {/* End of Zoom Wrapper Container */}
                </React.Fragment>
              )}

              {activeTab === "file" && currentFile && (
                <div className="absolute inset-0 flex flex-col bg-white">
                  {/* File Header - Only show for non-document files (PDF, images, etc.) */}
                  {!(
                    currentFile.name.endsWith(".pptx") ||
                    currentFile.name.endsWith(".ppt") ||
                    currentFile.name.endsWith(".docx") ||
                    currentFile.name.endsWith(".doc") ||
                    currentFile.type.includes("presentationml") ||
                    currentFile.type.includes("wordprocessingml")
                  ) && (
                    <div className="flex items-center justify-between p-3 bg-gray-100 border-b">
                      <div className="flex items-center gap-3">
                        <FileTextIcon className="size-5 text-blue-600" />
                        <span className="font-medium text-gray-800">
                          {currentFile.name}
                        </span>
                        <span className="text-xs text-gray-500">
                          ({(currentFile.size / 1024).toFixed(1)} KB)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDownloadFile(currentFile)}
                        >
                          <DownloadIcon className="size-4 mr-1" />
                          Download
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={closeFileView}
                        >
                          <XIcon className="size-4" />
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* File Content */}
                  <div className="flex-1 relative overflow-auto">
                    {currentFile.type === "application/pdf" ? (
                      <div className="w-full h-full relative">
                        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 bg-yellow-500 text-yellow-900 px-4 py-2 rounded-full text-sm font-medium shadow-lg flex items-center gap-2">
                          <LockIcon className="size-4" />
                          PDF files are read-only and cannot be edited
                        </div>
                        {currentFile.url &&
                        (currentFile.url.startsWith("data:") ||
                          currentFile.url.startsWith("blob:")) ? (
                          <iframe
                            src={currentFile.url}
                            className="w-full h-full border-0"
                            title={currentFile.name}
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-gray-100">
                            <FileTextIcon className="size-16 text-gray-400 mb-4" />
                            <p className="text-gray-600 font-medium">
                              {currentFile.name}
                            </p>
                            <p className="text-gray-400 text-sm mt-2">
                              PDF preview not available
                            </p>
                            <p className="text-gray-400 text-xs mt-1">
                              The file is too large to share directly
                            </p>
                          </div>
                        )}
                      </div>
                    ) : currentFile.type.startsWith("image/") ? (
                      <div className="w-full h-full flex items-center justify-center p-4 bg-gray-50">
                        <img
                          src={currentFile.url}
                          alt={currentFile.name}
                          className="max-w-full max-h-full object-contain shadow-lg rounded-lg"
                        />
                      </div>
                    ) : currentFile.type.includes("text") ||
                      currentFile.name.endsWith(".txt") ? (
                      <iframe
                        src={currentFile.url}
                        className="w-full h-full border-0 bg-white p-4"
                        title={currentFile.name}
                      />
                    ) : currentFile.name.endsWith(".pptx") ||
                      currentFile.name.endsWith(".ppt") ||
                      currentFile.type.includes("presentationml") ? (
                      <div className="w-full h-full">
                        {isLoadingDoc ? (
                          <div className="w-full h-full flex items-center justify-center bg-gray-100">
                            <div className="flex flex-col items-center gap-4">
                              <div className="w-8 h-8 border-4 border-orange-600 border-t-transparent rounded-full animate-spin" />
                              <p className="text-gray-500">
                                Loading presentation...
                              </p>
                            </div>
                          </div>
                        ) : pptSlides.length > 0 ||
                          activeSharedFile?.fileContent ? (
                          <PPTEditor
                            key={`${activeSharedFile?._id || currentFile.id}-${loadedRevision}`}
                            slides={pptSlides}
                            fileName={currentFile.name}
                            onSave={(slides) => {
                              setPptSlides(slides);
                              void publishFileChanges(slidesToJson(slides));
                            }}
                            onClose={closeFileView}
                            readOnly={
                              meetingId ? !isFileOwner && !canEditFile : false
                            }
                            onRequestAccess={requestEditAccess}
                            onContentChange={(slides) => {
                              setPptSlides(slides);
                              if (meetingId && activeSharedFile && (isFileOwner || canEditFile)) {
                                setHasDirtyChanges(true);
                              }
                            }}
                            lastEditedBy={activeSharedFile?.lastEditedByName}
                            lastEditedAt={activeSharedFile?.lastEditedAt}
                            currentUserId={currentUserId}
                            syncedSlideIndex={
                              activeSharedFile?.currentSlideIndex
                            }
                            onSlideChange={(slideIndex) => {
                              if (
                                meetingId &&
                                activeSharedFile &&
                                (isFileOwner || canEditFile)
                              ) {
                                updateSlideIndexMutation({
                                  fileId: activeSharedFile._id,
                                  slideIndex,
                                  editorId: currentUserId,
                                  editorName: currentUserName,
                                }).catch(() => {});
                              }
                            }}
                            onCursorChange={(
                              position,
                              selectionStart,
                              selectionEnd,
                              isTyping,
                              slideIndex,
                            ) => {
                              // Sync cursor position to other users
                              if (meetingId && activeSharedFile) {
                                updateCursorMutation({
                                  fileId: activeSharedFile._id,
                                  oderId: currentUserId,
                                  userName: currentUserName,
                                  cursorPosition: position,
                                  selectionStart,
                                  selectionEnd,
                                  isTyping: isTyping ?? false,
                                  slideIndex,
                                }).catch(() => {}); // Silent fail for real-time updates
                              }
                            }}
                            remoteCursors={remoteCursors ?? []}
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-gray-50">
                            <div className="p-6 bg-orange-100 rounded-full mb-4">
                              <FileTextIcon className="size-16 text-orange-600" />
                            </div>
                            <p className="text-xl font-medium text-gray-800">
                              {currentFile.name}
                            </p>
                            <p className="text-sm text-gray-400 mt-4">
                              Could not preview presentation
                            </p>
                            <Button
                              className="mt-4"
                              onClick={() => handleDownloadFile(currentFile)}
                            >
                              <DownloadIcon className="size-4 mr-2" />
                              Download to View
                            </Button>
                          </div>
                        )}
                      </div>
                    ) : currentFile.name.endsWith(".docx") ||
                      currentFile.name.endsWith(".doc") ||
                      currentFile.type.includes("wordprocessingml") ? (
                      <div className="w-full h-full">
                        {isLoadingDoc ? (
                          <div className="w-full h-full flex items-center justify-center bg-gray-100">
                            <div className="flex flex-col items-center gap-4">
                              <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
                              <p className="text-gray-500">
                                Loading document...
                              </p>
                            </div>
                          </div>
                        ) : docxHtml ? (
                          <WordEditor
                            key={`${activeSharedFile?._id || currentFile.id}-${loadedRevision}`}
                            initialContent={docxHtml || activeSharedFile?.fileContent || ""}
                            fileName={currentFile.name}
                            onSave={(content) => {
                              setDocxHtml(content);
                              void publishFileChanges(content);
                            }}
                            onClose={closeFileView}
                            readOnly={
                              meetingId ? !isFileOwner && !canEditFile : false
                            }
                            onRequestAccess={requestEditAccess}
                            // Real-time sync props (local draft until explicit Publish)
                            onContentChange={(content) => {
                              setDocxHtml(content);
                              if (
                                meetingId &&
                                activeSharedFile &&
                                (isFileOwner || canEditFile)
                              ) {
                                setHasDirtyChanges(true);
                              }
                            }}
                            onScroll={(scrollTop, scrollLeft) => {
                              // Sync scroll position to other users
                              if (meetingId && activeSharedFile) {
                                updateScrollPositionMutation({
                                  fileId: activeSharedFile._id,
                                  scrollTop,
                                  scrollLeft,
                                }).catch(() => {}); // Silent fail for real-time updates
                              }
                            }}
                            onCursorChange={(
                              position,
                              selectionStart,
                              selectionEnd,
                              isTyping,
                            ) => {
                              // Sync cursor position to other users
                              if (meetingId && activeSharedFile) {
                                updateCursorMutation({
                                  fileId: activeSharedFile._id,
                                  oderId: currentUserId,
                                  userName: currentUserName,
                                  cursorPosition: position,
                                  selectionStart,
                                  selectionEnd,
                                  isTyping: isTyping ?? false,
                                }).catch(() => {}); // Silent fail for real-time updates
                              }
                            }}
                            syncedScrollTop={activeSharedFile?.scrollTop}
                            syncedScrollLeft={activeSharedFile?.scrollLeft}
                            lastEditedBy={activeSharedFile?.lastEditedByName}
                            lastEditedAt={activeSharedFile?.lastEditedAt}
                            remoteCursors={remoteCursors ?? []}
                            currentUserId={currentUserId}
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-gray-50">
                            <div className="p-6 bg-blue-100 rounded-full mb-4">
                              <FileTextIcon className="size-16 text-blue-600" />
                            </div>
                            <p className="text-xl font-medium text-gray-800">
                              {currentFile.name}
                            </p>
                            <p className="text-sm text-gray-400 mt-4">
                              Could not preview document
                            </p>
                            <Button
                              className="mt-4"
                              onClick={() => handleDownloadFile(currentFile)}
                            >
                              <DownloadIcon className="size-4 mr-2" />
                              Download to View
                            </Button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gray-50">
                        <div className="p-6 bg-blue-100 rounded-full mb-4">
                          <FileTextIcon className="size-16 text-blue-600" />
                        </div>
                        <p className="text-xl font-medium text-gray-800">
                          {currentFile.name}
                        </p>
                        <p className="text-sm text-gray-500 mt-2">
                          {(currentFile.size / 1024).toFixed(1)} KB
                        </p>
                        <p className="text-sm text-gray-400 mt-4">
                          This file type cannot be previewed directly.
                        </p>
                        <div className="flex gap-3 mt-6">
                          <Button
                            onClick={() => handleDownloadFile(currentFile)}
                          >
                            <DownloadIcon className="size-4 mr-2" />
                            Download to View
                          </Button>
                          <Button variant="outline" onClick={closeFileView}>
                            Back to Whiteboard
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Annotation Overlay - for drawing on top of file */}
                    {showAnnotationTools &&
                      (currentFile.type === "application/pdf" ||
                        currentFile.type.startsWith("image/")) && (
                        <canvas
                          ref={annotationCanvasRef}
                          className={cn(
                            "absolute inset-0 w-full h-full pointer-events-none",
                            selectedTool === "pen" &&
                              "pointer-events-auto cursor-crosshair",
                            selectedTool === "eraser" &&
                              "pointer-events-auto cursor-cell",
                          )}
                          style={{ mixBlendMode: "multiply" }}
                        />
                      )}
                  </div>
                </div>
              )}
            </div>

            <div className="absolute bottom-4 right-4 flex items-center gap-2 bg-card/95 backdrop-blur rounded-xl px-3 py-1.5 border border-border shadow-md">
              <button
                onClick={() => setZoomLevel(Math.max(25, zoomLevel - 10))}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <ZoomOutIcon className="size-4" />
              </button>
              <span className="text-foreground text-xs font-medium w-12 text-center tabular-nums">
                {zoomLevel}%
              </span>
              <button
                onClick={() => setZoomLevel(Math.min(200, zoomLevel + 10))}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <ZoomInIcon className="size-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <Dialog open={showFileViewer} onOpenChange={setShowFileViewer}>
        <DialogContent className="bg-white max-w-4xl max-h-[90vh] overflow-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UploadIcon className="size-5" />
              {viewingFile?.name}
            </DialogTitle>
            <DialogDescription>
              Uploaded by {viewingFile?.ownerName}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4">
            {viewingFile?.type.startsWith("image/") ? (
              <img
                src={viewingFile.url}
                alt={viewingFile.name}
                className="max-w-full max-h-[60vh] object-contain rounded-lg"
              />
            ) : (
              <div className="w-full h-[60vh] flex flex-col items-center justify-center bg-gray-100 rounded-lg">
                <div className="p-6 bg-blue-100 rounded-full mb-4">
                  <UploadIcon className="size-16 text-blue-600" />
                </div>
                <p className="text-lg font-medium text-gray-800">
                  {viewingFile?.name}
                </p>
                <p className="text-sm text-gray-400 mt-4">
                  Preview not available for this file type
                </p>
              </div>
            )}
            <div className="flex gap-2">
              <Button
                onClick={() => viewingFile && handleDownloadFile(viewingFile)}
              >
                <DownloadIcon className="size-4 mr-2" />
                Download
              </Button>
              <Button
                variant="outline"
                onClick={() => setShowFileViewer(false)}
              >
                Close
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showInviteDialog} onOpenChange={setShowInviteDialog}>
        <DialogContent className="bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>Invite Participants</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Share this link to invite others
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex gap-2">
              <Input
                readOnly
                value={`${typeof window !== "undefined" ? window.location.origin : ""}/meetings/collaborate?roomId=${encodeURIComponent(sessionId)}`}
                className="flex-1 bg-background border-border text-foreground"
              />
              <Button onClick={copyInviteLink}>
                <CopyIcon className="size-4 mr-2" />
                Copy
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showSettingsDialog} onOpenChange={setShowSettingsDialog}>
        <DialogContent className="bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Configure your session
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {/* Meeting Code Section */}
            {meetingCode && (
              <div className="p-4 bg-muted rounded-xl border border-border">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-muted-foreground text-sm">Meeting Code</span>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(meetingCode);
                      toast.success("Meeting code copied!");
                    }}
                    className="flex items-center gap-1 text-primary hover:underline text-sm"
                  >
                    <CopyIcon className="size-3" />
                    Copy
                  </button>
                </div>
                <p className="text-2xl font-mono font-bold text-foreground tracking-widest text-center">
                  {meetingCode}
                </p>
                <p className="text-xs text-muted-foreground text-center mt-2">
                  Share this code with others to join your meeting
                </p>
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-foreground text-sm font-medium">Allow whiteboard editing</span>
              <Switch
                checked={allowWhiteboardEditing}
                onCheckedChange={setAllowWhiteboardEditing}
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-foreground text-sm font-medium">Force spotlight on host</span>
              <Switch
                checked={forceSpotlight}
                onCheckedChange={setForceSpotlight}
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                Pen Width: {penWidth}px
              </span>
              <input
                type="range"
                min="1"
                max="20"
                value={penWidth}
                onChange={(e) => setPenWidth(Number(e.target.value))}
                className="w-24 accent-[#5146E5]"
              />
            </div>
            <Button
              variant="destructive"
              className="w-full"
              onClick={() => {
                setShowSettingsDialog(false);
                onLeave();
              }}
            >
              Leave Meeting
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Access Control Dialog (Room-wide & File-level) */}
      <Dialog open={showAccessDialog} onOpenChange={setShowAccessDialog}>
        <DialogContent className="bg-card border-border text-foreground max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldIcon className="size-5 text-primary" />
              Manage Access
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {isHost || isFileOwner
                ? "Track meeting invitations, grant or revoke document access, and approve edit requests."
                : canEdit
                  ? "You have editor permission in this workspace."
                  : "Default mode is View Only. Request edit access to receive a request code."}
            </DialogDescription>
          </DialogHeader>

          {meetingId && (
            <div className="space-y-4 pb-3 border-b border-border">
              {isHost ? (
                <>
                  {/* Room-Scoped Invitation & Participant Access Status */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Participant Invitations & Access ({roomCollabMembers.filter((m) => m.role !== "host").length})
                      </h4>
                      {activeSharedFile && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-6 px-2.5 text-[11px] rounded-full"
                          onClick={() => {
                            notifyMeetingHost({
                              type: "cv-collab-doc-shared",
                              documentTitle: activeSharedFile.fileName,
                              fileId: activeSharedFile._id,
                            });
                            toast.success("Invitation status refreshed for participants");
                          }}
                        >
                          Notify Room
                        </Button>
                      )}
                    </div>
                    {roomCollabMembers.filter((m) => m.role !== "host").length > 0 ? (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {roomCollabMembers
                          .filter((m) => m.role !== "host")
                          .map((member) => {
                            const convexMember = participants.find(
                              (p) => p.bridgeMemberId && p.bridgeMemberId === member.memberId,
                            );
                            const isEditorRole = convexMember?.role === "editor";
                            const statusBadge =
                              member.status === "revoked"
                                ? { label: "Revoked", cls: "bg-destructive/15 text-destructive border-destructive/30" }
                                : member.status === "accepted"
                                  ? {
                                      label: isEditorRole ? "Accepted · Editor" : "Accepted · View Only",
                                      cls: isEditorRole
                                        ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
                                        : "bg-sky-500/15 text-sky-500 border-sky-500/30",
                                    }
                                  : member.status === "declined"
                                    ? { label: "Declined", cls: "bg-muted text-muted-foreground border-border" }
                                    : member.status === "invited"
                                      ? { label: "Invited", cls: "bg-primary/15 text-primary border-primary/30" }
                                      : { label: "Pending", cls: "bg-amber-500/15 text-amber-500 border-amber-500/30" };
                            return (
                              <div
                                key={member.memberId}
                                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-muted/50 border border-border"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <Avatar className="size-7 shrink-0">
                                    <AvatarFallback className="text-[11px] bg-primary/15 text-primary font-semibold">
                                      {member.name.charAt(0).toUpperCase()}
                                    </AvatarFallback>
                                  </Avatar>
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium truncate">{member.name}</p>
                                    <span
                                      className={cn(
                                        "inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full border",
                                        statusBadge.cls,
                                      )}
                                    >
                                      {statusBadge.label}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {member.status === "revoked" || member.status === "declined" ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="h-7 px-2.5 text-xs rounded-lg"
                                      onClick={() => void handleCollabAccessAction(member, "restore")}
                                    >
                                      {member.status === "revoked" ? "Restore" : "Re-invite"}
                                    </Button>
                                  ) : (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="destructive"
                                      className="h-7 px-2.5 text-xs rounded-lg"
                                      onClick={() => void handleCollabAccessAction(member, "revoke")}
                                    >
                                      Revoke Access
                                    </Button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {activeSharedFile
                          ? "Other participants who join this meeting will appear here automatically."
                          : "Open or create a document to automatically invite meeting participants."}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Pending Edit Requests ({pendingRequests?.length ?? 0})
                    </h4>
                    {pendingRequests && pendingRequests.length > 0 ? (
                      <div className="space-y-2">
                        {pendingRequests.map((req) => (
                          <div
                            key={req._id}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">{req.userName}</p>
                              <p className="text-xs text-amber-500 font-mono">
                                Request Code: {req.requestCode}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Button
                                size="sm"
                                className="h-7 px-2.5 text-xs"
                                onClick={() => void handleRoomRequestDecision(req._id, true)}
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2.5 text-xs"
                                onClick={() => void handleRoomRequestDecision(req._id, false)}
                              >
                                Reject
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">No pending edit requests.</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Authorized Editors
                    </h4>
                    {participants.filter((p) => p.role === "editor").length > 0 ? (
                      <div className="space-y-1.5">
                        {participants
                          .filter((p) => p.role === "editor")
                          .map((ed) => (
                            <div
                              key={ed.id}
                              className="flex items-center justify-between p-2 rounded-xl bg-muted/60 border border-border"
                            >
                              <span className="text-sm font-medium truncate">{ed.name}</span>
                              <Button
                                size="sm"
                                variant="destructive"
                                className="h-7 px-2.5 text-xs"
                                onClick={() => void handleRevokeRoomEditor(ed.id, ed.name)}
                              >
                                Revoke Edit
                              </Button>
                            </div>
                          ))}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Only you (Host) currently have edit access.
                      </p>
                    )}
                  </div>
                </>
              ) : !canEdit ? (
                <div className="p-3.5 rounded-xl bg-muted/60 border border-border text-center space-y-2">
                  {effectiveRequestCode ? (
                    <>
                      <p className="text-xs font-semibold text-amber-400">
                        Edit Request Pending
                      </p>
                      <p className="text-sm font-mono font-bold tracking-wider">
                        Code: {effectiveRequestCode}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Share this code with the host to approve your edit access.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-medium">View Only Mode</p>
                      <p className="text-xs text-muted-foreground">
                        Request edit access to modify shared files and the whiteboard.
                      </p>
                      <Button size="sm" onClick={() => void requestRoomEditAccess()}>
                        <HandIcon className="size-3.5 mr-1.5" />
                        Request Edit Access
                      </Button>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          )}

          {currentFile && (
            <div className="space-y-4">
              {/* File Info */}
              <div className="flex items-center gap-3 p-3 bg-muted rounded-xl border border-border">
                <div className="p-2 bg-primary/10 rounded-lg">
                  <FileTextIcon className="size-5 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-foreground font-medium text-sm truncate">
                    {currentFile.name}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    Uploaded by {currentFile.ownerName}
                  </p>
                </div>
                {isFileOwner ? (
                  <span className="px-2.5 py-1 bg-[#16A36A]/15 text-[#16A36A] text-xs font-medium rounded-full flex items-center gap-1 shrink-0">
                    <CrownIcon className="size-3" /> Owner
                  </span>
                ) : canEditFile ? (
                  <span className="px-2.5 py-1 bg-primary/15 text-primary text-xs font-medium rounded-full flex items-center gap-1 shrink-0">
                    <UnlockIcon className="size-3" /> Can Edit
                  </span>
                ) : (
                  <span className="px-2.5 py-1 bg-muted-foreground/15 text-muted-foreground text-xs font-medium rounded-full flex items-center gap-1 shrink-0">
                    <LockIcon className="size-3" /> View Only
                  </span>
                )}
              </div>

              {/* Owner View - Manage Access */}
              {isFileOwner ? (
                <>
                  {/* Pending Requests */}
                  {getPendingRequestsForCurrentFile().length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-sm font-medium text-foreground flex items-center gap-2">
                        <BellIcon className="size-4 text-amber-500" />
                        Pending File Requests (
                        {getPendingRequestsForCurrentFile().length})
                      </h4>
                      <div className="space-y-2 max-h-32 overflow-y-auto">
                        {getPendingRequestsForCurrentFile().map((req) => (
                          <div
                            key={req.id}
                            className="flex items-center justify-between p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg"
                          >
                            <div className="flex items-center gap-2">
                              <Avatar className="size-8">
                                <AvatarFallback className="text-xs bg-primary/15 text-primary font-semibold">
                                  {req.requesterName.charAt(0).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <div>
                                <p className="text-foreground text-sm">
                                  {req.requesterName}
                                </p>
                                <p className="text-muted-foreground text-xs">
                                  Wants to edit
                                </p>
                              </div>
                            </div>
                            <div className="flex gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-green-400 hover:bg-green-600/20"
                                onClick={() =>
                                  handleAccessRequest(req.id as string, true)
                                }
                              >
                                <CheckIcon className="size-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-red-400 hover:bg-red-600/20"
                                onClick={() =>
                                  handleAccessRequest(req.id as string, false)
                                }
                              >
                                <XIcon className="size-4" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Manage Participants File Edit Access */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Document Edit Permissions
                    </h4>
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {participants
                        .filter((p) => p.id !== currentUser.id)
                        .map((participant) => (
                          <div
                            key={participant.id}
                            className="flex items-center justify-between p-2 bg-muted/50 border border-border rounded-xl hover:bg-muted"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Avatar className="size-8 shrink-0">
                                {participant.avatar && (
                                  <AvatarImage src={participant.avatar} />
                                )}
                                <AvatarFallback className="text-xs bg-primary/15 text-primary font-semibold">
                                  {participant.name.charAt(0).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <span className="text-foreground text-sm truncate">
                                {participant.name}
                              </span>
                            </div>
                            <Button
                              size="sm"
                              variant={
                                getUserAccessStatus(participant.id)
                                  ? "default"
                                  : "outline"
                              }
                              className={cn(
                                "h-7 text-xs gap-1 rounded-lg shrink-0",
                                getUserAccessStatus(participant.id)
                                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                                  : "border-border text-muted-foreground hover:text-foreground",
                              )}
                              onClick={() =>
                                toggleUserAccess(
                                  participant.id,
                                  participant.name,
                                  getUserAccessStatus(participant.id),
                                )
                              }
                            >
                              {getUserAccessStatus(participant.id) ? (
                                <>
                                  <UserCheckIcon className="size-3" />
                                  Can Edit
                                </>
                              ) : (
                                <>
                                  <UserXIcon className="size-3" />
                                  View Only
                                </>
                              )}
                            </Button>
                          </div>
                        ))}
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex gap-2 pt-2 border-t border-border">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1 rounded-xl"
                      onClick={() => {
                        participants
                          .filter((p) => p.id !== currentUser.id)
                          .forEach((p) => {
                            if (!getUserAccessStatus(p.id)) {
                              toggleUserAccess(p.id, p.name, false);
                            }
                          });
                      }}
                    >
                      <UnlockIcon className="size-3 mr-1" />
                      Allow All
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1 rounded-xl"
                      onClick={async () => {
                        // Revoke access for all non-owners
                        participants
                          .filter((p) => p.id !== currentUser.id)
                          .forEach((p) => {
                            if (getUserAccessStatus(p.id)) {
                              toggleUserAccess(p.id, p.name, true);
                            }
                          });
                        toast.info("All edit access revoked");
                      }}
                    >
                      <LockIcon className="size-3 mr-1" />
                      Revoke All
                    </Button>
                  </div>

                  {/* Close File Button - Only for owner */}
                  <Button
                    variant="destructive"
                    className="w-full mt-2"
                    onClick={closeFileView}
                  >
                    <XIcon className="size-4 mr-2" />
                    Close File for All
                  </Button>
                </>
              ) : (
                /* Non-Owner View - Request Access */
                <div className="space-y-4">
                  {canEditFile ? (
                    <div className="p-4 bg-green-600/10 border border-green-600/30 rounded-lg text-center">
                      <UserCheckIcon className="size-8 text-green-400 mx-auto mb-2" />
                      <p className="text-green-400 font-medium">
                        You have edit access!
                      </p>
                      <p className="text-gray-400 text-sm mt-1">
                        You can edit this document
                      </p>
                    </div>
                  ) : fileRequestStatus === "pending" ? (
                    <div className="p-4 bg-yellow-600/10 border border-yellow-600/30 rounded-lg text-center">
                      <BellIcon className="size-8 text-yellow-400 mx-auto mb-2" />
                      <p className="text-yellow-400 font-medium">
                        Request Pending
                      </p>
                      <p className="text-gray-400 text-sm mt-1">
                        Waiting for {currentFile.ownerName} to approve
                      </p>
                    </div>
                  ) : fileRequestStatus === "denied" ? (
                    <div className="p-4 bg-red-600/10 border border-red-600/30 rounded-lg text-center">
                      <UserXIcon className="size-8 text-red-400 mx-auto mb-2" />
                      <p className="text-red-400 font-medium">Request Denied</p>
                      <p className="text-gray-400 text-sm mt-1">
                        The file owner denied your request
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-3 border-gray-600"
                        onClick={requestEditAccess}
                      >
                        Try Again
                      </Button>
                    </div>
                  ) : (
                    <div className="p-4 bg-muted/50 border border-border rounded-xl text-center">
                      <LockIcon className="size-8 text-muted-foreground mx-auto mb-2" />
                      <p className="text-foreground font-medium">View Only Access</p>
                      <p className="text-muted-foreground text-sm mt-1">
                        You can view but not edit this document
                      </p>
                      <Button
                        className="mt-4 rounded-full"
                        onClick={requestEditAccess}
                      >
                        <ShieldIcon className="size-4 mr-2" />
                        Request Edit Access
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
