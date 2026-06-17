export type MeetingRole = "host" | "editor" | "viewer";

export type MeetingStatus = "scheduled" | "active" | "ended";

export type AccessRequestStatus = "pending" | "approved" | "denied";

export interface Meeting {
  _id: string;
  title: string;
  hostId: string;
  hostName: string;
  hostAvatar?: string;
  meetingCode: string;
  documentId?: string;
  status: MeetingStatus;
  organizationId?: string;
  startedAt?: number;
  endedAt?: number;
  createdAt: number;
}

export interface MeetingParticipant {
  _id: string;
  meetingId: string;
  oderId: string;
  userName: string;
  userAvatar?: string;
  role: MeetingRole;
  isActive: boolean;
  joinedAt: number;
  leftAt?: number;
}

export interface AccessRequest {
  _id: string;
  meetingId: string;
  oderId: string;
  userName: string;
  userAvatar?: string;
  requestCode: string;
  status: AccessRequestStatus;
  requestedAt: number;
  respondedAt?: number;
  respondedBy?: string;
}
