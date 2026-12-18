"use client";

import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import { MeetingRole, MeetingParticipant } from "@/types/meeting";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { 
  UsersIcon, 
  ShieldIcon, 
  PencilIcon, 
  EyeIcon,
  MoreVerticalIcon,
  UserMinusIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";

interface ParticipantsManagerProps {
  meetingId: Id<"meetings">;
  isHost: boolean;
}

export const ParticipantsManager = ({ meetingId, isHost }: ParticipantsManagerProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState<MeetingParticipant | null>(null);

  const participants = useQuery(api.meetings.getParticipants, { meetingId });
  const changeRole = useMutation(api.accessRequests.changeParticipantRole);
  const revokeAccess = useMutation(api.accessRequests.revokeEditAccess);

  const handleChangeRole = async (oderId: string, newRole: "editor" | "viewer") => {
    try {
      await changeRole({
        meetingId,
        oderId,
        newRole,
      });
      toast.success(`Role changed to ${newRole}`);
    } catch (error: any) {
      toast.error(error.message || "Failed to change role");
    }
  };

  const handleRevokeAccess = async () => {
    if (!confirmRevoke) return;
    
    try {
      await revokeAccess({
        meetingId,
        oderId: confirmRevoke.oderId,
      });
      toast.success(`Revoked edit access from ${confirmRevoke.userName}`);
      setConfirmRevoke(null);
    } catch (error: any) {
      toast.error(error.message || "Failed to revoke access");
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
      host: "bg-purple-100 text-purple-700 border-purple-200",
      editor: "bg-green-100 text-green-700 border-green-200",
      viewer: "bg-blue-100 text-blue-700 border-blue-200",
    };
    return (
      <span className={`text-xs px-2 py-0.5 rounded border ${styles[role]}`}>
        {role}
      </span>
    );
  };

  const activeParticipants = participants?.filter(p => p.isActive) || [];
  const editorCount = activeParticipants.filter(p => p.role === "editor").length;
  const viewerCount = activeParticipants.filter(p => p.role === "viewer").length;

  if (!isHost) return null;

  return (
    <>
      {/* Floating Button */}
      <button
        onClick={() => setIsOpen(true)}
        className="fixed top-20 right-6 bg-secondary text-secondary-foreground px-4 py-2 rounded-full shadow-lg flex items-center gap-2 hover:bg-secondary/80 transition-colors z-40"
      >
        <UsersIcon className="size-4" />
        <span>Manage ({activeParticipants.length})</span>
      </button>

      {/* Management Panel */}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UsersIcon className="size-5" />
              Manage Participants
            </DialogTitle>
            <DialogDescription>
              View and manage participant roles. Editors: {editorCount} | Viewers: {viewerCount}
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="max-h-[400px] pr-4">
            <div className="space-y-2">
              {activeParticipants.map((participant: MeetingParticipant) => (
                <div
                  key={participant._id}
                  className="flex items-center justify-between p-3 rounded-lg border bg-muted/30 hover:bg-muted/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Avatar className="size-10">
                      <AvatarImage src={participant.userAvatar} />
                      <AvatarFallback>
                        {participant.userName?.charAt(0)?.toUpperCase() || "U"}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="font-medium text-sm">{participant.userName}</p>
                      <div className="flex items-center gap-2 mt-1">
                        {getRoleIcon(participant.role)}
                        {getRoleBadge(participant.role)}
                      </div>
                    </div>
                  </div>

                  {/* Host cannot change their own role */}
                  {participant.role !== "host" && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon">
                          <MoreVerticalIcon className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={() => handleChangeRole(participant.oderId, "editor")}
                          disabled={participant.role === "editor"}
                        >
                          <PencilIcon className="size-4 mr-2 text-green-600" />
                          Grant Edit Access
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleChangeRole(participant.oderId, "viewer")}
                          disabled={participant.role === "viewer"}
                        >
                          <EyeIcon className="size-4 mr-2 text-blue-600" />
                          Set as Viewer
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {participant.role === "editor" && (
                          <DropdownMenuItem
                            onClick={() => setConfirmRevoke(participant)}
                            className="text-destructive focus:text-destructive"
                          >
                            <UserMinusIcon className="size-4 mr-2" />
                            Revoke Edit Access
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              ))}

              {activeParticipants.length === 0 && (
                <div className="text-center py-8 text-muted-foreground">
                  <UsersIcon className="size-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No active participants</p>
                </div>
              )}
            </div>
          </ScrollArea>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revoke Confirmation Dialog */}
      <Dialog open={!!confirmRevoke} onOpenChange={() => setConfirmRevoke(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revoke Edit Access</DialogTitle>
            <DialogDescription>
              Are you sure you want to revoke edit access from{" "}
              <span className="font-medium">{confirmRevoke?.userName}</span>?
              They will be changed to view-only mode.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmRevoke(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleRevokeAccess}>
              Revoke Access
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
