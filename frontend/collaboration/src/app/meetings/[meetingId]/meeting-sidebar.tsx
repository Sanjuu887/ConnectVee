"use client";

import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Doc, Id } from "../../../../convex/_generated/dataModel";
import { MeetingRole, MeetingParticipant } from "@/types/meeting";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { 
  UserIcon, 
  ShieldIcon, 
  PencilIcon, 
  EyeIcon, 
  ChevronDownIcon,
  FileTextIcon,
  PlusIcon,
  Share2Icon,
  XIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { useState } from "react";
import { useRouter } from "next/navigation";

interface MeetingSidebarProps {
  meeting: Doc<"meetings">;
  activeTab: "participants" | "document";
  userRole: MeetingRole | null;
}

export const MeetingSidebar = ({ meeting, activeTab, userRole }: MeetingSidebarProps) => {
  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b">
        <h2 className="font-semibold">
          {activeTab === "participants" ? "Participants" : "Shared Document"}
        </h2>
      </div>

      <ScrollArea className="flex-1">
        {activeTab === "participants" ? (
          <ParticipantsList meeting={meeting} userRole={userRole} />
        ) : (
          <DocumentPanel meeting={meeting} userRole={userRole} />
        )}
      </ScrollArea>
    </div>
  );
};

// Participants List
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
  const revokeAccess = useMutation(api.accessRequests.revokeEditAccess);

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

  const getRoleIcon = (role: MeetingRole) => {
    switch (role) {
      case "host":
        return <ShieldIcon className="size-4 text-purple-600" />;
      case "editor":
        return <PencilIcon className="size-4 text-green-600" />;
      case "viewer":
        return <EyeIcon className="size-4 text-blue-600" />;
    }
  };

  const getRoleBadge = (role: MeetingRole) => {
    const styles = {
      host: "bg-purple-100 text-purple-700",
      editor: "bg-green-100 text-green-700",
      viewer: "bg-blue-100 text-blue-700",
    };
    return (
      <span className={`text-xs px-2 py-0.5 rounded ${styles[role]}`}>
        {role}
      </span>
    );
  };

  if (!participants) {
    return <div className="p-4 text-muted-foreground">Loading...</div>;
  }

  return (
    <div className="p-4 space-y-2">
      {participants.map((participant: MeetingParticipant) => (
        <div
          key={participant._id}
          className="flex items-center justify-between p-2 rounded-md hover:bg-muted"
        >
          <div className="flex items-center gap-3">
            <Avatar className="size-8">
              <AvatarImage src={participant.userAvatar} />
              <AvatarFallback>
                {participant.userName?.charAt(0)?.toUpperCase() || "U"}
              </AvatarFallback>
            </Avatar>
            <div className="flex flex-col">
              <span className="text-sm font-medium">{participant.userName}</span>
              {getRoleBadge(participant.role)}
            </div>
          </div>

          {/* Host can change roles of non-host participants */}
          {userRole === "host" && participant.role !== "host" && meeting.documentId && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm">
                  <ChevronDownIcon className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onClick={() => handleChangeRole(participant.oderId, "editor")}
                  disabled={participant.role === "editor"}
                >
                  <PencilIcon className="size-4 mr-2" />
                  Make Editor
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handleChangeRole(participant.oderId, "viewer")}
                  disabled={participant.role === "viewer"}
                >
                  <EyeIcon className="size-4 mr-2" />
                  Make Viewer
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      ))}

      {participants.length === 0 && (
        <p className="text-muted-foreground text-sm">No participants yet</p>
      )}
    </div>
  );
}

// Document Panel
function DocumentPanel({ 
  meeting, 
  userRole 
}: { 
  meeting: Doc<"meetings">; 
  userRole: MeetingRole | null;
}) {
  const router = useRouter();
  const [showDocumentPicker, setShowDocumentPicker] = useState(false);
  
  const shareDocument = useMutation(api.meetings.shareDocument);
  const stopSharing = useMutation(api.meetings.stopSharingDocument);

  // Get user's documents for sharing
  const documents = useQuery(api.documents.get, { 
    paginationOpts: { numItems: 20, cursor: null } 
  });

  const handleShareDocument = async (documentId: Id<"documents">) => {
    try {
      await shareDocument({
        meetingId: meeting._id,
        documentId,
      });
      toast.success("Document shared with meeting");
      setShowDocumentPicker(false);
    } catch (error) {
      toast.error("Failed to share document");
    }
  };

  const handleStopSharing = async () => {
    try {
      await stopSharing({ meetingId: meeting._id });
      toast.success("Stopped sharing document");
    } catch (error) {
      toast.error("Failed to stop sharing");
    }
  };

  return (
    <div className="p-4 space-y-4">
      {meeting.documentId ? (
        <div className="space-y-4">
          <div className="p-4 border rounded-md bg-muted/50">
            <div className="flex items-center gap-2 mb-2">
              <FileTextIcon className="size-5 text-blue-600" />
              <span className="font-medium">Document is being shared</span>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              {userRole === "host" || userRole === "editor" 
                ? "You can edit this document"
                : "You are viewing this document (read-only)"}
            </p>
            
            {userRole === "host" && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleStopSharing}
                className="w-full"
              >
                <XIcon className="size-4 mr-2" />
                Stop Sharing
              </Button>
            )}
          </div>

          {userRole === "viewer" && (
            <div className="p-4 border rounded-md border-dashed">
              <p className="text-sm text-muted-foreground mb-2">
                Want to edit? Request access from the host.
              </p>
              <RequestAccessButton meetingId={meeting._id} />
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-4 border rounded-md border-dashed text-center">
            <Share2Icon className="size-8 mx-auto mb-2 text-muted-foreground" />
            <p className="text-sm text-muted-foreground mb-4">
              No document is currently being shared
            </p>
            
            {(userRole === "host" || userRole === "editor") && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowDocumentPicker(!showDocumentPicker)}
              >
                <PlusIcon className="size-4 mr-2" />
                Share a Document
              </Button>
            )}
          </div>

          {showDocumentPicker && documents && (
            <div className="space-y-2">
              <h3 className="text-sm font-medium">Select a document:</h3>
              <div className="max-h-60 overflow-y-auto space-y-1">
                {documents.page.map((doc) => (
                  <button
                    key={doc._id}
                    onClick={() => handleShareDocument(doc._id)}
                    className="w-full p-2 text-left text-sm rounded-md hover:bg-muted flex items-center gap-2"
                  >
                    <FileTextIcon className="size-4" />
                    {doc.title}
                  </button>
                ))}
                {documents.page.length === 0 && (
                  <p className="text-sm text-muted-foreground">No documents found</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Request Access Button
function RequestAccessButton({ meetingId }: { meetingId: Id<"meetings"> }) {
  const requestAccess = useMutation(api.accessRequests.requestEditAccess);
  const requestStatus = useQuery(api.accessRequests.getUserRequestStatus, { meetingId });
  const [isRequesting, setIsRequesting] = useState(false);

  const handleRequestAccess = async () => {
    setIsRequesting(true);
    try {
      const result = await requestAccess({ meetingId });
      toast.success(`Access requested! Code: ${result.requestCode}`);
    } catch (error: any) {
      toast.error(error.message || "Failed to request access");
    } finally {
      setIsRequesting(false);
    }
  };

  if (requestStatus?.status === "pending") {
    return (
      <div className="text-center">
        <p className="text-sm text-amber-600 mb-1">Request pending...</p>
        <p className="text-xs text-muted-foreground">
          Code: {requestStatus.requestCode}
        </p>
      </div>
    );
  }

  if (requestStatus?.status === "denied") {
    return (
      <div className="text-center">
        <p className="text-sm text-destructive mb-2">Request was denied</p>
        <Button
          variant="outline"
          size="sm"
          onClick={handleRequestAccess}
          disabled={isRequesting}
        >
          Request Again
        </Button>
      </div>
    );
  }

  return (
    <Button
      variant="default"
      size="sm"
      onClick={handleRequestAccess}
      disabled={isRequesting}
      className="w-full"
    >
      <PencilIcon className="size-4 mr-2" />
      Request Edit Access
    </Button>
  );
}
