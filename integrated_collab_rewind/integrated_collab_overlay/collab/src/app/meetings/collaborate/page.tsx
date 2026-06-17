"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CollaborationRoom } from "./collaboration-room";
import { useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";

function CollaborateContent() {
  const searchParams = useSearchParams();
  const roomId = searchParams.get("roomId") || "demo-room";
  const userName = searchParams.get("userName") || "Guest";
  const isHost = searchParams.get("isHost") === "true";
  const userId = searchParams.get("userId") || undefined;

  const [joinedSession, setJoinedSession] = useState<{
    meetingId: Id<"meetings">;
    oderId: string;
    userName: string;
    meetingCode: string;
  } | null>(null);

  const getOrCreate = useMutation(api.meetings.getOrCreate);

  useEffect(() => {
    let active = true;
    async function initSession() {
      try {
        const res = await getOrCreate({
          meetingCode: roomId,
          userName: userName,
          isHost: isHost,
          userId: userId,
        });
        if (active) {
          setJoinedSession(res as any);
        }
      } catch (err) {
        console.error("Failed to join/create meeting:", err);
      }
    }
    initSession();
    return () => {
      active = false;
    };
  }, [roomId, userName, isHost, userId, getOrCreate]);

  if (!joinedSession) {
    return (
      <div className="w-full h-screen bg-[#0d0d0d] flex items-center justify-center">
        <div className="text-white/50 text-sm animate-pulse">
          Syncing collaboration...
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-screen bg-[#0d0d0d]">
      <CollaborationRoom
        sessionId={roomId}
        meetingId={joinedSession.meetingId}
        meetingCode={joinedSession.meetingCode}
        oderId={joinedSession.oderId}
        userName={joinedSession.userName}
        onLeave={() => {}}
      />
    </div>
  );
}

export default function CollaboratePage() {
  return (
    <Suspense
      fallback={
        <div className="w-full h-screen bg-[#0d0d0d] flex items-center justify-center">
          <div className="text-white/50 text-sm animate-pulse">Loading...</div>
        </div>
      }
    >
      <CollaborateContent />
    </Suspense>
  );
}
