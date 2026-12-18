"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  ControlBar,
  useTracks,
  useLocalParticipant
} from "@livekit/components-react";
import "@livekit/components-styles";
import { Track } from "livekit-client";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Doc, Id } from "../../../../convex/_generated/dataModel";
import { MeetingRole } from "@/types/meeting";
import { useMeetingStore } from "@/store/use-meeting-store";
import { useMeetingRole } from "@/hooks/use-meeting-role";

// New Components
import { MeetingLeftSidebar } from "./meeting-left-sidebar";
import { MeetingToolbar } from "./meeting-toolbar";
import { FileUploadDialog } from "./file-upload-dialog";
import { MeetingEditor } from "./meeting-editor";
import { AccessRequestPanel } from "./access-request-panel";
import { HostControls } from "./host-controls";
import { Button } from "@/components/ui/button";
import {
  SettingsIcon,
  ShareIcon,
  UsersIcon,
  MessageSquareIcon,
  MonitorUpIcon,
  ClockIcon,
  UserPlusIcon
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

interface MeetingRoomProps {
  meeting: Doc<"meetings">;
  token: string;
  userRole: MeetingRole | null;
}

export const MeetingRoom = ({ meeting, token, userRole }: MeetingRoomProps) => {
  const router = useRouter();
  const [isJoined, setIsJoined] = useState(false);
  const { setIsDocumentShared, role } = useMeetingStore();

  const leaveMeeting = useMutation(api.meetings.leave);
  // Real-time role monitoring
  const currentRole = useMeetingRole(meeting._id);
  const effectiveRole = currentRole || userRole;

  // Initial Join View
  if (!isJoined) {
    return (
      <div className="h-screen w-full bg-white flex flex-col items-center justify-center space-y-6">
        <h1 className="text-4xl font-bold tracking-tight text-slate-900">
          Ready to collaborate?
        </h1>
        <p className="text-slate-500 max-w-md text-center">
          You are about to join <strong>{meeting.title}</strong>.
          Check your audio and video settings before entering.
        </p>

        <Button
          size="lg"
          className="h-12 px-8 text-lg font-semibold bg-blue-600 hover:bg-blue-700 shadow-lg hover:shadow-xl transition-all"
          onClick={() => setIsJoined(true)}
        >
          Collaborate
        </Button>

        <div className="mt-8 text-xs text-slate-400">
          Meeting ID: {meeting.meetingCode}
        </div>
      </div>
    );
  }

  // LiveKit Room Wrapper
  return (
    <LiveKitRoom
      token={token}
      serverUrl={process.env.NEXT_PUBLIC_LIVEKIT_URL}
      connect={true}
      onDisconnected={() => router.push("/")}
      data-lk-theme="default"
      className="h-screen bg-black"
    >
      <MeetingContent
        meeting={meeting}
        effectiveRole={effectiveRole}
        onLeave={() => {
          leaveMeeting({ meetingId: meeting._id });
          router.push("/");
        }}
      />
      <RoomAudioRenderer />
    </LiveKitRoom>
  );
};

// Main Meeting Content Split View
function MeetingContent({
  meeting,
  effectiveRole,
  onLeave
}: {
  meeting: Doc<"meetings">,
  effectiveRole: MeetingRole | null,
  onLeave: () => void
}) {
  const { localParticipant } = useLocalParticipant();
  const [isMicEnabled, setIsMicEnabled] = useState(true);
  const [isCameraEnabled, setIsCameraEnabled] = useState(true);

  const shareDocument = useMutation(api.meetings.shareDocument);
  const stopSharing = useMutation(api.meetings.stopSharingDocument);

  const toggleMic = () => {
    if (localParticipant) {
      const enabled = !isMicEnabled;
      localParticipant.setMicrophoneEnabled(enabled);
      setIsMicEnabled(enabled);
    }
  };

  const toggleCamera = () => {
    if (localParticipant) {
      const enabled = !isCameraEnabled;
      localParticipant.setCameraEnabled(enabled);
      setIsCameraEnabled(enabled);
    }
  };

  const handleFileUploaded = async (documentId: Id<"documents">) => {
    try {
      await shareDocument({ meetingId: meeting._id, documentId });
      toast.success("Document uploaded and shared!");
    } catch (error) {
      toast.error("Failed to share document");
    }
  };

  const handleStopSharing = async () => {
    try {
      await stopSharing({ meetingId: meeting._id });
      toast.success("Stopped sharing");
    } catch (error) {
      toast.error("Failed to stop sharing");
    }
  };

  return (
    <div className="flex h-full w-full bg-[#1e1e1e] text-white overflow-hidden font-sans">
      {/* LEFT SIDEBAR (Participants, Host Controls, Media) */}
      <MeetingLeftSidebar
        meeting={meeting}
        userRole={effectiveRole}
        isMicEnabled={isMicEnabled}
        isCameraEnabled={isCameraEnabled}
        onToggleMic={toggleMic}
        onToggleCamera={toggleCamera}
      // Pass props for control...
      />

      {/* RIGHT MAIN AREA */}
      <div className="flex-1 flex flex-col min-w-0 relative bg-[#0f1115]">

        {/* Top Header Bar */}
        <div className="h-16 border-b border-white/10 flex items-center justify-between px-6 bg-[#0f1115]">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <div className="size-2 rounded-full bg-red-500 animate-pulse" />
              Live
            </div>
            <h2 className="text-lg font-semibold">{meeting.title}</h2>
          </div>

          <div className="flex items-center gap-6">
            <div className="flex flex-col items-end">
              <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Duration</span>
              <div className="flex items-center gap-1.5 font-mono text-sm">
                <ClockIcon className="size-3.5 text-blue-400" />
                01:42:12
              </div>
            </div>
            <Button className="bg-blue-600 hover:bg-blue-700 text-white gap-2">
              <UserPlusIcon className="size-4" />
              Invite
            </Button>
            <Avatar className="size-9 border-2 border-white/10">
              <AvatarImage src="" />
              <AvatarFallback className="bg-purple-600 text-white">L</AvatarFallback>
            </Avatar>
          </div>
        </div>

        {/* Main Canvas / Whiteboard Area */}
        <div className="flex-1 relative overflow-hidden bg-[#15171c]">
          {/* Toolbar overlay */}
          <MeetingToolbar editor={null} />  {/* Need to lift editor state up to pass here if we want toolbar to work, for now visual placeholder */}

          {/* The Editor View */}
          <div className="absolute inset-0 flex flex-col">

            {/* Access Request Overlay for Viewers */}
            {effectiveRole === "viewer" && meeting.documentId && (
              <div className="absolute top-4 right-4 z-50">
                <AccessRequestPanel meetingId={meeting._id} />
              </div>
            )}

            {/* Host Controls Overlay for Access Requests */}
            {effectiveRole === "host" && (
              <div className="absolute bottom-4 right-4 z-50">
                <HostControls meetingId={meeting._id} />
              </div>
            )}

            {/* We use the MeetingEditor here, assuming it handles its own scrolling/layout */}
            <MeetingEditor
              canEdit={effectiveRole === "host" || effectiveRole === "editor"}
              initialContent=""
            />
          </div>
        </div>

        {/* Bottom Action Bar */}
        <div className="h-20 bg-[#0f1115] border-t border-white/10 flex items-center justify-between px-8">

          {/* Local User Media Status (Mini) */}
          <div className="flex items-center gap-4">
            <div className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
              <Button variant="ghost" size="icon" className={!isMicEnabled ? "text-red-500" : ""}>
                {isMicEnabled ? <MicIcon className="size-5" /> : <MicOffIcon className="size-5" />}
              </Button>
              <span>Mute</span>
            </div>
            <div className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
              <Button variant="ghost" size="icon" className={!isCameraEnabled ? "text-red-500" : ""}>
                {isCameraEnabled ? <VideoIcon className="size-5" /> : <VideoOffIcon className="size-5" />}
              </Button>
              <span>Stop Video</span>
            </div>
          </div>

          {/* Center Actions */}
          <div className="flex items-center gap-2">
            <Button variant="secondary" className="gap-2 h-10 px-4 bg-white/5 hover:bg-white/10 text-white border-0">
              <MonitorUpIcon className="size-4" />
              Share Screen
            </Button>
            <Button className="gap-2 h-10 px-6 bg-blue-600 hover:bg-blue-500 text-white">
              <PencilIcon className="size-4" />
              Whiteboard
            </Button>
            <Button variant="secondary" className="gap-2 h-10 px-4 bg-white/5 hover:bg-white/10 text-white border-0">
              <UsersIcon className="size-4" />
              People (12)
            </Button>
            <Button variant="secondary" className="gap-2 h-10 px-4 bg-white/5 hover:bg-white/10 text-white border-0">
              <MessageSquareIcon className="size-4" />
              Chat
            </Button>
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-3">
            <FileUploadDialog
              meetingId={meeting._id}
              onFileUploaded={handleFileUploaded}
            />
            {effectiveRole === "host" && meeting.documentId && (
              <Button variant="outline" onClick={handleStopSharing} className="text-red-400 border-red-900/50 hover:bg-red-900/20">
                Stop Sharing
              </Button>
            )}
            <Button
              variant="destructive"
              className="h-10 px-6 font-semibold"
              onClick={onLeave}
            >
              Leave Meeting
            </Button>
          </div>
        </div>

      </div>
    </div>
  );
}

// Icons for bottom bar
import {
  MicIcon,
  MicOffIcon,
  VideoIcon,
  VideoOffIcon,
  PencilIcon
} from "lucide-react";


// --- Previous Components ---
// Note: We are replacing the previous Monolithic MeetingRoom,
// so we don't need to keep the old sub-components like 'VideoGrid'
// inside this file as they are moved or handled by new structure.

