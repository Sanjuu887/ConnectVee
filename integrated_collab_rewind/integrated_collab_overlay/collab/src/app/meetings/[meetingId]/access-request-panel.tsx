"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { 
  PencilIcon, 
  XIcon, 
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  KeyIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useMeetingStore } from "@/store/use-meeting-store";

interface AccessRequestPanelProps {
  meetingId: Id<"meetings">;
}

export const AccessRequestPanel = ({ meetingId }: AccessRequestPanelProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  
  const { role } = useMeetingStore();
  const requestAccess = useMutation(api.accessRequests.requestEditAccess);
  const cancelRequest = useMutation(api.accessRequests.cancelRequest);
  const requestStatus = useQuery(api.accessRequests.getUserRequestStatus, { meetingId });

  // Don't show if user is already an editor or host
  if (role === "editor" || role === "host") {
    return null;
  }

  const handleRequestAccess = async () => {
    setIsRequesting(true);
    try {
      const result = await requestAccess({ meetingId });
      toast.success(`Access requested! Your code: ${result.requestCode}`);
    } catch (error: any) {
      toast.error(error.message || "Failed to request access");
    } finally {
      setIsRequesting(false);
    }
  };

  const handleCancelRequest = async () => {
    if (!requestStatus) return;
    
    try {
      await cancelRequest({ requestId: requestStatus._id as Id<"accessRequests"> });
      toast.success("Request cancelled");
    } catch (error: any) {
      toast.error(error.message || "Failed to cancel request");
    }
  };

  const getStatusDisplay = () => {
    if (!requestStatus) return null;

    switch (requestStatus.status) {
      case "pending":
        return (
          <div className="flex flex-col items-center gap-2 text-center">
            <ClockIcon className="size-8 text-amber-500 animate-pulse" />
            <h3 className="font-medium">Request Pending</h3>
            <p className="text-sm text-muted-foreground">
              Waiting for host approval...
            </p>
            <div className="flex items-center gap-2 bg-muted px-3 py-2 rounded-md">
              <KeyIcon className="size-4" />
              <span className="font-mono text-sm">{requestStatus.requestCode}</span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleCancelRequest}
            >
              Cancel Request
            </Button>
          </div>
        );

      case "approved":
        return (
          <div className="flex flex-col items-center gap-2 text-center">
            <CheckCircleIcon className="size-8 text-green-500" />
            <h3 className="font-medium text-green-700">Access Granted!</h3>
            <p className="text-sm text-muted-foreground">
              You can now edit the document.
            </p>
          </div>
        );

      case "denied":
        return (
          <div className="flex flex-col items-center gap-2 text-center">
            <XCircleIcon className="size-8 text-destructive" />
            <h3 className="font-medium text-destructive">Request Denied</h3>
            <p className="text-sm text-muted-foreground">
              The host declined your request.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRequestAccess}
              disabled={isRequesting}
            >
              Try Again
            </Button>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <>
      {/* Floating Button */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 bg-primary text-primary-foreground px-4 py-3 rounded-full shadow-lg flex items-center gap-2 hover:bg-primary/90 transition-colors z-50"
        >
          <PencilIcon className="size-4" />
          <span>Request Edit Access</span>
        </button>
      )}

      {/* Panel */}
      {isOpen && (
        <div className="fixed bottom-6 right-6 w-80 bg-background border rounded-lg shadow-xl z-50">
          <div className="flex items-center justify-between p-4 border-b">
            <h2 className="font-semibold">Edit Access</h2>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsOpen(false)}
            >
              <XIcon className="size-4" />
            </Button>
          </div>

          <div className="p-4">
            {requestStatus && requestStatus.status !== "denied" ? (
              getStatusDisplay()
            ) : (
              <div className="flex flex-col items-center gap-4 text-center">
                <PencilIcon className="size-8 text-muted-foreground" />
                <div>
                  <h3 className="font-medium">Want to edit?</h3>
                  <p className="text-sm text-muted-foreground mt-1">
                    Request edit access from the host to make changes to this document.
                  </p>
                </div>
                <Button
                  onClick={handleRequestAccess}
                  disabled={isRequesting}
                  className="w-full"
                >
                  {isRequesting ? "Requesting..." : "Request Edit Access"}
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
