"use client";

import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Doc, Id } from "../../../../convex/_generated/dataModel";
import { MeetingRole, MeetingParticipant } from "@/types/meeting";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { 
  ShieldIcon, 
  PencilIcon, 
  EyeIcon, 
  ChevronDownIcon,
  MicIcon,
  MicOffIcon,
  VideoIcon,
  VideoOffIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { useTracks, VideoTrack } from "@livekit/components-react";
import { Track } from "livekit-client";

interface MeetingLeftSidebarProps {
  meeting: Doc<"meetings">;
  userRole: MeetingRole | null;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  isMicEnabled: boolean;
  isCameraEnabled: boolean;
}

export const MeetingLeftSidebar = ({ 
  meeting, 
  userRole,
  onToggleMic,
  onToggleCamera,
  isMicEnabled,
  isCameraEnabled
}: MeetingLeftSidebarProps) => {
  return (
    <div className="flex flex-col h-full bg-card border-r w-[320px]">
      {/* Video Grid Area - Simplified for Sidebar */}
      <div className="h-1/3 min-h-[200px] border-b bg-black relative p-2 overflow-hidden">
        <SidebarVideoGrid />
      </div>

      {/* Host Controls Section */}
      <div className="p-4 border-b">
        <h3 className="text-xs font-semibold text-muted-foreground mb-4 uppercase tracking-wider">
          Host Permissions
        </h3>
        <div className="space-y-4">
           {/* Placeholder for host controls toggles */}
           <div className="flex items-center justify-between">
              <span className="text-sm">Allow whiteboard editing</span>
              <div className="h-5 w-9 bg-blue-600 rounded-full cursor-pointer relative">
                <div className="absolute right-1 top-1 h-3 w-3 bg-white rounded-full" />
              </div>
           </div>
           {userRole === "host" && (
             <Button variant="destructive" className="w-full text-xs h-8">
               Mute All Participants
             </Button>
           )}
        </div>
      </div>

      {/* Participants List */}
      <div className="flex-1 overflow-hidden flex flex-col">
        <div className="p-4 pb-2">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Participants
            </h3>
        </div>
        <ScrollArea className="flex-1">
          <ParticipantsList meeting={meeting} userRole={userRole} />
        </ScrollArea>
      </div>

      {/* Media Controls Footer */}
      <div className="p-4 border-t bg-muted/50 flex items-center justify-around">
        <Button 
            variant={isMicEnabled ? "outline" : "destructive"} 
            size="icon" 
            className="rounded-full size-12"
            onClick={onToggleMic}
        >
            {isMicEnabled ? <MicIcon className="size-5" /> : <MicOffIcon className="size-5" />}
        </Button>
        <Button 
            variant={isCameraEnabled ? "outline" : "destructive"} 
            size="icon" 
            className="rounded-full size-12"
            onClick={onToggleCamera}
        >
            {isCameraEnabled ? <VideoIcon className="size-5" /> : <VideoOffIcon className="size-5" />}
        </Button>
      </div>
    </div>
  );
};

function SidebarVideoGrid() {
    const tracks = useTracks([Track.Source.Camera], { onlySubscribed: true });
    
    // Just showing the first few active cameras for the sidebar view
    return (
        <div className="grid grid-cols-2 gap-2 h-full">
            {tracks.slice(0, 4).map((track) => (
                <div key={track.participant.identity} className="relative rounded bg-muted overflow-hidden border border-white/10">
                    <VideoTrack trackRef={track} className="size-full object-cover" />
                    <div className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-black/60 rounded text-[10px] text-white truncate max-w-[90%]">
                        {track.participant.name || track.participant.identity}
                    </div>
                </div>
            ))}
            {tracks.length === 0 && (
                <div className="col-span-2 flex items-center justify-center text-white/50 text-xs">
                    No active video
                </div>
            )}
        </div>
    );
}

// Reusing Participants Logic
function ParticipantsList({ 
  meeting, 
  userRole 
}: { 
  meeting: Doc<"meetings">; 
  userRole: MeetingRole | null;
}) {
  const participants = useQuery(api.meetings.getParticipants, { 
    meetingId: meeting._id 
  });
  const changeRole = useMutation(api.accessRequests.changeParticipantRole);

  const handleChangeRole = async (oderId: string, newRole: "editor" | "viewer") => {
    try {
      await changeRole({
        meetingId: meeting._id,
        oderId,
        newRole,
      });
      toast.success(`Role changed to ${newRole}`);
    } catch (error) {
      toast.error("Failed to change role");
    }
  };

  const getRoleBadge = (role: MeetingRole) => {
     // Simplifying badge for sidebar
    const colors = {
      host: "bg-purple-100 text-purple-700",
      editor: "bg-green-100 text-green-700",
      viewer: "bg-blue-100 text-blue-700",
    };
    return (
      <span className={`text-[10px] px-1.5 py-0.5 rounded ${colors[role]}`}>
        {role.toUpperCase()}
      </span>
    );
  };

  if (!participants) {
    return <div className="p-4 text-xs text-muted-foreground">Loading participants...</div>;
  }

  return (
    <div className="p-2 space-y-1">
      {participants.map((participant: MeetingParticipant) => (
        <div
          key={participant._id}
          className="flex items-center justify-between p-2 rounded-lg hover:bg-muted/80 transition-colors group"
        >
          <div className="flex items-center gap-3 overflow-hidden">
            <Avatar className="size-8 border-2 border-background">
              <AvatarImage src={participant.userAvatar} />
              <AvatarFallback className="text-xs">
                {participant.userName?.charAt(0)?.toUpperCase() || "U"}
              </AvatarFallback>
            </Avatar>
            <div className="flex flex-col overflow-hidden">
              <span className="text-sm font-medium truncate">{participant.userName}</span>
              <div className="flex">
                  {getRoleBadge(participant.role)}
              </div>
            </div>
          </div>

          {userRole === "host" && participant.role !== "host" && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="size-6 opacity-0 group-hover:opacity-100">
                  <ChevronDownIcon className="size-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => handleChangeRole(participant.oderId, "editor")}>
                  <PencilIcon className="size-3 mr-2" /> Make Editor
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleChangeRole(participant.oderId, "viewer")}>
                  <EyeIcon className="size-3 mr-2" /> Make Viewer
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      ))}
    </div>
  );
}
