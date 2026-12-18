"use client";

import { Button } from "@/components/ui/button";
import {
    TypeIcon,
    ImageIcon,
    SquareIcon,
    MousePointer2Icon,
    EraserIcon,
    PenIcon
} from "lucide-react";
import { useEditor } from "@tiptap/react";

interface MeetingToolbarProps {
    editor: any; // Using any for simplicity as Tiptap editor type is complex to export
}

export const MeetingToolbar = ({ editor }: MeetingToolbarProps) => {
    if (!editor) return null;

    return (
        <div className="absolute left-4 top-1/2 -translate-y-1/2 flex flex-col gap-2 p-2 bg-slate-900 border border-slate-700 rounded-2xl shadow-xl z-50">
            <ToolbarButton
                isActive={true} // Default selection
                icon={<MousePointer2Icon className="size-5" />}
                label="Select"
                onClick={() => { }}
            />
            <ToolbarButton
                isActive={editor.isActive('heading')}
                icon={<PenIcon className="size-5" />}
                label="Pen (Heading)"
                onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            />
            <ToolbarButton
                isActive={editor.isActive('taskItem')}
                icon={<SquareIcon className="size-5" />}
                label="Task"
                onClick={() => editor.chain().focus().toggleTaskList().run()}
            />
            <ToolbarButton
                isActive={editor.isActive('paragraph')}
                icon={<TypeIcon className="size-5" />}
                label="Text"
                onClick={() => editor.chain().focus().setParagraph().run()}
            />
            <ToolbarButton
                isActive={false} // Image handling requires more logic
                icon={<ImageIcon className="size-5" />}
                label="Image"
                onClick={() => {
                    // Placeholder for image upload trigger
                    const url = window.prompt('Enter image URL');
                    if (url) {
                        editor.chain().focus().setImage({ src: url }).run();
                    }
                }}
            />
            <div className="h-px w-full bg-slate-700 my-1" />
            <ToolbarButton
                isActive={false}
                icon={<EraserIcon className="size-5" />}
                label="Clear"
                onClick={() => editor.chain().focus().unsetAllMarks().run()}
            />
        </div>
    );
};

function ToolbarButton({ icon, label, onClick, isActive }: { icon: React.ReactNode, label: string, onClick: () => void, isActive?: boolean }) {
    return (
        <Button
            variant="ghost"
            size="icon"
            onClick={onClick}
            className={`rounded-xl size-10 text-slate-400 hover:text-white hover:bg-slate-800 ${isActive ? 'bg-blue-600 text-white hover:bg-blue-700' : ''}`}
            title={label}
        >
            {icon}
        </Button>
    )
}
