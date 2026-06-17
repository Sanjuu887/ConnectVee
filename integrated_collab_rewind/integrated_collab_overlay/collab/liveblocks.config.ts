// Define Liveblocks types for your application
// https://liveblocks.io/docs/api-reference/liveblocks-react#Typing-your-data
declare global {
  interface Liveblocks {
    // Each user's Presence, for useMyPresence, useOthers, etc.
    Presence: {
      // Real-time cursor coordinates
      cursor?: { x: number; y: number } | null;
      // User's current role in meeting
      meetingRole?: "host" | "editor" | "viewer";
    };

    // The Storage tree for the room, for useMutation, useStorage, etc.
    Storage: {
      leftMargin: number;
      rightMargin: number;
    };

    // Custom user info set when authenticating with a secret key
    UserMeta: {
      id: string;
      info: {
        name: string;
        avatar: string;
        color: string;
        role?: "host" | "editor" | "viewer";
      };
    };

    // Custom events, for useBroadcastEvent, useEventListener
    RoomEvent: 
      | { type: "ACCESS_GRANTED"; oderId: string }
      | { type: "ACCESS_REVOKED"; oderId: string }
      | { type: "ROLE_CHANGED"; oderId: string; newRole: "editor" | "viewer" };

    // Custom metadata set on threads, for useThreads, useCreateThread, etc.
    ThreadMetadata: {
      // Attaching coordinates to a thread
      x?: number;
      y?: number;
    };

    // Custom room info set with resolveRoomsInfo, for useRoomInfo
    RoomInfo: {
      id: string;
      name: string;
    };
  }
}

export {};
