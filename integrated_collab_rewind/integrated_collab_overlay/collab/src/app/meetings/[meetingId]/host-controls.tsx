"use client";

import { useState, useEffect } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import { AccessRequest } from "@/types/meeting";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { 
  BellIcon, 
  CheckIcon, 
  XIcon,
  KeyIcon,
  UserIcon,
} from "lucide-react";
import { toast } from "sonner";

interface HostControlsProps {
  meetingId: Id<"meetings">;
}

export const HostControls = ({ meetingId }: HostControlsProps) => {
  const [isOpen, setIsOpen] = useState(false);
  
  const pendingRequests = useQuery(api.accessRequests.getPendingRequests, { meetingId });
  const approveRequest = useMutation(api.accessRequests.approveRequest);
  const denyRequest = useMutation(api.accessRequests.denyRequest);

  // Show notification when new request comes in
  useEffect(() => {
    if (pendingRequests && pendingRequests.length > 0 && !isOpen) {
      toast.info(
        `${pendingRequests.length} pending access request(s)`,
        { 
          action: {
            label: "View",
            onClick: () => setIsOpen(true),
          },
          duration: 5000,
        }
      );
    }
  }, [pendingRequests?.length]);

  const handleApprove = async (requestId: Id<"accessRequests">) => {
    try {
      await approveRequest({ requestId });
      toast.success("Access granted");
    } catch (error: any) {
      toast.error(error.message || "Failed to approve request");
    }
  };

  const handleDeny = async (requestId: Id<"accessRequests">) => {
    try {
      await denyRequest({ requestId });
      toast.success("Request denied");
    } catch (error: any) {
      toast.error(error.message || "Failed to deny request");
    }
  };

  const requestCount = pendingRequests?.length || 0;

  return (
    <>
      {/* Notification Badge */}
      {requestCount > 0 && !isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 left-6 bg-amber-500 text-white px-4 py-3 rounded-full shadow-lg flex items-center gap-2 hover:bg-amber-600 transition-colors z-50 animate-pulse"
        >
          <BellIcon className="size-4" />
          <span>{requestCount} Access Request{requestCount > 1 ? "s" : ""}</span>
        </button>
      )}

      {/* Host Controls Panel */}
      {isOpen && (
        <div className="fixed bottom-6 left-6 w-96 bg-background border rounded-lg shadow-xl z-50 max-h-[500px] flex flex-col">
          <div className="flex items-center justify-between p-4 border-b">
            <div className="flex items-center gap-2">
              <BellIcon className="size-5" />
              <h2 className="font-semibold">Access Requests</h2>
              {requestCount > 0 && (
                <span className="bg-amber-500 text-white text-xs px-2 py-0.5 rounded-full">
                  {requestCount}
                </span>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsOpen(false)}
            >
              <XIcon className="size-4" />
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {pendingRequests && pendingRequests.length > 0 ? (
              <div className="space-y-3">
                {pendingRequests.map((request: AccessRequest) => (
                  <div
                    key={request._id}
                    className="p-3 border rounded-lg bg-muted/30"
                  >
                    <div className="flex items-start gap-3">
                      <Avatar className="size-10">
                        <AvatarImage src={request.userAvatar} />
                        <AvatarFallback>
                          <UserIcon className="size-5" />
                        </AvatarFallback>
                      </Avatar>
                      
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate">
                          {request.userName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Requested edit access
                        </p>
                        <div className="flex items-center gap-1 mt-1 text-xs text-muted-foreground">
                          <KeyIcon className="size-3" />
                          <span className="font-mono">{request.requestCode}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-2 mt-3">
                      <Button
                        size="sm"
                        onClick={() => handleApprove(request._id as Id<"accessRequests">)}
                        className="flex-1"
                      >
                        <CheckIcon className="size-4 mr-1" />
                        Approve
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleDeny(request._id as Id<"accessRequests">)}
                        className="flex-1"
                      >
                        <XIcon className="size-4 mr-1" />
                        Deny
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <BellIcon className="size-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">No pending requests</p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
