"use client";

import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { PlusIcon, FileIcon, UploadCloudIcon } from "lucide-react";
import { useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import { toast } from "sonner";

interface FileUploadDialogProps {
    meetingId: Id<"meetings">;
    onFileUploaded: (documentId: Id<"documents">) => void;
}

export const FileUploadDialog = ({ meetingId, onFileUploaded }: FileUploadDialogProps) => {
    const [isOpen, setIsOpen] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Mutations (assuming these exist or similar ones do)
    const createDocument = useMutation(api.documents.create);
    const generateUploadUrl = useMutation(api.documents.generateUploadUrl);

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsUploading(true);
        try {
            // 1. Get upload URL
            const postUrl = await generateUploadUrl();

            // 2. Upload file
            const result = await fetch(postUrl, {
                method: "POST",
                headers: { "Content-Type": file.type },
                body: file,
            });
            const { storageId } = await result.json();

            // 3. Create document record
            const documentId = await createDocument({
                title: file.name,
                initialContent: "", // Or handle file content extraction
                // storageId: storageId, // If schema supports it
            });

            // 4. Callback
            onFileUploaded(documentId);
            setIsOpen(false);
            toast.success("File uploaded successfully");

        } catch (error) {
            console.error(error);
            toast.error("Failed to upload file");
        } finally {
            setIsUploading(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
                <Button variant="ghost" className="flex flex-col items-center h-auto py-2 px-4 gap-1">
                    <div className="size-8 rounded-full bg-slate-800 flex items-center justify-center text-white">
                        <UploadCloudIcon className="size-4" />
                    </div>
                    <span className="text-[10px] text-muted-foreground">Upload</span>
                </Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Upload File to Meeting</DialogTitle>
                </DialogHeader>

                <div className="flex flex-col items-center justify-center p-8 border-2 border-dashed rounded-lg space-y-4">
                    <div className="size-12 bg-blue-50 rounded-full flex items-center justify-center">
                        <FileIcon className="size-6 text-blue-600" />
                    </div>
                    <p className="text-sm text-center text-muted-foreground">
                        Click the button below to select a file from your computer.
                    </p>

                    <Button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isUploading}
                        className="relative"
                    >
                        {isUploading ? "Uploading..." : "Select File"}
                        <PlusIcon className="ml-2 size-4" />
                    </Button>
                    <input
                        type="file"
                        ref={fileInputRef}
                        className="hidden"
                        onChange={handleFileSelect}
                    />
                </div>
            </DialogContent>
        </Dialog>
    );
};
