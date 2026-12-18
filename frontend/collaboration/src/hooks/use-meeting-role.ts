import { useEffect, useRef } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import { useMeetingStore } from "@/store/use-meeting-store";
import { toast } from "sonner";
import { MeetingRole } from "@/types/meeting";

/**
 * Hook to monitor and sync the user's role in a meeting
 * Uses Convex's real-time subscription for instant updates
 */
export function useMeetingRole(meetingId: Id<"meetings"> | null) {
  const { role, setRole } = useMeetingStore();
  const previousRoleRef = useRef<MeetingRole | null>(null);
  const isInitialLoadRef = useRef(true);
  
  const currentRole = useQuery(
    api.meetings.getUserRole,
    meetingId ? { meetingId } : "skip"
  );

  useEffect(() => {
    if (currentRole === undefined) {
      // Query is still loading
      return;
    }

    if (currentRole && currentRole !== role) {
      const previousRole = previousRoleRef.current;
      previousRoleRef.current = currentRole;
      setRole(currentRole);

      // Only notify for role changes after initial load
      if (!isInitialLoadRef.current && previousRole && previousRole !== currentRole) {
        if (currentRole === "editor" && previousRole === "viewer") {
          toast.success("🎉 Edit Access Granted!", {
            description: "You can now make changes to the shared document.",
            duration: 6000,
          });
        } else if (currentRole === "viewer" && previousRole === "editor") {
          toast.warning("Edit Access Revoked", {
            description: "You are now in view-only mode. You can still see all updates in real-time.",
            duration: 6000,
          });
        } else if (currentRole === "host") {
          toast.success("You are now the host", {
            duration: 3000,
          });
        }
      }

      isInitialLoadRef.current = false;
    }
  }, [currentRole, role, setRole]);

  // Reset refs when meetingId changes
  useEffect(() => {
    isInitialLoadRef.current = true;
    previousRoleRef.current = null;
  }, [meetingId]);

  return currentRole as MeetingRole | null;
}
