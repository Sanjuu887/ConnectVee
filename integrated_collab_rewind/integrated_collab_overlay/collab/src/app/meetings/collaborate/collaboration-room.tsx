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
import { useQuery, useMutation } from "convex/react";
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
  avatar?: string;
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
}

interface TextBox {
  id: string;
  x: number;
  y: number;
  text: string;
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

  // Convex queries for real-time data
  const convexParticipants = useQuery(
    api.meetings.getParticipants,
    meetingId ? { meetingId } : "skip",
  );
  const userRole = useQuery(
    api.meetings.getUserRole,
    meetingId ? { meetingId, userId: oderId } : "skip",
  );

  // Real-time file sharing queries
  const activeSharedFile = useQuery(
    api.meetingFiles.getActiveFile,
    meetingId ? { meetingId } : "skip",
  );

  // File access queries (only when there's an active file)
  const fileAccessStatus = useQuery(
    api.meetingFiles.getUserAccessStatus,
    activeSharedFile
      ? { fileId: activeSharedFile._id, oderId: oderId }
      : "skip",
  );
  const filePendingRequests = useQuery(
    api.meetingFiles.getPendingRequests,
    activeSharedFile
      ? { fileId: activeSharedFile._id, uploaderId: oderId }
      : "skip",
  );
  const fileAccessListQuery = useQuery(
    api.meetingFiles.getFileAccessList,
    activeSharedFile
      ? { fileId: activeSharedFile._id, uploaderId: oderId }
      : "skip",
  );

  // Real-time cursor tracking
  const remoteCursors = useQuery(
    api.meetingFiles.getFileCursors,
    activeSharedFile
      ? { fileId: activeSharedFile._id, currentUserId: currentUserId }
      : "skip",
  );

  // Whiteboard sync
  const whiteboardData = useQuery(
    api.meetingFiles.getWhiteboard,
    meetingId ? { meetingId } : "skip",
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
    meetingId ? { meetingId } : "skip",
  );

  // Legacy access request queries (keep for demo mode)
  const pendingRequests = useQuery(
    api.accessRequests.getPendingRequests,
    meetingId ? { meetingId, hostId: oderId } : "skip",
  );
  const userRequestStatus = useQuery(
    api.accessRequests.getUserRequestStatus,
    meetingId ? { meetingId, oderId: oderId } : "skip",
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

  // Determine if current user is host
  const isHost = userRole === "host";
  const canEdit = userRole === "host" || userRole === "editor";

  // File ownership and access
  const isFileOwner = activeSharedFile ? fileAccessStatus?.isOwner : false;
  const canEditFile = activeSharedFile
    ? fileAccessStatus?.isOwner || fileAccessStatus?.canEdit
    : true;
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
  const saveStateToHistory = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const canvasData = canvas.toDataURL("image/jpeg", 0.4);
    const newState = {
      canvasData,
      stickyNotes: JSON.parse(JSON.stringify(stickyNotes)),
      textBoxes: JSON.parse(JSON.stringify(textBoxes)),
    };
    setHistory((prev) => {
      const newHistory = prev.slice(0, historyIndex + 1);
      newHistory.push(newState);
      if (newHistory.length > 30) newHistory.shift(); // Max 30 steps
      return newHistory;
    });
    setHistoryIndex((prev) => Math.min(prev + 1, 30));
  }, [stickyNotes, textBoxes, historyIndex]);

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

  const restoreState = (state: any) => {
    if (!state) return;
    const canvas = canvasRef.current;
    if (canvas && state.canvasData) {
      const ctx = canvas.getContext("2d");
      const img = new Image();
      img.onload = () => {
        if (!ctx) return;
        ctx.fillStyle = "#f5f5f5";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        // Force remote sync to replicate undo
        throttledSyncRef.current();
      };
      img.src = state.canvasData;
    }
    setStickyNotes(state.stickyNotes);
    setTextBoxes(state.textBoxes);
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

  // Access Control State (for demo mode)
  const [showAccessDialog, setShowAccessDialog] = useState(false);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [fileAccessList, setFileAccessList] = useState<FileAccess[]>([]);
  const [demoPendingCount, setDemoPendingCount] = useState(0);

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

  // Sync shared file from Convex to local state
  useEffect(() => {
    if (meetingId && activeSharedFile) {
      // Convert Convex file to local UploadedFile format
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

      // If there's content (Word doc or PPT), set it
      if (activeSharedFile.fileContent) {
        // Check if it's PPT (JSON array) or Word (HTML)
        // Use specific MIME type checks to avoid conflicts
        const isPPT =
          activeSharedFile.fileName.endsWith(".pptx") ||
          activeSharedFile.fileName.endsWith(".ppt") ||
          activeSharedFile.fileType.includes("presentationml");
        if (isPPT) {
          try {
            const slides = jsonToSlides(activeSharedFile.fileContent);
            setPptSlides(slides);
            setDocxHtml("");
          } catch {
            setPptSlides([]);
          }
        } else {
          setDocxHtml(activeSharedFile.fileContent);
          setPptSlides([]);
        }
      }
    } else if (meetingId && !activeSharedFile) {
      // No active shared file - clear local state
      setCurrentFile(null);
      setActiveTab("whiteboard");
      setShowAnnotationTools(false);
      setDocxHtml("");
      setPptSlides([]);
    }
  }, [meetingId, activeSharedFile]);

  // Sync whiteboard from other users
  const isLoadingWhiteboardRef = useRef(false);
  useEffect(() => {
    if (!whiteboardData || !canvasRef.current || isLoadingWhiteboardRef.current)
      return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Only sync if this update is from someone else
    if (whiteboardData.lastUpdatedBy === currentUserId) return;

    // Load canvas image
    if (whiteboardData.canvasData) {
      isLoadingWhiteboardRef.current = true;
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0);
        isLoadingWhiteboardRef.current = false;
      };
      img.onerror = () => {
        isLoadingWhiteboardRef.current = false;
      };
      img.src = whiteboardData.canvasData;
    }

    // Load sticky notes
    if (whiteboardData.stickyNotes) {
      try {
        const notes = JSON.parse(whiteboardData.stickyNotes);
        setStickyNotes(notes);
      } catch (e) {}
    }

    // Load text boxes
    if (whiteboardData.textBoxes) {
      try {
        const boxes = JSON.parse(whiteboardData.textBoxes);
        setTextBoxes(boxes);
      } catch (e) {}
    }
  }, [whiteboardData, currentUserId]);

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
      if (rect) {
        canvas.width = rect.width;
        canvas.height = rect.height;
        ctx.fillStyle = "#f5f5f5";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    };

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    return () => window.removeEventListener("resize", resizeCanvas);
  }, [activeTab]);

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

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!allowWhiteboardEditing) return;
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
      const newText: TextBox = { id: `text-${Date.now()}`, x, y, text: "" };
      setTextBoxes((prev) => [...prev, newText]);
      setEditingTextId(newText.id);
      setSelectedTool("cursor");
      // Flag editor on text box
      setTextBoxes((prev) =>
        prev.map((t) =>
          t.id === newText.id
            ? {
                ...t,
                isEditingName: currentUserName,
                isEditingId: currentUserId,
              }
            : t,
        ),
      );
      syncWhiteboard();
    } else if (selectedTool === "sticky") {
      const colors = ["#fef08a", "#fca5a5", "#86efac", "#7dd3fc", "#c4b5fd"];
      const newSticky: StickyNote = {
        id: `sticky-${Date.now()}`,
        x,
        y,
        text: "Click to edit",
        color: colors[Math.floor(Math.random() * colors.length)],
      };
      setStickyNotes((prev) => [...prev, newSticky]);
      setEditingStickyId(newSticky.id);
      setSelectedTool("cursor");
      // Flag editor on sticky
      setStickyNotes((prev) =>
        prev.map((n) =>
          n.id === newSticky.id
            ? {
                ...n,
                isEditingName: currentUserName,
                isEditingId: currentUserId,
              }
            : n,
        ),
      );
      syncWhiteboard();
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

  // Sync whiteboard to other users (uses JPEG for speed)
  const syncWhiteboard = useCallback(() => {
    if (!meetingId || !canvasRef.current) return;

    const canvas = canvasRef.current;
    // Use JPEG at 0.4 quality for much smaller payloads (~5-10x smaller than PNG)
    const canvasData = canvas.toDataURL("image/jpeg", 0.4);

    updateWhiteboardMutation({
      meetingId,
      canvasData,
      stickyNotes: JSON.stringify(stickyNotes),
      textBoxes: JSON.stringify(textBoxes),
      updaterId: currentUserId,
    }).catch(() => {}); // Silent fail
  }, [
    meetingId,
    stickyNotes,
    textBoxes,
    currentUserId,
    updateWhiteboardMutation,
  ]);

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
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#f5f5f5";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setStickyNotes([]);
    setTextBoxes([]);
    toast.success("Whiteboard cleared");

    // Sync cleared whiteboard
    syncWhiteboard();
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check file size - limit to 50MB total
    const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
    // Use storage-based parsing for PPT files over 3MB
    const STORAGE_THRESHOLD = 3 * 1024 * 1024; // 3MB

    if (file.size > MAX_FILE_SIZE) {
      toast.error("File is too large (max 50MB)");
      e.target.value = "";
      return;
    }

    // Check if there's already an active file in real-time mode
    if (meetingId && activeSharedFile) {
      toast.error(
        `"${activeSharedFile.fileName}" is currently being shared. Please wait for it to be closed.`,
      );
      e.target.value = "";
      return;
    }

    const fileUrl = URL.createObjectURL(file);
    let fileContent: string | undefined;
    let fileDataUrl: string = fileUrl;

    // Convert PDFs and images to base64 for sharing across users
    // Limit to files under 3MB to avoid Convex size limits
    const MAX_BASE64_SIZE = 3 * 1024 * 1024; // 3MB

    if (
      (file.type === "application/pdf" || file.type.startsWith("image/")) &&
      file.size < MAX_BASE64_SIZE
    ) {
      try {
        const arrayBuffer = await file.arrayBuffer();
        // Use a more efficient base64 conversion
        const bytes = new Uint8Array(arrayBuffer);
        let binary = "";
        const chunkSize = 8192;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          const chunk = bytes.subarray(i, i + chunkSize);
          binary += String.fromCharCode.apply(null, Array.from(chunk));
        }
        const base64 = btoa(binary);
        fileDataUrl = `data:${file.type};base64,${base64}`;
        toast.success(`File converted for sharing`);
      } catch (error) {
        console.error("Error converting file to base64:", error);
        fileDataUrl = fileUrl;
        toast.warning("File may not be visible to other participants");
      }
    } else if (
      file.size >= MAX_BASE64_SIZE &&
      !file.name.endsWith(".pptx") &&
      !file.name.endsWith(".ppt")
    ) {
      toast.warning(
        "File is too large (max 3MB). Other participants may not see it.",
      );
    }

    // Check file type - PPT must be checked BEFORE Word because PPTX mime type contains "document"
    const isPPT =
      file.name.endsWith(".pptx") ||
      file.name.endsWith(".ppt") ||
      file.type.includes("presentationml");
    const isWord =
      (file.name.endsWith(".docx") ||
        file.name.endsWith(".doc") ||
        file.type.includes("wordprocessingml")) &&
      !isPPT;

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
                headers: { "Content-Type": imageBlob.type },
                body: imageBlob,
              });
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
      } finally {
        setIsLoadingDoc(false);
      }
    } else {
      setDocxHtml("");
      setPptSlides([]);
    }

    // If using Convex (real meeting), share file to all participants
    if (meetingId) {
      try {
        // For PPT and Word files, we don't need to store fileUrl since content is in fileContent
        // This reduces data size and blob URLs don't work across users anyway
        const isPPTOrWord =
          file.name.endsWith(".pptx") ||
          file.name.endsWith(".ppt") ||
          file.name.endsWith(".docx") ||
          file.name.endsWith(".doc") ||
          file.type.includes("presentation") ||
          file.type.includes("word");

        const urlToStore = isPPTOrWord ? "content-based" : fileDataUrl;

        await shareFileMutation({
          meetingId,
          fileName: file.name,
          fileType: file.type,
          fileSize: file.size,
          fileUrl: urlToStore,
          fileContent: fileContent,
          uploaderId: currentUserId,
          uploaderName: currentUserName,
        });
        toast.success(`File "${file.name}" shared with all participants`);
      } catch (error: any) {
        toast.error(error.message || "Failed to share file");
        e.target.value = "";
        return;
      }
    } else {
      // Demo mode - just set local state
      const newFile: UploadedFile = {
        id: `file-${Date.now()}`,
        name: file.name,
        url: fileUrl,
        type: file.type,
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
    // For Word documents, download the edited content
    if (
      file.name.endsWith(".docx") ||
      file.name.endsWith(".doc") ||
      file.type.includes("word")
    ) {
      // Get the current content from Convex or local state
      const currentContent = activeSharedFile?.fileContent ?? docxHtml;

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
      file.name.endsWith(".pptx") ||
      file.name.endsWith(".ppt") ||
      file.type.includes("presentation")
    ) {
      const currentSlides = activeSharedFile?.fileContent
        ? jsonToSlides(activeSharedFile.fileContent)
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

    // For other files, download the original
    const link = document.createElement("a");
    link.href = file.url;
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
    const link = `${window.location.origin}/meetings/collaborate?session=${sessionId}`;
    navigator.clipboard.writeText(link);
    toast.success("Invite link copied!");
  };

  // Create a new blank document for collaboration
  const createNewDocument = async () => {
    // Check if there's already an active file
    if (meetingId && activeSharedFile) {
      toast.error(
        `"${activeSharedFile.fileName}" is currently being shared. Please close it first.`,
      );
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

  const requestEditAccess = async () => {
    // If using Convex with active file
    if (meetingId && activeSharedFile) {
      try {
        await requestFileAccessMutation({
          fileId: activeSharedFile._id,
          requesterId: currentUserId,
          requesterName: currentUserName,
        });
        toast.success("Edit access request sent to file owner");
      } catch (error: any) {
        toast.error(error.message || "Failed to request access");
      }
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
  const pendingRequestCount =
    meetingId && filePendingRequests
      ? filePendingRequests.length
      : getPendingRequestsForCurrentFile().length;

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
    <div className="h-screen bg-[#0A0A0A] flex flex-col overflow-hidden font-[Inter]">
      <div className="flex-1 flex overflow-hidden">
        <div className="flex-1 flex flex-col bg-[#111111] min-w-0 relative">
          
          {/* File Access Management Floating Button */}
          {activeTab === "file" && currentFile && (
            <div className="absolute top-6 right-6 z-30">
              <Button
                variant="outline"
                size="sm"
                className="relative bg-[#1A1A1A]/90 backdrop-blur-xl border-white/[0.08] text-white/90 hover:text-white hover:bg-white/[0.1] transition-all px-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] h-10 rounded-xl"
                onClick={() => setShowAccessDialog(true)}
              >
                <ShieldIcon className="size-[16px] mr-2 text-indigo-400" />
                Manage Access
                {(isFileOwner || isHost) && pendingRequestCount > 0 && (
                  <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] font-bold rounded-full min-w-[20px] h-[20px] flex items-center justify-center animate-pulse shadow-[0_0_12px_rgba(239,68,68,0.5)]">
                    {pendingRequestCount}
                  </span>
                )}
              </Button>
            </div>
          )}
          <div className="flex-1 relative p-4">
            <div className="absolute left-6 top-1/2 -translate-y-1/2 bg-[#1A1A1A]/90 backdrop-blur-xl rounded-2xl p-2.5 shadow-[0_8px_32px_rgba(0,0,0,0.4)] border border-white/[0.06] z-20 flex flex-col gap-1.5">
              <div className="flex flex-col gap-1.5 items-center">
                <button
                  onClick={handleUndo}
                  className={cn(
                    "p-2.5 rounded-xl transition-all duration-200",
                    historyIndex > 0
                      ? "text-white/60 hover:text-white hover:bg-white/[0.08]"
                      : "text-white/20 cursor-not-allowed",
                  )}
                  title="Undo"
                >
                  <UndoIcon className="size-[20px]" />
                </button>
                <button
                  onClick={handleRedo}
                  className={cn(
                    "p-2.5 rounded-xl transition-all duration-200",
                    historyIndex < history.length - 1
                      ? "text-white/60 hover:text-white hover:bg-white/[0.08]"
                      : "text-white/20 cursor-not-allowed",
                  )}
                  title="Redo"
                >
                  <RedoIcon className="size-[20px]" />
                </button>
                <div className="h-px w-8 bg-white/[0.08] my-1" />
                {tools.map((tool) => (
                  <button
                    key={tool.id}
                    onClick={() => setSelectedTool(tool.id)}
                    className={cn(
                      "p-2.5 rounded-xl transition-all duration-300",
                      selectedTool === tool.id
                        ? "bg-indigo-500 text-white shadow-[0_4px_12px_rgba(99,102,241,0.3)] scale-105"
                        : "text-white/50 hover:text-white hover:bg-white/[0.06]",
                    )}
                    title={tool.label}
                  >
                    <tool.icon className="size-[20px]" />
                  </button>
                ))}
                <div className="h-px w-8 bg-white/[0.08] my-1" />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="p-2.5 rounded-xl transition-all duration-200 text-white/50 hover:text-white hover:bg-white/[0.06]"
                  title="Upload File"
                >
                  <UploadIcon className="size-[20px]" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  onChange={handleFileUpload}
                  className="hidden"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.png,.jpg,.jpeg,.gif"
                />
                <button
                  onClick={createNewDocument}
                  className="p-2.5 rounded-xl transition-all duration-200 text-white/50 hover:text-white hover:bg-white/[0.06]"
                  title="New Document"
                >
                  <FilePlusIcon className="size-[20px]" />
                </button>
                <div className="h-px w-8 bg-white/[0.08] my-1" />
                <button
                  onClick={clearWhiteboard}
                  className="p-2.5 rounded-xl transition-all duration-200 text-red-400 hover:text-red-300 hover:bg-red-500/15"
                  title="Clear"
                >
                  <Trash2Icon className="size-[20px]" />
                </button>
              </div>
              {/* Color palette as a side popup to the right of toolbar */}
              {selectedTool === "pen" && (
                <div className="absolute left-[calc(100%+12px)] top-1/2 -translate-y-1/2 bg-[#1A1A1A]/90 backdrop-blur-xl rounded-2xl p-2.5 shadow-[0_8px_32px_rgba(0,0,0,0.4)] border border-white/[0.06] z-10">
                  <div className="flex flex-col gap-2 items-center">
                    {penColors.map((color) => (
                      <button
                        key={color}
                        onClick={() => setPenColor(color)}
                        className={cn(
                          "w-[26px] h-[26px] rounded-full border-2 transition-transform hover:scale-110",
                          penColor === color
                            ? "border-white scale-110 shadow-[0_0_12px_rgba(255,255,255,0.3)]"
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
                        !allowWhiteboardEditing && "pointer-events-none",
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
                    {!allowWhiteboardEditing && (
                      <div className="absolute top-4 left-4 bg-red-500 text-white px-3 py-1.5 rounded-full text-sm font-medium z-20">
                        Editing disabled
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
                            slides={
                              activeSharedFile?.fileContent
                                ? jsonToSlides(activeSharedFile.fileContent)
                                : pptSlides
                            }
                            fileName={currentFile.name}
                            onSave={(slides) => {
                              setPptSlides(slides);
                              if (meetingId && activeSharedFile) {
                                updateFileContentMutation({
                                  fileId: activeSharedFile._id,
                                  fileContent: slidesToJson(slides),
                                  editorName: currentUserName,
                                  editorId: currentUserId,
                                }).catch((err) =>
                                  toast.error("Failed to sync changes"),
                                );
                              }
                              toast.success("Presentation saved!");
                            }}
                            onClose={closeFileView}
                            readOnly={
                              meetingId ? !isFileOwner && !canEditFile : false
                            }
                            onRequestAccess={requestEditAccess}
                            onContentChange={(slides) => {
                              // Update local state for demo mode
                              setPptSlides(slides);
                              // Sync to Convex in real meetings
                              if (
                                meetingId &&
                                activeSharedFile &&
                                (isFileOwner || canEditFile)
                              ) {
                                updateFileContentMutation({
                                  fileId: activeSharedFile._id,
                                  fileContent: slidesToJson(slides),
                                  editorName: currentUserName,
                                  editorId: currentUserId,
                                }).catch(() => {});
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
                            initialContent={
                              activeSharedFile?.fileContent ?? docxHtml
                            }
                            fileName={currentFile.name}
                            onSave={(content) => {
                              setDocxHtml(content);
                              // If using Convex, update the shared file content
                              if (meetingId && activeSharedFile) {
                                updateFileContentMutation({
                                  fileId: activeSharedFile._id,
                                  fileContent: content,
                                  editorName: currentUserName,
                                  editorId: currentUserId,
                                }).catch((err) =>
                                  toast.error("Failed to sync changes"),
                                );
                              }
                              toast.success("Document saved!");
                            }}
                            onClose={closeFileView}
                            readOnly={
                              meetingId ? !isFileOwner && !canEditFile : false
                            }
                            onRequestAccess={requestEditAccess}
                            // Real-time sync props
                            onContentChange={(content) => {
                              // Update local state
                              setDocxHtml(content);
                              // Sync to Convex in real meetings
                              if (
                                meetingId &&
                                activeSharedFile &&
                                (isFileOwner || canEditFile)
                              ) {
                                updateFileContentMutation({
                                  fileId: activeSharedFile._id,
                                  fileContent: content,
                                  editorName: currentUserName,
                                  editorId: currentUserId,
                                }).catch(() => {}); // Silent fail for real-time updates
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

            <div className="absolute bottom-4 right-4 flex items-center gap-2 bg-[#1e1e3a] rounded-lg px-3 py-2 border border-gray-700">
              <button
                onClick={() => setZoomLevel(Math.max(25, zoomLevel - 10))}
                className="text-gray-400 hover:text-white"
              >
                <ZoomOutIcon className="size-4" />
              </button>
              <span className="text-white text-sm w-12 text-center">
                {zoomLevel}%
              </span>
              <button
                onClick={() => setZoomLevel(Math.min(200, zoomLevel + 10))}
                className="text-gray-400 hover:text-white"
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
        <DialogContent className="bg-[#1e1e3a] border-gray-700 text-white">
          <DialogHeader>
            <DialogTitle>Invite Participants</DialogTitle>
            <DialogDescription className="text-gray-400">
              Share this link to invite others
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex gap-2">
              <Input
                readOnly
                value={`${typeof window !== "undefined" ? window.location.origin : ""}/meetings/collaborate?session=${sessionId}`}
                className="flex-1 bg-[#2a2a4a] border-gray-700 text-white"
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
        <DialogContent className="bg-[#1e1e3a] border-gray-700 text-white">
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
            <DialogDescription className="text-gray-400">
              Configure your session
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {/* Meeting Code Section */}
            {meetingCode && (
              <div className="p-4 bg-[#2a2a4a] rounded-lg border border-gray-700">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-gray-400 text-sm">Meeting Code</span>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(meetingCode);
                      toast.success("Meeting code copied!");
                    }}
                    className="flex items-center gap-1 text-blue-400 hover:text-blue-300 text-sm"
                  >
                    <CopyIcon className="size-3" />
                    Copy
                  </button>
                </div>
                <p className="text-2xl font-mono font-bold text-white tracking-widest text-center">
                  {meetingCode}
                </p>
                <p className="text-xs text-gray-500 text-center mt-2">
                  Share this code with others to join your meeting
                </p>
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-white">Allow whiteboard editing</span>
              <Switch
                checked={allowWhiteboardEditing}
                onCheckedChange={setAllowWhiteboardEditing}
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-white">Force spotlight on host</span>
              <Switch
                checked={forceSpotlight}
                onCheckedChange={setForceSpotlight}
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-300">
                Pen Width: {penWidth}px
              </span>
              <input
                type="range"
                min="1"
                max="20"
                value={penWidth}
                onChange={(e) => setPenWidth(Number(e.target.value))}
                className="w-24"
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

      {/* Access Control Dialog */}
      <Dialog open={showAccessDialog} onOpenChange={setShowAccessDialog}>
        <DialogContent className="bg-[#1e1e3a] border-gray-700 text-white max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldIcon className="size-5 text-blue-400" />
              File Access Control
            </DialogTitle>
            <DialogDescription className="text-gray-400">
              {currentFile
                ? isFileOwner
                  ? "Manage who can edit this file"
                  : "Request editing permission for this file"
                : "No file selected"}
            </DialogDescription>
          </DialogHeader>

          {currentFile && (
            <div className="space-y-4">
              {/* File Info */}
              <div className="flex items-center gap-3 p-3 bg-[#2a2a4a] rounded-lg">
                <div className="p-2 bg-blue-600/20 rounded">
                  <FileTextIcon className="size-5 text-blue-400" />
                </div>
                <div className="flex-1">
                  <p className="text-white font-medium text-sm">
                    {currentFile.name}
                  </p>
                  <p className="text-gray-400 text-xs">
                    Uploaded by {currentFile.ownerName}
                  </p>
                </div>
                {isFileOwner ? (
                  <span className="px-2 py-1 bg-green-600/20 text-green-400 text-xs rounded-full flex items-center gap-1">
                    <CrownIcon className="size-3" /> Owner
                  </span>
                ) : canEditFile ? (
                  <span className="px-2 py-1 bg-blue-600/20 text-blue-400 text-xs rounded-full flex items-center gap-1">
                    <UnlockIcon className="size-3" /> Can Edit
                  </span>
                ) : (
                  <span className="px-2 py-1 bg-gray-600/20 text-gray-400 text-xs rounded-full flex items-center gap-1">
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
                      <h4 className="text-sm font-medium text-white flex items-center gap-2">
                        <BellIcon className="size-4 text-yellow-400" />
                        Pending Requests (
                        {getPendingRequestsForCurrentFile().length})
                      </h4>
                      <div className="space-y-2 max-h-32 overflow-y-auto">
                        {getPendingRequestsForCurrentFile().map((req) => (
                          <div
                            key={req.id}
                            className="flex items-center justify-between p-2 bg-yellow-600/10 border border-yellow-600/30 rounded-lg"
                          >
                            <div className="flex items-center gap-2">
                              <Avatar className="size-8">
                                <AvatarImage
                                  src={`https://i.pravatar.cc/150?u=${req.requesterId}`}
                                />
                                <AvatarFallback className="text-xs">
                                  {req.requesterName.charAt(0)}
                                </AvatarFallback>
                              </Avatar>
                              <div>
                                <p className="text-white text-sm">
                                  {req.requesterName}
                                </p>
                                <p className="text-gray-400 text-xs">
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

                  {/* Manage Participants Access */}
                  <div className="space-y-2">
                    <h4 className="text-sm font-medium text-white">
                      Participants
                    </h4>
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {participants
                        .filter((p) => p.id !== currentUser.id)
                        .map((participant) => (
                          <div
                            key={participant.id}
                            className="flex items-center justify-between p-2 bg-[#2a2a4a] rounded-lg hover:bg-[#353560]"
                          >
                            <div className="flex items-center gap-2">
                              <Avatar className="size-8">
                                <AvatarImage
                                  src={
                                    participant.avatar ||
                                    `https://i.pravatar.cc/150?u=${participant.id}`
                                  }
                                />
                                <AvatarFallback className="text-xs">
                                  {participant.name.charAt(0)}
                                </AvatarFallback>
                              </Avatar>
                              <span className="text-white text-sm">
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
                                "h-7 text-xs gap-1",
                                getUserAccessStatus(participant.id)
                                  ? "bg-green-600 hover:bg-green-700"
                                  : "border-gray-600 text-gray-400 hover:text-white",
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
                  <div className="flex gap-2 pt-2 border-t border-gray-700">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1 border-gray-600 text-black hover:bg-gray-200"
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
                      className="flex-1 border-gray-600 text-black hover:bg-gray-200"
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
                    <div className="p-4 bg-[#2a2a4a] rounded-lg text-center">
                      <LockIcon className="size-8 text-gray-400 mx-auto mb-2" />
                      <p className="text-white font-medium">View Only Access</p>
                      <p className="text-gray-400 text-sm mt-1">
                        You can view but not edit this document
                      </p>
                      <Button
                        className="mt-4 bg-blue-600 hover:bg-blue-700"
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
