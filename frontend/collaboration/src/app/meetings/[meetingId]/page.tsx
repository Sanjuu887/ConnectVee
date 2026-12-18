"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import { useMeetingStore } from "@/store/use-meeting-store";
import { MeetingRoom } from "./meeting-room";
import { FullscreenLoader } from "@/components/fullscreen-loader";
import { toast } from "sonner";

interface MeetingPageProps {
  params: Promise<{ meetingId: Id<"meetings"> }>;
}

const MeetingPage = ({ params }: MeetingPageProps) => {
  const router = useRouter();
  const [meetingId, setMeetingId] = useState<Id<"meetings"> | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const { setMeetingId: setStoreMeetingId, setRole, reset } = useMeetingStore();

  // Resolve params
  useEffect(() => {
    params.then((p) => setMeetingId(p.meetingId));
  }, [params]);

  const meeting = useQuery(
    api.meetings.getById,
    meetingId ? { meetingId } : "skip"
  );
  const userRole = useQuery(
    api.meetings.getUserRole,
    meetingId ? { meetingId } : "skip"
  );

  // Get LiveKit token
  useEffect(() => {
    if (!meetingId) return;

    const getToken = async () => {
      try {
        const response = await fetch("/api/livekit-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ room: meetingId }),
        });

        if (!response.ok) {
          throw new Error("Failed to get token");
        }

        const data = await response.json();
        setToken(data.token);
      } catch (error) {
        console.error("Failed to get LiveKit token:", error);
        toast.error("Failed to connect to meeting");
      }
    };

    getToken();
  }, [meetingId]);

  // Update store when role changes
  useEffect(() => {
    if (meetingId) {
      setStoreMeetingId(meetingId);
    }
    if (userRole) {
      setRole(userRole);
    }
  }, [meetingId, userRole, setStoreMeetingId, setRole]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      reset();
    };
  }, [reset]);

  if (!meetingId || !meeting || !token || userRole === undefined) {
    return <FullscreenLoader label="Joining meeting..." />;
  }

  if (meeting.status === "ended") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">
        <h1 className="text-2xl font-semibold">Meeting Ended</h1>
        <p className="text-muted-foreground">This meeting has ended.</p>
        <button
          onClick={() => router.push("/")}
          className="px-4 py-2 bg-primary text-primary-foreground rounded-md"
        >
          Go Home
        </button>
      </div>
    );
  }

  return (
    <MeetingRoom
      meeting={meeting}
      token={token}
      userRole={userRole}
    />
  );
};

export default MeetingPage;
