"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { 
  UsersIcon, 
  BriefcaseIcon,
  UserIcon,
  FileTextIcon,
  UploadCloudIcon,
  ArrowLeftIcon,
  SparklesIcon,
  PlusIcon,
  EyeIcon,
  PencilIcon,
  ShieldIcon,
  XIcon,
  CheckIcon,
  SearchIcon,
} from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { Doc, Id } from "../../../convex/_generated/dataModel";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

type CollaborateStep = "initial" | "choose-type" | "work-options" | "select-document";

interface Permission {
  email: string;
  role: "viewer" | "editor";
}

export default function MeetingsPage() {
  const router = useRouter();
  const [step, setStep] = useState<CollaborateStep>("initial");
  const [isDragging, setIsDragging] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState<Doc<"documents"> | null>(null);
  
  // Access permissions state
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<"viewer" | "editor">("viewer");

  const createMeeting = useMutation(api.meetings.create);
  const startMeeting = useMutation(api.meetings.start);
  
  // Fetch user's documents for selection
  const documents = useQuery(api.documents.get, {
    paginationOpts: { numItems: 20, cursor: null }
  });

  const handleStartCollaboration = async (documentId?: Id<"documents">) => {
    try {
      const result = await createMeeting({ 
        title: selectedDocument?.title || "Collaboration Session",
        documentId 
      });
      await startMeeting({ meetingId: result.meetingId });
      toast.success("Collaboration started!");
      router.push(`/meetings/${result.meetingId}`);
    } catch (error: any) {
      toast.error(error.message || "Failed to start collaboration");
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    toast.info("File upload coming soon! Select a document from below.");
  };

  const handleBack = () => {
    if (step === "select-document") {
      setStep("work-options");
    } else if (step === "work-options") {
      setStep("choose-type");
      setPermissions([]);
      setSelectedDocument(null);
    } else if (step === "choose-type") {
      setStep("initial");
    }
  };

  const handleAddPermission = () => {
    if (!newEmail.trim()) {
      toast.error("Please enter an email address");
      return;
    }
    if (!newEmail.includes("@")) {
      toast.error("Please enter a valid email address");
      return;
    }
    if (permissions.some(p => p.email === newEmail.trim())) {
      toast.error("This user already has access");
      return;
    }
    setPermissions([...permissions, { email: newEmail.trim(), role: newRole }]);
    setNewEmail("");
    toast.success(`Added ${newEmail} as ${newRole}`);
  };

  const handleRemovePermission = (email: string) => {
    setPermissions(permissions.filter(p => p.email !== email));
  };

  const handleChangePermissionRole = (email: string, role: "viewer" | "editor") => {
    setPermissions(permissions.map(p => 
      p.email === email ? { ...p, role } : p
    ));
  };

  const handleSelectDocument = (doc: Doc<"documents">) => {
    setSelectedDocument(doc);
    setStep("work-options");
  };

  const handleStartWithPermissions = () => {
    if (selectedDocument) {
      handleStartCollaboration(selectedDocument._id);
    } else {
      // Go to document selection
      setStep("select-document");
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted/30 flex items-center justify-center p-6">
      <div className="max-w-2xl w-full">
        
        {/* Initial State - Collaborate Button */}
        {step === "initial" && (
          <div className="text-center space-y-8 animate-in fade-in duration-500">
            <div className="space-y-4">
              <div className="inline-flex p-4 rounded-full bg-primary/10 mb-4">
                <UsersIcon className="size-12 text-primary" />
              </div>
              <h1 className="text-4xl font-bold tracking-tight">
                Ready to Collaborate?
              </h1>
              <p className="text-lg text-muted-foreground max-w-md mx-auto">
                Start a real-time collaboration session with your team
              </p>
            </div>

            <Button 
              size="lg"
              onClick={() => setStep("choose-type")}
              className="px-12 py-6 text-lg rounded-full shadow-lg hover:shadow-xl transition-all duration-300 hover:scale-105"
            >
              <SparklesIcon className="size-5 mr-2" />
              Collaborate
            </Button>
          </div>
        )}

        {/* Step 2: Choose Type - Personal or Work */}
        {step === "choose-type" && (
          <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
            <button 
              onClick={handleBack}
              className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeftIcon className="size-4" />
              Back
            </button>

            <div className="text-center space-y-2">
              <h2 className="text-3xl font-bold">Choose Collaboration Type</h2>
              <p className="text-muted-foreground">Select how you want to collaborate</p>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              {/* Personal Option */}
              <button
                onClick={() => handleStartCollaboration()}
                className="group p-8 border-2 rounded-2xl bg-card hover:border-primary hover:shadow-lg transition-all duration-300 text-left space-y-4"
              >
                <div className="p-3 rounded-xl bg-blue-100 w-fit group-hover:bg-blue-200 transition-colors">
                  <UserIcon className="size-8 text-blue-600" />
                </div>
                <div>
                  <h3 className="text-xl font-semibold mb-2">Personal</h3>
                  <p className="text-muted-foreground text-sm">
                    Start a quick personal collaboration session without any documents
                  </p>
                </div>
              </button>

              {/* Work Option */}
              <button
                onClick={() => setStep("work-options")}
                className="group p-8 border-2 rounded-2xl bg-card hover:border-primary hover:shadow-lg transition-all duration-300 text-left space-y-4"
              >
                <div className="p-3 rounded-xl bg-purple-100 w-fit group-hover:bg-purple-200 transition-colors">
                  <BriefcaseIcon className="size-8 text-purple-600" />
                </div>
                <div>
                  <h3 className="text-xl font-semibold mb-2">Work</h3>
                  <p className="text-muted-foreground text-sm">
                    Collaborate on documents with your team in real-time
                  </p>
                </div>
              </button>
            </div>

            {/* Blank Document Option */}
            <div className="pt-4">
              <Link href="/">
                <button className="w-full group p-6 border-2 border-dashed rounded-2xl bg-card/50 hover:border-primary hover:shadow-lg transition-all duration-300 text-center space-y-2">
                  <div className="flex items-center justify-center gap-3">
                    <div className="p-2 rounded-lg bg-gray-100 group-hover:bg-gray-200 transition-colors">
                      <FileTextIcon className="size-6 text-gray-600" />
                    </div>
                    <div className="text-left">
                      <h3 className="text-lg font-semibold">Blank Document</h3>
                      <p className="text-muted-foreground text-sm">
                        Create a new document from scratch
                      </p>
                    </div>
                  </div>
                </button>
              </Link>
            </div>
          </div>
        )}

        {/* Step 3: Work Options - Access Permissions */}
        {step === "work-options" && (
          <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
            <button 
              onClick={handleBack}
              className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeftIcon className="size-4" />
              Back
            </button>

            <div className="text-center space-y-2">
              <h2 className="text-3xl font-bold">Set Access Permissions</h2>
              <p className="text-muted-foreground">Define who can view and edit the document</p>
            </div>

            {/* Selected Document */}
            {selectedDocument && (
              <div className="p-4 border rounded-xl bg-muted/30 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <FileTextIcon className="size-5 text-primary" />
                </div>
                <div className="flex-1">
                  <p className="font-medium">{selectedDocument.title}</p>
                  <p className="text-xs text-muted-foreground">Selected document</p>
                </div>
                <Button 
                  variant="ghost" 
                  size="sm"
                  onClick={() => setStep("select-document")}
                >
                  Change
                </Button>
              </div>
            )}

            {!selectedDocument && (
              <Button 
                variant="outline" 
                className="w-full py-6"
                onClick={() => setStep("select-document")}
              >
                <FileTextIcon className="size-5 mr-2" />
                Select a Document First
              </Button>
            )}

            <div className="space-y-6">
              {/* Access Permissions Header */}
              <div className="flex items-center gap-2">
                <ShieldIcon className="size-5 text-primary" />
                <h3 className="font-semibold text-lg">Access Permissions</h3>
              </div>

              {/* Add New Permission */}
              <div className="p-4 border rounded-xl bg-card space-y-4">
                <Label>Add people to collaborate</Label>
                <div className="flex gap-2">
                  <div className="flex-1 relative">
                    <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    <Input
                      placeholder="Enter email address"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleAddPermission()}
                      className="pl-10"
                    />
                  </div>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as "viewer" | "editor")}
                    className="px-3 py-2 border rounded-md bg-background text-sm"
                  >
                    <option value="viewer">Viewer</option>
                    <option value="editor">Editor</option>
                  </select>
                  <Button onClick={handleAddPermission}>
                    <PlusIcon className="size-4" />
                  </Button>
                </div>
              </div>

              {/* Permission Roles Explanation */}
              <div className="grid md:grid-cols-2 gap-4">
                <div className="p-4 border rounded-xl bg-blue-50/50 border-blue-200">
                  <div className="flex items-center gap-2 mb-2">
                    <EyeIcon className="size-5 text-blue-600" />
                    <span className="font-medium text-blue-900">Viewers</span>
                  </div>
                  <p className="text-sm text-blue-700">
                    Can see the document and all updates in real-time, but cannot make changes
                  </p>
                </div>
                <div className="p-4 border rounded-xl bg-green-50/50 border-green-200">
                  <div className="flex items-center gap-2 mb-2">
                    <PencilIcon className="size-5 text-green-600" />
                    <span className="font-medium text-green-900">Editors</span>
                  </div>
                  <p className="text-sm text-green-700">
                    Can view and edit the document, making changes that everyone sees instantly
                  </p>
                </div>
              </div>

              {/* Permissions List */}
              {permissions.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-sm font-medium text-muted-foreground">
                    People with access ({permissions.length})
                  </h4>
                  <div className="space-y-2">
                    {permissions.map((permission) => (
                      <div
                        key={permission.email}
                        className="flex items-center justify-between p-3 border rounded-lg bg-muted/30"
                      >
                        <div className="flex items-center gap-3">
                          <Avatar className="size-8">
                            <AvatarFallback>
                              {permission.email.charAt(0).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <span className="text-sm font-medium">{permission.email}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={permission.role}
                            onChange={(e) => handleChangePermissionRole(permission.email, e.target.value as "viewer" | "editor")}
                            className={cn(
                              "px-2 py-1 text-xs rounded border",
                              permission.role === "editor" 
                                ? "bg-green-100 text-green-700 border-green-200"
                                : "bg-blue-100 text-blue-700 border-blue-200"
                            )}
                          >
                            <option value="viewer">Viewer</option>
                            <option value="editor">Editor</option>
                          </select>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8"
                            onClick={() => handleRemovePermission(permission.email)}
                          >
                            <XIcon className="size-4 text-muted-foreground" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Start Collaboration Button */}
              <Button 
                size="lg" 
                className="w-full py-6 text-lg"
                onClick={handleStartWithPermissions}
                disabled={!selectedDocument}
              >
                <CheckIcon className="size-5 mr-2" />
                Start Collaboration
              </Button>

              <p className="text-xs text-center text-muted-foreground">
                You (as host) will have full control and can change permissions during the session
              </p>
            </div>
          </div>
        )}

        {/* Step 4: Select Document */}
        {step === "select-document" && (
          <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
            <button 
              onClick={handleBack}
              className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeftIcon className="size-4" />
              Back
            </button>

            <div className="text-center space-y-2">
              <h2 className="text-3xl font-bold">Select Document</h2>
              <p className="text-muted-foreground">Choose a document to collaborate on</p>
            </div>

            <div className="space-y-6">
              {/* Drag and Drop Area */}
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={cn(
                  "border-2 border-dashed rounded-2xl p-12 text-center transition-all duration-300",
                  isDragging 
                    ? "border-primary bg-primary/5 scale-[1.02]" 
                    : "border-muted-foreground/30 hover:border-muted-foreground/50"
                )}
              >
                <div className="space-y-4">
                  <div className="inline-flex p-4 rounded-full bg-muted">
                    <UploadCloudIcon className={cn(
                      "size-10 transition-colors",
                      isDragging ? "text-primary" : "text-muted-foreground"
                    )} />
                  </div>
                  <div>
                    <p className="font-medium text-lg">
                      Drag & Drop files from Drive
                    </p>
                    <p className="text-sm text-muted-foreground mt-1">
                      or select a document from below
                    </p>
                  </div>
                </div>
              </div>

              {/* Divider */}
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-muted-foreground/20"></div>
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="px-4 bg-background text-muted-foreground">
                    or choose from your documents
                  </span>
                </div>
              </div>

              {/* New Document Button */}
              <Link href="/">
                <Button variant="outline" className="w-full py-6 text-lg rounded-xl">
                  <PlusIcon className="size-5 mr-2" />
                  Create New Document
                </Button>
              </Link>

              {/* Existing Documents List */}
              {documents && documents.page.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-medium text-muted-foreground">
                    Your Documents
                  </h3>
                  <div className="grid gap-2 max-h-64 overflow-y-auto">
                    {documents.page.map((doc: Doc<"documents">) => (
                      <button
                        key={doc._id}
                        onClick={() => handleSelectDocument(doc)}
                        className="flex items-center gap-3 p-4 border rounded-xl hover:bg-muted/50 hover:border-primary/50 transition-all text-left group"
                      >
                        <div className="p-2 rounded-lg bg-muted group-hover:bg-primary/10 transition-colors">
                          <FileTextIcon className="size-5 text-muted-foreground group-hover:text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">{doc.title}</p>
                          <p className="text-xs text-muted-foreground">
                            Click to select
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {documents && documents.page.length === 0 && (
                <div className="text-center py-8 text-muted-foreground space-y-4">
                  <FileTextIcon className="size-8 mx-auto mb-2 opacity-50" />
                  <p>No documents yet. Create one to start collaborating!</p>
                  <Link href="/">
                    <Button variant="outline">
                      <ArrowLeftIcon className="size-4 mr-2" />
                      Back to Documents
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
