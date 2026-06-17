"use client";

import { ReactNode } from "react";
import { useUser } from "@clerk/nextjs";
import { useRoleChangeListener } from "@/hooks/use-role-change-events";

interface RoleChangeListenerProps {
  children: ReactNode;
}

/**
 * Component that wraps children and listens for role change events
 * Must be used inside a Liveblocks RoomProvider context
 */
export function RoleChangeListener({ children }: RoleChangeListenerProps) {
  const { user } = useUser();
  
  // Listen for role change events from the host
  useRoleChangeListener(user?.id || null);

  return <>{children}</>;
}
