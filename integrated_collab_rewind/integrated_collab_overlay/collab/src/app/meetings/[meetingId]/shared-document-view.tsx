"use client";

import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import { MeetingRole } from "@/types/meeting";
import { useMeetingStore } from "@/store/use-meeting-store";
import { MeetingEditor } from "./meeting-editor";
import { MeetingDocumentRoom } from "./meeting-document-room";
import { FullscreenLoader } from "@/components/fullscreen-loader";
import { EyeIcon, PencilIcon, AlertCircleIcon } from "lucide-react";

interface SharedDocumentViewProps {
  documentId: Id<"documents">;
  meetingId: Id<"meetings">;
  userRole: MeetingRole | null;
}

export const SharedDocumentView = ({ 
  documentId, 
  meetingId,
  userRole 
}: SharedDocumentViewProps) => {
  const document = useQuery(api.documents.getById, { id: documentId });
  const { role } = useMeetingStore();
  
  // Use the real-time role from the store if available
  const effectiveRole = role || userRole;
  const canEdit = effectiveRole === "host" || effectiveRole === "editor";

  if (!document) {
    return <FullscreenLoader label="Loading document..." />;
  }

  return (
    <div className="h-full flex flex-col">
      {/* Document Header */}
      <div className="h-12 border-b flex items-center justify-between px-4 bg-muted/30">
        <div className="flex items-center gap-2">
          <span className="font-medium text-sm truncate max-w-[200px]">
            {document.title}
          </span>
        </div>
        
        <div className="flex items-center gap-2">
          {canEdit ? (
            <span className="flex items-center gap-1 text-xs text-green-600 bg-green-50 px-2 py-1 rounded">
              <PencilIcon className="size-3" />
              Editing
            </span>
          ) : (
            <span className="flex items-center gap-1 text-xs text-blue-600 bg-blue-50 px-2 py-1 rounded">
              <EyeIcon className="size-3" />
              View Only
            </span>
          )}
        </div>
      </div>

      {/* Read-only notice for viewers */}
      {!canEdit && (
        <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex items-center gap-2">
          <AlertCircleIcon className="size-4 text-amber-600" />
          <span className="text-xs text-amber-700">
            You are in view-only mode. Request edit access to make changes.
          </span>
        </div>
      )}

      {/* Document Editor */}
      <div className="flex-1 overflow-hidden">
        <MeetingDocumentRoom documentId={documentId}>
          <MeetingEditor 
            initialContent={document.initialContent} 
            canEdit={canEdit}
          />
        </MeetingDocumentRoom>
      </div>
    </div>
  );
};
