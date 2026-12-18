import { create } from "zustand";
import { MeetingRole } from "@/types/meeting";

interface MeetingState {
  meetingId: string | null;
  role: MeetingRole | null;
  isDocumentShared: boolean;
  isMicEnabled: boolean;
  isCameraEnabled: boolean;
  isScreenSharing: boolean;
  setMeetingId: (meetingId: string | null) => void;
  setRole: (role: MeetingRole | null) => void;
  setIsDocumentShared: (isShared: boolean) => void;
  setIsMicEnabled: (enabled: boolean) => void;
  setIsCameraEnabled: (enabled: boolean) => void;
  setIsScreenSharing: (sharing: boolean) => void;
  reset: () => void;
}

export const useMeetingStore = create<MeetingState>((set) => ({
  meetingId: null,
  role: null,
  isDocumentShared: false,
  isMicEnabled: true,
  isCameraEnabled: true,
  isScreenSharing: false,
  setMeetingId: (meetingId) => set({ meetingId }),
  setRole: (role) => set({ role }),
  setIsDocumentShared: (isDocumentShared) => set({ isDocumentShared }),
  setIsMicEnabled: (isMicEnabled) => set({ isMicEnabled }),
  setIsCameraEnabled: (isCameraEnabled) => set({ isCameraEnabled }),
  setIsScreenSharing: (isScreenSharing) => set({ isScreenSharing }),
  reset: () =>
    set({
      meetingId: null,
      role: null,
      isDocumentShared: false,
      isMicEnabled: true,
      isCameraEnabled: true,
      isScreenSharing: false,
    }),
}));
