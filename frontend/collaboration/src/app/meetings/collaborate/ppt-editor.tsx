"use client";

import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
  TrashIcon,
  SaveIcon,
  XIcon,
  DownloadIcon,
  LockIcon,
  UnlockIcon,
  BoldIcon,
  ItalicIcon,
  UnderlineIcon,
  AlignLeftIcon,
  AlignCenterIcon,
  AlignRightIcon,
  TypeIcon,
  ImageIcon,
  SquareIcon,
  CircleIcon,
  MinusIcon,
  StrikethroughIcon,
  ListIcon,
  ListOrderedIcon,
  HighlighterIcon,
  PaletteIcon,
  ChevronDownIcon,
  PaintBucketIcon,
  IndentIcon,
  OutdentIcon,
  SuperscriptIcon,
  SubscriptIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

// Remote cursor interface for live collaboration
export interface RemoteCursor {
  oderId: string;
  userName: string;
  userColor: string;
  cursorPosition?: number;
  selectionStart?: number;
  selectionEnd?: number;
  isTyping: boolean;
  slideIndex?: number;
}

export interface Slide {
  id: string;
  content: string;
  notes: string;
  backgroundColor: string;
}

// Separate component for slide content to prevent re-renders
interface SlideContentProps {
  slideContentRef: React.RefObject<HTMLDivElement | null>;
  content: string;
  readOnly: boolean;
  onContentChange: () => void;
  onCursorChange?: (
    position: number,
    selectionStart?: number,
    selectionEnd?: number,
    isTyping?: boolean,
  ) => void;
  remoteCursors?: RemoteCursor[];
  currentSlideIndex?: number;
  currentUserId?: string;
}

function SlideContent({
  slideContentRef,
  content,
  readOnly,
  onContentChange,
  onCursorChange,
  remoteCursors = [],
  currentSlideIndex = 0,
  currentUserId,
}: SlideContentProps) {
  const localRef = useRef<HTMLDivElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const debounceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastLocalContentRef = useRef<string>("");
  const [cursorPositions, setCursorPositions] = useState<
    Record<string, { top: number; left: number }>
  >({});

  // Filter cursors for current slide (memoized to prevent infinite re-renders)
  const slideCursors = useMemo(
    () =>
      remoteCursors.filter(
        (cursor) =>
          cursor.oderId !== currentUserId &&
          (cursor.slideIndex === undefined ||
            cursor.slideIndex === currentSlideIndex),
      ),
    [remoteCursors, currentUserId, currentSlideIndex],
  );

  // Calculate cursor position from character offset
  const calculateCursorPosition = useCallback(
    (charPosition: number): { top: number; left: number } | null => {
      const container = localRef.current;
      if (!container || charPosition === undefined) return null;

      try {
        // Walk through text nodes to find the position
        const walker = document.createTreeWalker(
          container,
          NodeFilter.SHOW_TEXT,
          null,
        );

        let currentOffset = 0;
        let node: Text | null = null;

        while ((node = walker.nextNode() as Text)) {
          const nodeLength = node.textContent?.length || 0;
          if (currentOffset + nodeLength >= charPosition) {
            // Found the node containing our position
            const offsetInNode = charPosition - currentOffset;

            // Create a range at the exact position
            const range = document.createRange();
            const safeOffset = Math.min(offsetInNode, nodeLength);
            range.setStart(node, safeOffset);
            range.collapse(true);

            // Get position relative to the container
            const rects = range.getClientRects();
            if (rects.length > 0) {
              const containerRect = container.getBoundingClientRect();
              return {
                top: rects[0].top - containerRect.top,
                left: rects[0].left - containerRect.left,
              };
            }
            break;
          }
          currentOffset += nodeLength;
        }

        // Fallback: position at the end
        if (container.lastChild) {
          const range = document.createRange();
          range.selectNodeContents(container);
          range.collapse(false);
          const rects = range.getClientRects();
          if (rects.length > 0) {
            const containerRect = container.getBoundingClientRect();
            return {
              top: rects[0].top - containerRect.top,
              left: rects[0].left - containerRect.left,
            };
          }
        }
      } catch (e) {
        console.error("Error calculating cursor position:", e);
      }

      return { top: 16, left: 16 }; // Default position
    },
    [],
  );

  // Update cursor positions when remote cursors change
  useEffect(() => {
    const newPositions: Record<string, { top: number; left: number }> = {};

    slideCursors.forEach((cursor) => {
      if (cursor.cursorPosition !== undefined) {
        const pos = calculateCursorPosition(cursor.cursorPosition);
        if (pos) {
          newPositions[cursor.oderId] = pos;
        }
      }
    });

    setCursorPositions(newPositions);
  }, [slideCursors, calculateCursorPosition]);

  // Get current cursor position
  const getCurrentCursorPosition = useCallback((): number => {
    const selection = window.getSelection();
    if (!selection || !localRef.current) return 0;

    if (selection.rangeCount === 0) return 0;

    const range = selection.getRangeAt(0);

    // Check if selection is within our container
    if (!localRef.current.contains(range.startContainer)) return 0;

    // Count characters up to the cursor
    const walker = document.createTreeWalker(
      localRef.current,
      NodeFilter.SHOW_TEXT,
      null,
    );

    let charCount = 0;
    let node: Text | null = null;

    while ((node = walker.nextNode() as Text)) {
      if (node === range.startContainer) {
        return charCount + range.startOffset;
      }
      charCount += node.textContent?.length || 0;
    }

    return charCount;
  }, []);

  // Track cursor position changes
  const handleSelectionChange = useCallback(() => {
    if (!isFocused || readOnly || !onCursorChange) return;

    const selection = window.getSelection();
    if (!selection || !localRef.current) return;

    if (selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);

    // Only update if selection is within our container
    if (!localRef.current.contains(range.startContainer)) return;

    const position = getCurrentCursorPosition();
    const isCollapsed = range.collapsed;

    if (isCollapsed) {
      onCursorChange(position, position, position, false);
    } else {
      // Calculate selection end
      const walker = document.createTreeWalker(
        localRef.current,
        NodeFilter.SHOW_TEXT,
        null,
      );

      let charCount = 0;
      let node: Text | null = null;
      let selectionEnd = position;

      while ((node = walker.nextNode() as Text)) {
        if (node === range.endContainer) {
          selectionEnd = charCount + range.endOffset;
          break;
        }
        charCount += node.textContent?.length || 0;
      }

      onCursorChange(position, position, selectionEnd, false);
    }
  }, [isFocused, readOnly, onCursorChange, getCurrentCursorPosition]);

  // Set up selection change listener
  useEffect(() => {
    document.addEventListener("selectionchange", handleSelectionChange);
    return () =>
      document.removeEventListener("selectionchange", handleSelectionChange);
  }, [handleSelectionChange]);

  useEffect(() => {
    // Sync the local ref with the parent ref
    if (localRef.current) {
      (
        slideContentRef as React.MutableRefObject<HTMLDivElement | null>
      ).current = localRef.current;
    }
  }, [slideContentRef]);

  // Set initial content on mount
  useEffect(() => {
    if (localRef.current) {
      localRef.current.innerHTML = content;
      lastLocalContentRef.current = content;
    }
  }, []); // Only run on mount

  // Sync external changes ONLY when not focused (no cursor in the editor)
  // This completely prevents cursor jumping issues
  useEffect(() => {
    if (localRef.current) {
      // For read-only viewers, always sync
      if (readOnly) {
        if (content !== localRef.current.innerHTML) {
          localRef.current.innerHTML = content;
          lastLocalContentRef.current = content;
        }
      }
      // For editors, only sync when NOT focused (clicked outside the slide)
      else if (!isFocused) {
        const currentHTML = localRef.current.innerHTML;
        // Only update if this is an external change (different from our last known content)
        if (
          content !== currentHTML &&
          content !== lastLocalContentRef.current
        ) {
          localRef.current.innerHTML = content;
          lastLocalContentRef.current = content;
        }
      }
    }
  }, [content, readOnly, isFocused]);

  const handleInput = () => {
    // Track our local content
    if (localRef.current) {
      lastLocalContentRef.current = localRef.current.innerHTML;
    }

    // Notify typing state
    if (onCursorChange) {
      const position = getCurrentCursorPosition();
      onCursorChange(position, position, position, true);
    }

    // Debounce the sync to parent to avoid too many updates
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }

    debounceTimeoutRef.current = setTimeout(() => {
      onContentChange();
      // Reset typing state after delay
      if (onCursorChange) {
        const position = getCurrentCursorPosition();
        onCursorChange(position, position, position, false);
      }
    }, 300); // Wait 300ms after typing stops
  };

  return (
    <div className="relative w-full h-full">
      {/* Remote Cursor Labels */}
      {slideCursors.map((cursor) => {
        const pos = cursorPositions[cursor.oderId];
        if (!pos) return null;

        return (
          <div
            key={cursor.oderId}
            className="absolute z-50 pointer-events-none transition-all duration-100"
            style={{
              top: `${pos.top}px`,
              left: `${pos.left}px`,
            }}
          >
            {/* Cursor line */}
            <div
              className="w-0.5 h-5 animate-pulse"
              style={{ backgroundColor: cursor.userColor }}
            />
            {/* Username label */}
            <div
              className="absolute -top-5 left-0 px-1.5 py-0.5 rounded text-[10px] font-medium text-white whitespace-nowrap shadow-md"
              style={{ backgroundColor: cursor.userColor }}
            >
              {cursor.userName}
              {cursor.isTyping && (
                <span className="ml-1 inline-flex gap-0.5">
                  <span
                    className="w-1 h-1 bg-white rounded-full animate-bounce"
                    style={{ animationDelay: "0ms" }}
                  />
                  <span
                    className="w-1 h-1 bg-white rounded-full animate-bounce"
                    style={{ animationDelay: "100ms" }}
                  />
                  <span
                    className="w-1 h-1 bg-white rounded-full animate-bounce"
                    style={{ animationDelay: "200ms" }}
                  />
                </span>
              )}
            </div>
          </div>
        );
      })}

      {/* Main content */}
      <div
        ref={localRef}
        className={cn(
          "w-full h-full overflow-auto p-4",
          readOnly ? "cursor-default" : "cursor-text",
        )}
        contentEditable={!readOnly}
        suppressContentEditableWarning
        onInput={handleInput}
        onFocus={() => setIsFocused(true)}
        onBlur={() => {
          // On blur, clear debounce and sync immediately
          if (debounceTimeoutRef.current) {
            clearTimeout(debounceTimeoutRef.current);
          }
          if (localRef.current) {
            lastLocalContentRef.current = localRef.current.innerHTML;
          }
          onContentChange();
          setIsFocused(false);

          // Clear cursor on blur
          if (onCursorChange) {
            onCursorChange(0, 0, 0, false);
          }
        }}
        style={{
          outline: "none",
          position: "relative",
          fontSize: "14px",
          minHeight: "100%",
        }}
      />
    </div>
  );
}

interface PPTEditorProps {
  slides: Slide[];
  fileName: string;
  onSave: (slides: Slide[]) => void;
  onClose: () => void;
  readOnly?: boolean;
  onRequestAccess?: () => void;
  onContentChange?: (slides: Slide[]) => void;
  lastEditedBy?: string;
  lastEditedAt?: number;
  currentUserId?: string;
  // Sync props
  syncedSlideIndex?: number;
  onSlideChange?: (slideIndex: number) => void;
  // Cursor sync props
  onCursorChange?: (
    position: number,
    selectionStart?: number,
    selectionEnd?: number,
    isTyping?: boolean,
    slideIndex?: number,
  ) => void;
  remoteCursors?: RemoteCursor[];
}

export function PPTEditor({
  slides: initialSlides,
  fileName,
  onSave,
  onClose,
  readOnly = false,
  onRequestAccess,
  onContentChange,
  lastEditedBy,
  lastEditedAt,
  currentUserId,
  syncedSlideIndex,
  onSlideChange,
  onCursorChange,
  remoteCursors = [],
}: PPTEditorProps) {
  // Ensure initialSlides is always a valid array
  const safeInitialSlides =
    Array.isArray(initialSlides) && initialSlides.length > 0
      ? initialSlides
      : [
          {
            id: "slide-1",
            content:
              '<div style="text-align: center; padding: 40px;"><h1>Loading...</h1></div>',
            notes: "",
            backgroundColor: "#ffffff",
          },
        ];

  const [slides, setSlides] = useState<Slide[]>(safeInitialSlides);
  const [isLoading, setIsLoading] = useState(
    !Array.isArray(initialSlides) || initialSlides.length === 0,
  );
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [selectedTool, setSelectedTool] = useState<string>("cursor");
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [currentFont, setCurrentFont] = useState("Calibri");
  const [currentFontSize, setCurrentFontSize] = useState("18");
  const [textColor, setTextColor] = useState("#000000");
  const [highlightColor, setHighlightColor] = useState("#FFFF00");
  const [isEditing, setIsEditing] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const slideContentRef = useRef<HTMLDivElement>(null);

  const currentSlide = slides[currentSlideIndex];

  // Track if we're locally editing to prevent sync conflicts
  const isLocallyEditingRef = useRef(false);

  // Sync with external changes (from other users)
  useEffect(() => {
    if (Array.isArray(initialSlides) && initialSlides.length > 0) {
      // Only sync if not currently editing locally
      if (!isLocallyEditingRef.current) {
        const initialStr = JSON.stringify(initialSlides);
        const currentStr = JSON.stringify(slides);
        if (initialStr !== currentStr) {
          console.log("Syncing slides from external source");
          setSlides(initialSlides);
        }
      }
      setIsLoading(false);
    }
  }, [initialSlides]);

  // Sync slide index from other users (always sync for viewers, editors after a delay)
  useEffect(() => {
    if (
      syncedSlideIndex !== undefined &&
      syncedSlideIndex !== currentSlideIndex
    ) {
      // Viewers always follow the synced slide
      if (readOnly) {
        setCurrentSlideIndex(syncedSlideIndex);
      } else if (!isLocallyEditingRef.current) {
        // Editors sync only when not actively editing
        setCurrentSlideIndex(syncedSlideIndex);
      }
    }
  }, [syncedSlideIndex, readOnly]);

  // Helper to change slide with sync notification
  const changeSlide = (newIndex: number) => {
    if (newIndex >= 0 && newIndex < slides.length) {
      setCurrentSlideIndex(newIndex);
      // Notify parent for sync if user has edit access
      if (!readOnly && onSlideChange) {
        isLocallyEditingRef.current = true;
        onSlideChange(newIndex);
        // Reset after a delay to allow receiving syncs again
        setTimeout(() => {
          isLocallyEditingRef.current = false;
        }, 500);
      }
    }
  };

  const updateSlide = (updates: Partial<Slide>) => {
    if (readOnly) return;

    isLocallyEditingRef.current = true;

    const newSlides = slides.map((slide, index) =>
      index === currentSlideIndex ? { ...slide, ...updates } : slide,
    );
    setSlides(newSlides);
    setHasUnsavedChanges(true);

    // Notify parent of content change for real-time sync
    if (onContentChange) {
      onContentChange(newSlides);
    }

    // Reset after a delay to allow receiving syncs again
    setTimeout(() => {
      isLocallyEditingRef.current = false;
    }, 2000);
  };

  const handleContentChange = () => {
    if (readOnly || !slideContentRef.current) return;

    const content = slideContentRef.current.innerHTML;
    // Only update if content actually changed
    if (content !== currentSlide?.content) {
      updateSlide({ content });
    }
  };

  // Focus the slide content for editing
  const focusSlideContent = () => {
    if (slideContentRef.current && !readOnly) {
      slideContentRef.current.focus();
      setIsEditing(true);
    }
  };

  // Save selection before applying formatting
  const saveSelection = () => {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      return selection.getRangeAt(0);
    }
    return null;
  };

  // Restore selection
  const restoreSelection = (range: Range | null) => {
    if (range) {
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  };

  const addSlide = () => {
    if (readOnly) return;

    const newSlide: Slide = {
      id: `slide-${Date.now()}`,
      content:
        '<div style="text-align: center; padding: 40px;"><h1 style="font-size: 32px; margin-bottom: 20px;">New Slide</h1><p style="font-size: 18px;">Click to add content</p></div>',
      notes: "",
      backgroundColor: "#ffffff",
    };

    const newSlides = [...slides, newSlide];
    setSlides(newSlides);
    const newIndex = newSlides.length - 1;
    setCurrentSlideIndex(newIndex);
    setHasUnsavedChanges(true);

    if (onContentChange) {
      onContentChange(newSlides);
    }
    if (!readOnly && onSlideChange) {
      onSlideChange(newIndex);
    }
  };

  const deleteSlide = () => {
    if (readOnly || slides.length <= 1) return;

    const newSlides = slides.filter((_, index) => index !== currentSlideIndex);
    setSlides(newSlides);
    const newIndex = Math.min(currentSlideIndex, newSlides.length - 1);
    setCurrentSlideIndex(newIndex);
    setHasUnsavedChanges(true);

    if (onContentChange) {
      onContentChange(newSlides);
    }
    if (!readOnly && onSlideChange) {
      onSlideChange(newIndex);
    }
  };

  const goToPreviousSlide = () => {
    if (currentSlideIndex > 0) {
      changeSlide(currentSlideIndex - 1);
    }
  };

  const goToNextSlide = () => {
    if (currentSlideIndex < slides.length - 1) {
      changeSlide(currentSlideIndex + 1);
    }
  };

  const handleSave = () => {
    onSave(slides);
    setHasUnsavedChanges(false);
  };

  const applyFormatting = (command: string, value?: string) => {
    if (readOnly || !slideContentRef.current) return;

    // Ensure focus is on the slide content
    slideContentRef.current.focus();

    // Execute the command
    document.execCommand(command, false, value);

    // Trigger content change
    setTimeout(() => handleContentChange(), 0);
  };

  // Font family change
  const applyFontFamily = (font: string) => {
    if (readOnly || !slideContentRef.current) return;
    setCurrentFont(font);
    slideContentRef.current.focus();
    document.execCommand("fontName", false, font);
    setTimeout(() => handleContentChange(), 0);
  };

  // Font size change (in px)
  const applyFontSize = (size: string) => {
    if (readOnly || !slideContentRef.current) return;
    setCurrentFontSize(size);
    slideContentRef.current.focus();

    // execCommand fontSize uses 1-7, so we use a span instead
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      if (!range.collapsed) {
        const span = document.createElement("span");
        span.style.fontSize = `${size}px`;
        try {
          range.surroundContents(span);
        } catch {
          // If selection spans multiple elements, use execCommand fallback
          document.execCommand("fontSize", false, "7");
          // Then modify the font element to use our size
          const fontElements =
            slideContentRef.current.querySelectorAll('font[size="7"]');
          fontElements.forEach((el) => {
            (el as HTMLElement).removeAttribute("size");
            (el as HTMLElement).style.fontSize = `${size}px`;
          });
        }
        setTimeout(() => handleContentChange(), 0);
      }
    }
  };

  // Text color change
  const applyTextColor = (color: string) => {
    if (readOnly || !slideContentRef.current) return;
    setTextColor(color);
    slideContentRef.current.focus();
    document.execCommand("foreColor", false, color);
    setTimeout(() => handleContentChange(), 0);
  };

  // Highlight/background color change
  const applyHighlightColor = (color: string) => {
    if (readOnly || !slideContentRef.current) return;
    setHighlightColor(color);
    slideContentRef.current.focus();
    document.execCommand("hiliteColor", false, color);
    setTimeout(() => handleContentChange(), 0);
  };

  // Insert bullet list
  const insertBulletList = () => {
    if (readOnly || !slideContentRef.current) return;
    slideContentRef.current.focus();
    document.execCommand("insertUnorderedList", false);
    setTimeout(() => handleContentChange(), 0);
  };

  // Insert numbered list
  const insertNumberedList = () => {
    if (readOnly || !slideContentRef.current) return;
    slideContentRef.current.focus();
    document.execCommand("insertOrderedList", false);
    setTimeout(() => handleContentChange(), 0);
  };

  // Increase/decrease indent
  const changeIndent = (increase: boolean) => {
    if (readOnly || !slideContentRef.current) return;
    slideContentRef.current.focus();
    document.execCommand(increase ? "indent" : "outdent", false);
    setTimeout(() => handleContentChange(), 0);
  };

  // Insert image
  const insertImage = () => {
    if (readOnly || !slideContentRef.current) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
          if (slideContentRef.current) {
            slideContentRef.current.focus();
            const img = `<img src="${event.target?.result}" style="max-width: 100%; max-height: 300px; margin: 10px;" />`;
            document.execCommand("insertHTML", false, img);
            setTimeout(() => handleContentChange(), 0);
          }
        };
        reader.readAsDataURL(file);
      }
    };
    input.click();
  };

  // Clear formatting
  const clearFormatting = () => {
    if (readOnly || !slideContentRef.current) return;
    slideContentRef.current.focus();
    document.execCommand("removeFormat", false);
    setTimeout(() => handleContentChange(), 0);
  };

  const handleDownload = () => {
    // Create a high-quality HTML document that looks like PowerPoint slides
    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${fileName}</title>
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body { 
      font-family: 'Calibri', 'Segoe UI', Arial, sans-serif; 
      background: #525659;
      padding: 20px;
    }
    .presentation-container {
      max-width: 1200px;
      margin: 0 auto;
    }
    .slide { 
      width: 100%; 
      aspect-ratio: 16/9;
      margin-bottom: 30px;
      box-shadow: 0 8px 32px rgba(0,0,0,0.3);
      display: flex; 
      align-items: stretch; 
      justify-content: stretch;
      position: relative;
      overflow: hidden;
    }
    .slide-content { 
      width: 100%; 
      height: 100%;
      padding: 40px;
      display: flex;
      flex-direction: column;
    }
    .slide-number {
      position: absolute;
      bottom: 10px;
      right: 15px;
      font-size: 12px;
      color: #666;
      background: rgba(255,255,255,0.8);
      padding: 2px 8px;
      border-radius: 3px;
    }
    .slide-content h1, .slide-content h2, .slide-content h3 {
      margin-bottom: 15px;
    }
    .slide-content p {
      margin-bottom: 10px;
      line-height: 1.5;
    }
    .slide-content img {
      max-width: 100%;
      height: auto;
      object-fit: contain;
    }
    .slide-content ul, .slide-content ol {
      margin-left: 25px;
      margin-bottom: 10px;
    }
    .slide-content li {
      margin-bottom: 5px;
      line-height: 1.4;
    }
    @media print {
      body {
        background: white;
        padding: 0;
      }
      .slide { 
        page-break-after: always; 
        box-shadow: none;
        border: 1px solid #ccc;
        margin-bottom: 0;
        height: 100vh;
        aspect-ratio: auto;
      }
      .slide:last-child {
        page-break-after: avoid;
      }
      .slide-number {
        color: #333;
        background: #f0f0f0;
      }
    }
    @page {
      size: landscape;
      margin: 0.5cm;
    }
  </style>
</head>
<body>
  <div class="presentation-container">
  ${slides
    .map(
      (slide, index) => `
    <div class="slide" style="background-color: ${slide.backgroundColor || "#ffffff"};">
      <div class="slide-content">
        ${slide.content}
      </div>
      <div class="slide-number">Slide ${index + 1} of ${slides.length}</div>
    </div>
  `,
    )
    .join("")}
  </div>
  <script>
    // Auto-print when opened (optional, can be controlled with Ctrl+P)
    // window.print();
  </script>
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName.replace(/\.(ppt|pptx)$/i, ".html");
    a.click();
    URL.revokeObjectURL(url);
    toast.success(
      "Presentation downloaded! Open in browser and print to PDF for best quality.",
    );
  };

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  return (
    <div className="w-full h-full flex flex-col bg-[#f3f3f3]">
      {/* PowerPoint-style Title Bar */}
      <div className="h-9 bg-[#D24726] flex items-center px-3 justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-5 h-5 bg-white/20 rounded-sm flex items-center justify-center">
            <span className="text-white text-xs font-bold">P</span>
          </div>
          <span className="text-white text-sm font-medium truncate max-w-[200px]">
            {fileName}
          </span>
          {hasUnsavedChanges && (
            <span className="text-white/70 text-xs">• Unsaved</span>
          )}
        </div>

        {/* Slide navigation in title bar */}
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-white hover:bg-white/20"
            onClick={goToPreviousSlide}
            disabled={currentSlideIndex === 0}
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <span className="text-white text-xs min-w-[70px] text-center">
            {currentSlideIndex + 1} / {slides.length}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-white hover:bg-white/20"
            onClick={goToNextSlide}
            disabled={currentSlideIndex === slides.length - 1}
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>

        <div className="flex items-center gap-2">
          {lastEditedBy && (
            <div className="text-white/90 text-xs flex items-center gap-1 hidden md:flex">
              Last edited by <span className="font-medium">{lastEditedBy}</span>
            </div>
          )}

          {readOnly ? (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 text-white/90 text-xs">
                <LockIcon className="size-3" />
                <span>View Only</span>
              </div>
              {onRequestAccess && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-white hover:bg-white/20"
                  onClick={onRequestAccess}
                >
                  <UnlockIcon className="size-3 mr-1" />
                  Request Access
                </Button>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-white hover:bg-white/20"
                onClick={handleSave}
              >
                <SaveIcon className="size-3 mr-1" />
                Save
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-white hover:bg-white/20"
                onClick={handleDownload}
              >
                <DownloadIcon className="size-3 mr-1" />
                Download
              </Button>
            </div>
          )}

          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-white hover:bg-white/20"
            onClick={onClose}
          >
            <XIcon className="size-4" />
          </Button>
        </div>
      </div>

      {/* Formatting Toolbar - PowerPoint style */}
      {!readOnly && (
        <div className="bg-[#f3f3f3] border-b border-gray-300 px-4 py-1.5 flex items-center gap-1 flex-wrap">
          {/* Font Family Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-32 justify-between text-xs font-normal"
              >
                {currentFont}
                <ChevronDownIcon className="size-3 ml-1" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="max-h-64 overflow-y-auto">
              {[
                "Arial",
                "Calibri",
                "Calibri Light",
                "Cambria",
                "Comic Sans MS",
                "Courier New",
                "Georgia",
                "Impact",
                "Segoe UI",
                "Tahoma",
                "Times New Roman",
                "Trebuchet MS",
                "Verdana",
              ].map((font) => (
                <DropdownMenuItem
                  key={font}
                  onClick={() => applyFontFamily(font)}
                  style={{ fontFamily: font }}
                >
                  {font}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Font Size Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-16 justify-between text-xs font-normal"
              >
                {currentFontSize}
                <ChevronDownIcon className="size-3 ml-1" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {[
                "8",
                "9",
                "10",
                "11",
                "12",
                "14",
                "16",
                "18",
                "20",
                "22",
                "24",
                "26",
                "28",
                "32",
                "36",
                "40",
                "44",
                "48",
                "54",
                "60",
                "66",
                "72",
                "80",
                "88",
                "96",
              ].map((size) => (
                <DropdownMenuItem
                  key={size}
                  onClick={() => applyFontSize(size)}
                >
                  {size}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Increase/Decrease font size */}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => applyFontSize(String(parseInt(currentFontSize) + 2))}
            title="Increase Font Size"
          >
            <span className="text-sm font-bold">A</span>
            <span className="text-xs">▲</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() =>
              applyFontSize(String(Math.max(8, parseInt(currentFontSize) - 2)))
            }
            title="Decrease Font Size"
          >
            <span className="text-xs font-bold">A</span>
            <span className="text-xs">▼</span>
          </Button>

          <div className="w-px h-6 bg-gray-300 mx-1" />

          {/* Bold, Italic, Underline, Strikethrough */}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => applyFormatting("bold")}
            title="Bold (Ctrl+B)"
          >
            <BoldIcon className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => applyFormatting("italic")}
            title="Italic (Ctrl+I)"
          >
            <ItalicIcon className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => applyFormatting("underline")}
            title="Underline (Ctrl+U)"
          >
            <UnderlineIcon className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => applyFormatting("strikeThrough")}
            title="Strikethrough"
          >
            <StrikethroughIcon className="size-4" />
          </Button>

          <div className="w-px h-6 bg-gray-300 mx-1" />

          {/* Text Color */}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 flex flex-col items-center"
                title="Font Color"
              >
                <span className="text-sm font-bold">A</span>
                <div
                  className="w-4 h-1 -mt-0.5"
                  style={{ backgroundColor: textColor }}
                />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-48 p-2">
              <div className="grid grid-cols-8 gap-1">
                {[
                  "#000000",
                  "#FF0000",
                  "#FF6600",
                  "#FFFF00",
                  "#00FF00",
                  "#00FFFF",
                  "#0000FF",
                  "#9900FF",
                  "#333333",
                  "#CC0000",
                  "#CC6600",
                  "#CCCC00",
                  "#00CC00",
                  "#00CCCC",
                  "#0000CC",
                  "#6600CC",
                  "#666666",
                  "#990000",
                  "#996600",
                  "#999900",
                  "#009900",
                  "#009999",
                  "#000099",
                  "#660099",
                  "#999999",
                  "#660000",
                  "#663300",
                  "#666600",
                  "#006600",
                  "#006666",
                  "#000066",
                  "#330066",
                  "#CCCCCC",
                  "#330000",
                  "#331900",
                  "#333300",
                  "#003300",
                  "#003333",
                  "#000033",
                  "#190033",
                  "#FFFFFF",
                  "#FFCCCC",
                  "#FFE6CC",
                  "#FFFFCC",
                  "#CCFFCC",
                  "#CCFFFF",
                  "#CCCCFF",
                  "#FFCCFF",
                ].map((color) => (
                  <button
                    key={color}
                    className="w-5 h-5 rounded border border-gray-300 hover:scale-110 transition-transform"
                    style={{ backgroundColor: color }}
                    onClick={() => applyTextColor(color)}
                  />
                ))}
              </div>
              <Input
                type="color"
                value={textColor}
                onChange={(e) => applyTextColor(e.target.value)}
                className="w-full h-8 mt-2 cursor-pointer"
              />
            </PopoverContent>
          </Popover>

          {/* Highlight Color */}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 flex flex-col items-center"
                title="Text Highlight Color"
              >
                <HighlighterIcon className="size-4" />
                <div
                  className="w-4 h-1 -mt-0.5"
                  style={{ backgroundColor: highlightColor }}
                />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-48 p-2">
              <div className="grid grid-cols-5 gap-1">
                {[
                  "#FFFF00",
                  "#00FF00",
                  "#00FFFF",
                  "#FF00FF",
                  "#FF0000",
                  "#FFFF99",
                  "#99FF99",
                  "#99FFFF",
                  "#FF99FF",
                  "#FF9999",
                  "#FFCC00",
                  "#00CC00",
                  "#00CCCC",
                  "#CC00CC",
                  "#CC0000",
                  "transparent",
                ].map((color) => (
                  <button
                    key={color}
                    className={cn(
                      "w-6 h-6 rounded border border-gray-300 hover:scale-110 transition-transform",
                      color === "transparent" &&
                        "bg-white relative overflow-hidden",
                    )}
                    style={{
                      backgroundColor:
                        color === "transparent" ? undefined : color,
                    }}
                    onClick={() =>
                      applyHighlightColor(
                        color === "transparent" ? "transparent" : color,
                      )
                    }
                  >
                    {color === "transparent" && (
                      <span className="text-xs text-red-500">✕</span>
                    )}
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>

          <div className="w-px h-6 bg-gray-300 mx-1" />

          {/* Bullet & Numbered List */}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={insertBulletList}
            title="Bullet List"
          >
            <ListIcon className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={insertNumberedList}
            title="Numbered List"
          >
            <ListOrderedIcon className="size-4" />
          </Button>

          <div className="w-px h-6 bg-gray-300 mx-1" />

          {/* Decrease/Increase Indent */}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => changeIndent(false)}
            title="Decrease Indent"
          >
            <OutdentIcon className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => changeIndent(true)}
            title="Increase Indent"
          >
            <IndentIcon className="size-4" />
          </Button>

          <div className="w-px h-6 bg-gray-300 mx-1" />

          {/* Alignment */}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => applyFormatting("justifyLeft")}
            title="Align Left"
          >
            <AlignLeftIcon className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => applyFormatting("justifyCenter")}
            title="Center"
          >
            <AlignCenterIcon className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => applyFormatting("justifyRight")}
            title="Align Right"
          >
            <AlignRightIcon className="size-4" />
          </Button>

          <div className="w-px h-6 bg-gray-300 mx-1" />

          {/* Insert Image */}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2"
            onClick={insertImage}
            title="Insert Picture"
          >
            <ImageIcon className="size-4 mr-1" />
            <span className="text-xs">Picture</span>
          </Button>

          {/* Clear Formatting */}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2"
            onClick={clearFormatting}
            title="Clear All Formatting"
          >
            <XIcon className="size-4 mr-1" />
            <span className="text-xs">Clear</span>
          </Button>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Loading state */}
        {isLoading ? (
          <div className="w-full h-full flex items-center justify-center bg-gray-100">
            <div className="flex flex-col items-center gap-4">
              <div className="w-8 h-8 border-4 border-orange-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-gray-500">Loading presentation...</p>
            </div>
          </div>
        ) : !Array.isArray(slides) || slides.length === 0 ? (
          <div className="w-full h-full flex items-center justify-center bg-gray-100">
            <div className="flex flex-col items-center gap-4">
              <p className="text-gray-500">No slides available</p>
            </div>
          </div>
        ) : (
          <>
            {/* Slide thumbnails sidebar */}
            <div className="w-40 bg-gray-200 border-r border-gray-300 overflow-y-auto p-1.5 shrink-0">
              <div className="flex flex-col gap-2">
                {slides.map((slide, index) => (
                  <div
                    key={slide.id}
                    onClick={() => changeSlide(index)}
                    className={cn(
                      "aspect-[16/9] bg-white rounded border-2 cursor-pointer overflow-hidden relative group",
                      index === currentSlideIndex
                        ? "border-blue-500"
                        : "border-transparent hover:border-gray-400",
                    )}
                    style={{ backgroundColor: slide.backgroundColor }}
                  >
                    <div
                      className="w-full h-full p-1 overflow-hidden text-[6px]"
                      dangerouslySetInnerHTML={{ __html: slide.content }}
                      style={{
                        transform: "scale(0.2)",
                        transformOrigin: "top left",
                        width: "500%",
                        height: "500%",
                      }}
                    />
                    <div className="absolute bottom-0 left-0 right-0 bg-black/50 text-white text-xs px-2 py-0.5 text-center">
                      {index + 1}
                    </div>
                  </div>
                ))}

                {!readOnly && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={addSlide}
                    className="w-full mt-2"
                  >
                    <PlusIcon className="size-4 mr-1" />
                    Add Slide
                  </Button>
                )}
              </div>
            </div>

            {/* Slide editor */}
            <div className="flex-1 flex flex-col overflow-hidden p-2">
              <div className="flex-1 flex items-center justify-center min-h-0">
                <div
                  className="bg-white shadow-xl overflow-hidden relative"
                  style={{
                    width: "100%",
                    maxWidth: "calc(100% - 16px)",
                    aspectRatio: "16/9",
                    maxHeight: "calc(100% - 8px)",
                    backgroundColor: currentSlide?.backgroundColor || "#ffffff",
                  }}
                >
                  {currentSlide && (
                    <SlideContent
                      key={currentSlide.id}
                      slideContentRef={slideContentRef}
                      content={currentSlide.content}
                      readOnly={readOnly}
                      onContentChange={handleContentChange}
                      onCursorChange={(
                        position,
                        selectionStart,
                        selectionEnd,
                        isTyping,
                      ) => {
                        if (onCursorChange) {
                          onCursorChange(
                            position,
                            selectionStart,
                            selectionEnd,
                            isTyping,
                            currentSlideIndex,
                          );
                        }
                      }}
                      remoteCursors={remoteCursors}
                      currentSlideIndex={currentSlideIndex}
                      currentUserId={currentUserId}
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Active Users Legend */}
            {remoteCursors.length > 0 && (
              <div className="fixed bottom-20 left-4 z-50 bg-gray-900/80 text-white text-xs px-3 py-2 rounded-lg shadow-lg">
                <div className="font-semibold mb-1">Active Users:</div>
                {remoteCursors
                  .filter((cursor) => cursor.oderId !== currentUserId)
                  .map((cursor) => (
                    <div
                      key={cursor.oderId}
                      className="flex items-center gap-2 py-0.5"
                    >
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: cursor.userColor }}
                      />
                      <span>{cursor.userName}</span>
                      {cursor.isTyping && (
                        <span className="text-green-400">●</span>
                      )}
                      {cursor.slideIndex !== undefined &&
                        cursor.slideIndex !== currentSlideIndex && (
                          <span className="text-gray-400 text-[10px]">
                            (Slide {cursor.slideIndex + 1})
                          </span>
                        )}
                    </div>
                  ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// Helper function to compress image using canvas
async function compressImage(
  base64Data: string,
  mimeType: string,
  maxWidth: number = 400,
  quality: number = 0.6,
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      let width = img.width;
      let height = img.height;

      // Scale down if too large
      if (width > maxWidth) {
        height = (height * maxWidth) / width;
        width = maxWidth;
      }

      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        // Convert to JPEG for better compression
        const compressed = canvas.toDataURL("image/jpeg", quality);
        resolve(compressed);
      } else {
        resolve(base64Data); // Fallback to original
      }
    };
    img.onerror = () => {
      resolve(base64Data); // Fallback to original on error
    };
    img.src = base64Data;
  });
}

// Helper function to parse PPTX and extract slides with images and formatting
export async function parsePPTX(file: File): Promise<Slide[]> {
  try {
    const JSZip = (await import("jszip")).default;
    const arrayBuffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);

    const slides: Slide[] = [];

    // Extract all images from ppt/media/ and convert to base64 (compressed)
    const mediaFiles: Record<string, string> = {};
    const mediaEntries = Object.keys(zip.files).filter((name) =>
      name.startsWith("ppt/media/"),
    );

    console.log("Found media files:", mediaEntries);

    // Filter out unsupported formats and limit images
    const maxImages = 10;
    const supportedEntries = mediaEntries
      .filter((path) => {
        const ext = path.split(".").pop()?.toLowerCase() || "png";
        return ext !== "emf" && ext !== "wmf";
      })
      .slice(0, maxImages);

    // Process images in parallel for faster loading
    const imagePromises = supportedEntries.map(async (mediaPath) => {
      try {
        const ext = mediaPath.split(".").pop()?.toLowerCase() || "png";
        const mediaData = await zip.files[mediaPath].async("base64");
        const mimeType =
          ext === "jpg" || ext === "jpeg"
            ? "image/jpeg"
            : ext === "png"
              ? "image/png"
              : ext === "gif"
                ? "image/gif"
                : ext === "svg"
                  ? "image/svg+xml"
                  : "image/png";

        const fileName = mediaPath.split("/").pop() || "";
        let imageDataUrl = `data:${mimeType};base64,${mediaData}`;

        // Compress large images (> 50KB base64) for faster processing
        if (mediaData.length > 50000 && mimeType !== "image/svg+xml") {
          imageDataUrl = await compressImage(imageDataUrl, mimeType, 400, 0.5);
        }

        return { fileName, imageDataUrl };
      } catch (e) {
        console.warn("Could not load media:", mediaPath, e);
        return null;
      }
    });

    // Wait for all images to process in parallel
    const imageResults = await Promise.all(imagePromises);
    imageResults.forEach((result) => {
      if (result) {
        mediaFiles[result.fileName] = result.imageDataUrl;
      }
    });

    console.log("Loaded", Object.keys(mediaFiles).length, "images");

    // Find all slide XML files
    const slideFiles = Object.keys(zip.files)
      .filter((name) => name.match(/ppt\/slides\/slide\d+\.xml$/))
      .sort((a, b) => {
        const numA = parseInt(a.match(/slide(\d+)/)?.[1] || "0");
        const numB = parseInt(b.match(/slide(\d+)/)?.[1] || "0");
        return numA - numB;
      });

    // Limit to 10 slides to prevent oversized data (images take space)
    const maxSlides = Math.min(slideFiles.length, 10);
    let totalSize = 0;
    const maxTotalSize = 800000; // 800KB total limit to stay under 1MB

    for (let i = 0; i < maxSlides; i++) {
      // Check if we're approaching size limit
      if (totalSize > maxTotalSize) {
        console.log("Total size limit reached, stopping at slide", i);
        break;
      }

      const slideFile = slideFiles[i];
      const slideNum = i + 1;

      // Get slide XML
      const xmlContent = await zip.files[slideFile].async("text");

      // Get slide relationships (for images)
      const relsPath = `ppt/slides/_rels/slide${slideNum}.xml.rels`;
      let relationships: Record<string, string> = {};
      if (zip.files[relsPath]) {
        const relsXml = await zip.files[relsPath].async("text");
        console.log("Parsing relationships for slide", slideNum);
        relationships = parseRelationships(relsXml, mediaFiles);
        console.log("Relationships found:", Object.keys(relationships));
      } else {
        console.log("No rels file found at:", relsPath);
      }

      // Convert slide to HTML with images
      let slideHtml = convertSlideXmlToHtmlAdvanced(xmlContent, relationships);

      // Limit content size per slide (max 70KB to fit more slides)
      if (slideHtml.length > 70000) {
        // Remove images if slide is too large
        slideHtml = slideHtml.replace(
          /<img[^>]*>/g,
          '<div style="background:#eee;padding:20px;text-align:center;">[Image removed - file too large]</div>',
        );
        if (slideHtml.length > 70000) {
          slideHtml = slideHtml.substring(0, 70000) + "...</div>";
        }
      }

      totalSize += slideHtml.length;

      slides.push({
        id: `slide-${slides.length + 1}`,
        content: slideHtml,
        notes: "",
        backgroundColor: "#ffffff",
      });
    }

    if (slides.length === 0) {
      slides.push({
        id: "slide-1",
        content:
          '<div style="text-align: center; padding: 40px;"><h1 style="font-size: 32px;">Presentation</h1><p style="font-size: 18px;">Content could not be fully extracted. You can edit this slide.</p></div>',
        notes: "",
        backgroundColor: "#ffffff",
      });
    }

    return slides;
  } catch (error) {
    console.error("Error parsing PPTX:", error);
    return [
      {
        id: "slide-1",
        content:
          '<div style="text-align: center; padding: 40px;"><h1 style="font-size: 32px;">Presentation</h1><p style="font-size: 18px;">Click to edit this slide</p></div>',
        notes: "",
        backgroundColor: "#ffffff",
      },
    ];
  }
}

// Parse relationships XML to map rId to image data URLs
function parseRelationships(
  relsXml: string,
  mediaFiles: Record<string, string>,
): Record<string, string> {
  const relationships: Record<string, string> = {};
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(relsXml, "text/xml");
    const rels = doc.getElementsByTagName("Relationship");

    console.log("Total relationships in file:", rels.length);
    console.log("Available media files:", Object.keys(mediaFiles));

    for (let i = 0; i < rels.length; i++) {
      const rel = rels[i];
      const id = rel.getAttribute("Id") || "";
      const target = rel.getAttribute("Target") || "";
      const type = rel.getAttribute("Type") || "";

      console.log("Relationship:", id, "target:", target, "type:", type);

      if (type.includes("image")) {
        // Handle both relative paths (../media/image1.png) and absolute paths
        let fileName = target.split("/").pop() || "";

        console.log("Looking for image:", fileName);

        // Try to find the image in mediaFiles
        if (mediaFiles[fileName]) {
          relationships[id] = mediaFiles[fileName];
          console.log("Found image for", id, ":", fileName);
        } else {
          // Try with different path variations
          const possibleNames = [
            fileName,
            fileName.toLowerCase(),
            target.replace("../media/", ""),
            target.replace(/^\.\.\/media\//, ""),
          ];

          for (const name of possibleNames) {
            if (mediaFiles[name]) {
              relationships[id] = mediaFiles[name];
              console.log("Found image with alternative name:", name);
              break;
            }
          }
        }
      }
    }
  } catch (e) {
    console.warn("Could not parse relationships:", e);
  }
  return relationships;
}

// Standard slide dimensions (in EMUs) - 9144000 x 6858000 (10" x 7.5" at 914400 EMU/inch)
const SLIDE_WIDTH_EMU = 9144000;
const SLIDE_HEIGHT_EMU = 6858000;

// Convert PPTX slide XML to HTML with absolute positioning like PowerPoint
function convertSlideXmlToHtmlAdvanced(
  xml: string,
  relationships: Record<string, string>,
): string {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, "text/xml");

    const elements: { html: string; zIndex: number }[] = [];

    // Process all shape elements (p:sp) for text with positioning
    const shapes = doc.getElementsByTagName("p:sp");
    for (let i = 0; i < shapes.length; i++) {
      const shape = shapes[i];
      const shapeHtml = processShapeWithPosition(shape, i);
      if (shapeHtml) {
        elements.push({ html: shapeHtml, zIndex: i });
      }
    }

    // Process all picture elements (p:pic) for images with positioning
    const pictures = doc.getElementsByTagName("p:pic");
    for (let i = 0; i < pictures.length; i++) {
      const pic = pictures[i];
      const picHtml = processPictureWithPosition(
        pic,
        relationships,
        shapes.length + i,
      );
      if (picHtml) {
        elements.push({ html: picHtml, zIndex: shapes.length + i });
      }
    }

    if (elements.length === 0) {
      return '<div style="text-align: center; padding: 40px; height: 100%; display: flex; align-items: center; justify-content: center;"><p style="font-size: 18px; color: #666;">Empty slide - click to add content</p></div>';
    }

    // Sort by zIndex and join
    elements.sort((a, b) => a.zIndex - b.zIndex);
    const content = elements.map((e) => e.html).join("");

    // Content wrapper for proper positioning
    return `<div style="width: 100%; height: 100%; position: relative; overflow: hidden;">${content}</div>`;
  } catch (error) {
    console.error("Error converting slide XML:", error);
    return '<div style="text-align: center; padding: 40px;"><p style="font-size: 18px;">Click to edit this slide</p></div>';
  }
}

// Get position and size from shape properties
function getPositionFromSpPr(
  spPr: Element | null,
): { left: string; top: string; width: string; height: string } | null {
  if (!spPr) return null;

  const xfrm = spPr.getElementsByTagName("a:xfrm")[0];
  if (!xfrm) return null;

  const off = xfrm.getElementsByTagName("a:off")[0];
  const ext = xfrm.getElementsByTagName("a:ext")[0];

  if (!off || !ext) return null;

  const x = parseInt(off.getAttribute("x") || "0");
  const y = parseInt(off.getAttribute("y") || "0");
  const cx = parseInt(ext.getAttribute("cx") || "0");
  const cy = parseInt(ext.getAttribute("cy") || "0");

  // Convert EMUs to percentages of slide dimensions
  const leftPct = (x / SLIDE_WIDTH_EMU) * 100;
  const topPct = (y / SLIDE_HEIGHT_EMU) * 100;
  const widthPct = (cx / SLIDE_WIDTH_EMU) * 100;
  const heightPct = (cy / SLIDE_HEIGHT_EMU) * 100;

  return {
    left: `${leftPct.toFixed(2)}%`,
    top: `${topPct.toFixed(2)}%`,
    width: `${widthPct.toFixed(2)}%`,
    height: `${heightPct.toFixed(2)}%`,
  };
}

// Process a shape element with absolute positioning
function processShapeWithPosition(shape: Element, zIndex: number): string {
  const paragraphs: string[] = [];

  // Get position
  const spPr = shape.getElementsByTagName("p:spPr")[0];
  const position = getPositionFromSpPr(spPr);

  // Check if it's a title
  let isTitle = false;
  let isSubtitle = false;
  let isBody = false;
  const nvSpPr = shape.getElementsByTagName("p:nvSpPr")[0];
  if (nvSpPr) {
    const nvPr = nvSpPr.getElementsByTagName("p:nvPr")[0];
    if (nvPr) {
      const ph = nvPr.getElementsByTagName("p:ph")[0];
      if (ph) {
        const phType = ph.getAttribute("type");
        isTitle = phType === "title" || phType === "ctrTitle";
        isSubtitle = phType === "subTitle";
        isBody = phType === "body";
      }
    }
  }

  // Get all paragraphs (a:p)
  const pElements = shape.getElementsByTagName("a:p");
  for (let i = 0; i < pElements.length; i++) {
    const p = pElements[i];
    const paragraphHtml = processParagraphAdvanced(p, isTitle, isSubtitle);
    if (paragraphHtml) {
      paragraphs.push(paragraphHtml);
    }
  }

  if (paragraphs.length === 0) return "";

  // Build position style
  let posStyle = "";
  if (position) {
    posStyle = `position: absolute; left: ${position.left}; top: ${position.top}; width: ${position.width}; z-index: ${zIndex};`;
  } else {
    posStyle = `position: relative; margin-bottom: 16px;`;
  }

  return `<div style="${posStyle} box-sizing: border-box; padding: 8px;">${paragraphs.join("")}</div>`;
}

// Process a paragraph element with better formatting
function processParagraphAdvanced(
  p: Element,
  isTitle: boolean,
  isSubtitle: boolean,
): string {
  const runs: string[] = [];

  // Get paragraph properties
  const pPr = p.getElementsByTagName("a:pPr")[0];
  let textAlign = "left";
  let bulletType = "";
  let marginLeft = 0;

  if (pPr) {
    const algn = pPr.getAttribute("algn");
    if (algn === "ctr") textAlign = "center";
    else if (algn === "r") textAlign = "right";
    else if (algn === "just") textAlign = "justify";

    // Indentation level
    const lvl = pPr.getAttribute("lvl");
    if (lvl) {
      marginLeft = parseInt(lvl) * 20;
    }

    // Check for bullets
    const buNone = pPr.getElementsByTagName("a:buNone")[0];
    if (!buNone) {
      const buChar = pPr.getElementsByTagName("a:buChar")[0];
      const buAutoNum = pPr.getElementsByTagName("a:buAutoNum")[0];
      if (buChar) bulletType = buChar.getAttribute("char") || "•";
      else if (buAutoNum) bulletType = "•";
    }
  }

  // Get all text runs (a:r)
  const rElements = p.getElementsByTagName("a:r");
  for (let i = 0; i < rElements.length; i++) {
    const r = rElements[i];
    const runHtml = processRunAdvanced(r, isTitle || isSubtitle);
    if (runHtml) {
      runs.push(runHtml);
    }
  }

  if (runs.length === 0) return "";

  const content =
    (bulletType
      ? `<span style="margin-right: 8px;">${bulletType}</span>`
      : "") + runs.join("");

  // Determine base styling - don't override font sizes, let the run styles handle it
  let style = `text-align: ${textAlign}; margin-bottom: 4px; margin-left: ${marginLeft}px; line-height: 1.2;`;
  let tag = "div";

  if (isTitle) {
    style += " font-weight: bold;";
  }

  return `<${tag} style="${style}">${content}</${tag}>`;
}

// Map theme font placeholders to actual fonts
function mapThemeFont(typeface: string, isTitle: boolean = false): string {
  // Theme font placeholders
  const themeFontMap: Record<string, string> = {
    "+mn-lt": "Calibri", // Minor Latin (body)
    "+mj-lt": "Calibri Light", // Major Latin (headings)
    "+mn-ea": "MS Gothic", // Minor East Asian
    "+mj-ea": "MS Gothic", // Major East Asian
    "+mn-cs": "Arial", // Minor Complex Script
    "+mj-cs": "Arial", // Major Complex Script
  };

  if (themeFontMap[typeface]) {
    return themeFontMap[typeface];
  }

  // Return default based on context
  return isTitle ? "Calibri Light" : "Calibri";
}

// Process a text run with full character formatting
function processRunAdvanced(r: Element, isTitle: boolean = false): string {
  const textEl = r.getElementsByTagName("a:t")[0];
  if (!textEl) return "";

  let text = textEl.textContent || "";
  if (!text) return "";

  // Get run properties
  const rPr = r.getElementsByTagName("a:rPr")[0];
  let styles: string[] = [];
  let isBold = false;
  let isItalic = false;
  let isUnderline = false;
  let fontFamily = "";

  if (rPr) {
    // Bold
    if (rPr.getAttribute("b") === "1") isBold = true;
    // Italic
    if (rPr.getAttribute("i") === "1") isItalic = true;
    // Underline
    const u = rPr.getAttribute("u");
    if (u && u !== "none") isUnderline = true;

    // Font size (in hundredths of a point) - scale proportionally
    const sz = rPr.getAttribute("sz");
    if (sz) {
      const sizeInPt = parseInt(sz) / 100;
      // Scale down for web display - PPT typically 44pt title becomes ~28px
      const scaledSize = sizeInPt * 0.65;
      styles.push(`font-size: ${scaledSize.toFixed(1)}px`);
    }

    // Color - check multiple possible locations
    let color = getColorFromElement(rPr);
    if (color) {
      styles.push(`color: ${color}`);
    }

    // Font family - check latin, ea (East Asian), cs (Complex Script)
    const latin = rPr.getElementsByTagName("a:latin")[0];
    const ea = rPr.getElementsByTagName("a:ea")[0];
    const cs = rPr.getElementsByTagName("a:cs")[0];

    if (latin) {
      const typeface = latin.getAttribute("typeface");
      if (typeface) {
        fontFamily = typeface.startsWith("+")
          ? mapThemeFont(typeface, isTitle)
          : typeface;
      }
    } else if (ea) {
      const typeface = ea.getAttribute("typeface");
      if (typeface) {
        fontFamily = typeface.startsWith("+")
          ? mapThemeFont(typeface, isTitle)
          : typeface;
      }
    } else if (cs) {
      const typeface = cs.getAttribute("typeface");
      if (typeface) {
        fontFamily = typeface.startsWith("+")
          ? mapThemeFont(typeface, isTitle)
          : typeface;
      }
    }

    // Apply font family
    if (fontFamily) {
      styles.push(
        `font-family: "${fontFamily}", "Segoe UI", Arial, sans-serif`,
      );
    }
  }

  // Apply font family if found
  if (fontFamily) {
    styles.push(`font-family: "${fontFamily}", "Segoe UI", Arial, sans-serif`);
  }

  // Apply inline formatting tags
  if (isBold) text = `<strong>${text}</strong>`;
  if (isItalic) text = `<em>${text}</em>`;
  if (isUnderline) text = `<u>${text}</u>`;

  // Wrap in span with styles if needed
  if (styles.length > 0) {
    text = `<span style="${styles.join("; ")}">${text}</span>`;
  }

  return text;
}

// Extract color from various PPTX color formats
function getColorFromElement(el: Element): string | null {
  // Check solidFill
  const solidFill = el.getElementsByTagName("a:solidFill")[0];
  if (solidFill) {
    // sRGB color
    const srgbClr = solidFill.getElementsByTagName("a:srgbClr")[0];
    if (srgbClr) {
      return "#" + (srgbClr.getAttribute("val") || "000000");
    }

    // Scheme color (theme colors)
    const schemeClr = solidFill.getElementsByTagName("a:schemeClr")[0];
    if (schemeClr) {
      const val = schemeClr.getAttribute("val");
      // Map common scheme colors to hex values
      const schemeMap: Record<string, string> = {
        tx1: "#000000",
        tx2: "#4a4a4a",
        bg1: "#ffffff",
        bg2: "#f5f5f5",
        accent1: "#4472C4",
        accent2: "#ED7D31",
        accent3: "#A5A5A5",
        accent4: "#FFC000",
        accent5: "#5B9BD5",
        accent6: "#70AD47",
        dk1: "#000000",
        dk2: "#1a1a1a",
        lt1: "#ffffff",
        lt2: "#f0f0f0",
      };
      if (val && schemeMap[val]) {
        return schemeMap[val];
      }
    }
  }

  return null;
}

// Process a picture element with absolute positioning
function processPictureWithPosition(
  pic: Element,
  relationships: Record<string, string>,
  zIndex: number,
): string {
  // Get the relationship ID for the image - try multiple ways
  const blipFill = pic.getElementsByTagName("p:blipFill")[0];
  if (!blipFill) {
    console.log("No blipFill found");
    return "";
  }

  const blip = blipFill.getElementsByTagName("a:blip")[0];
  if (!blip) {
    console.log("No blip found");
    return "";
  }

  // Try multiple ways to get the embed ID
  let rId = blip.getAttribute("r:embed");
  if (!rId) {
    rId = blip.getAttributeNS(
      "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "embed",
    );
  }
  if (!rId) {
    // Try to get from attribute directly
    for (let i = 0; i < blip.attributes.length; i++) {
      const attr = blip.attributes[i];
      if (attr.name.includes("embed") || attr.localName === "embed") {
        rId = attr.value;
        break;
      }
    }
  }

  if (!rId) {
    console.log(
      "No rId found, attributes:",
      Array.from(blip.attributes).map((a) => `${a.name}=${a.value}`),
    );
    return "";
  }

  const imageData = relationships[rId];
  if (!imageData) {
    console.log(
      "No image data for rId:",
      rId,
      "Available:",
      Object.keys(relationships),
    );
    return "";
  }

  // Get position from spPr
  const spPr = pic.getElementsByTagName("p:spPr")[0];
  const position = getPositionFromSpPr(spPr);

  let style = "";
  if (position) {
    style = `position: absolute; left: ${position.left}; top: ${position.top}; width: ${position.width}; height: ${position.height}; z-index: ${zIndex}; object-fit: contain;`;
  } else {
    style =
      "max-width: 100%; max-height: 300px; margin: 10px auto; display: block; object-fit: contain;";
  }

  return `<img src="${imageData}" style="${style}" alt="Slide image" />`;
}

// Convert slides to serializable format for Convex
export function slidesToJson(slides: Slide[]): string {
  return JSON.stringify(slides);
}

// Parse slides from JSON
export function jsonToSlides(json: string): Slide[] {
  try {
    const parsed = JSON.parse(json);

    // Handle storage mode format (for large PPTs with images)
    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.storageMode === true &&
      Array.isArray(parsed.slides)
    ) {
      return parsed.slides.length > 0
        ? parsed.slides
        : [
            {
              id: "slide-1",
              content:
                '<div style="text-align: center; padding: 40px;"><h1>Presentation</h1></div>',
              notes: "",
              backgroundColor: "#ffffff",
            },
          ];
    }

    // Validate that parsed data is an array of slides
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [
        {
          id: "slide-1",
          content:
            '<div style="text-align: center; padding: 40px;"><h1>Presentation</h1></div>',
          notes: "",
          backgroundColor: "#ffffff",
        },
      ];
    }
    return parsed;
  } catch {
    return [
      {
        id: "slide-1",
        content:
          '<div style="text-align: center; padding: 40px;"><h1>Presentation</h1></div>',
        notes: "",
        backgroundColor: "#ffffff",
      },
    ];
  }
}
// Type for the upload callback
export type ImageUploadCallback = (
  imageName: string,
  imageBlob: Blob,
) => Promise<string>; // Returns the URL

// Parse PPTX with external storage for images (handles files up to 50MB+)
export async function parsePPTXWithStorage(
  file: File,
  uploadImage: ImageUploadCallback,
  onProgress?: (message: string) => void,
): Promise<Slide[]> {
  try {
    const JSZip = (await import("jszip")).default;

    onProgress?.("Reading file...");
    const arrayBuffer = await file.arrayBuffer();

    onProgress?.("Extracting contents...");
    const zip = await JSZip.loadAsync(arrayBuffer);

    const slides: Slide[] = [];

    onProgress?.("Extracting images...");

    // Extract all images from ppt/media/ and upload to storage
    const mediaFiles: Record<string, string> = {};
    const mediaEntries = Object.keys(zip.files).filter((name) =>
      name.startsWith("ppt/media/"),
    );

    console.log("Found media files:", mediaEntries.length);

    // Filter out unsupported formats first
    const supportedMediaEntries = mediaEntries.filter((mediaPath) => {
      const ext = mediaPath.split(".").pop()?.toLowerCase() || "png";
      return ext !== "emf" && ext !== "wmf";
    });

    // Upload images in parallel batches for speed
    const BATCH_SIZE = 5; // Upload 5 images at a time

    for (
      let batchStart = 0;
      batchStart < supportedMediaEntries.length;
      batchStart += BATCH_SIZE
    ) {
      const batch = supportedMediaEntries.slice(
        batchStart,
        batchStart + BATCH_SIZE,
      );
      const batchNum = Math.floor(batchStart / BATCH_SIZE) + 1;
      const totalBatches = Math.ceil(supportedMediaEntries.length / BATCH_SIZE);

      onProgress?.(`Uploading images (batch ${batchNum}/${totalBatches})...`);

      // Process batch in parallel
      const uploadPromises = batch.map(async (mediaPath) => {
        try {
          const ext = mediaPath.split(".").pop()?.toLowerCase() || "png";
          const fileName = mediaPath.split("/").pop() || "";

          // Get the image as a blob
          const imageData = await zip.files[mediaPath].async("blob");
          const mimeType =
            ext === "jpg" || ext === "jpeg"
              ? "image/jpeg"
              : ext === "png"
                ? "image/png"
                : ext === "gif"
                  ? "image/gif"
                  : ext === "svg"
                    ? "image/svg+xml"
                    : "image/png";

          // Create blob with correct mime type
          const blob = new Blob([imageData], { type: mimeType });

          // Upload to storage and get URL
          const imageUrl = await uploadImage(fileName, blob);
          console.log("Uploaded image:", fileName);

          return { fileName, imageUrl };
        } catch (e) {
          console.warn("Could not upload media:", mediaPath, e);
          return null;
        }
      });

      // Wait for all uploads in this batch to complete
      const results = await Promise.all(uploadPromises);

      // Add successful uploads to mediaFiles
      results.forEach((result) => {
        if (result) {
          mediaFiles[result.fileName] = result.imageUrl;
        }
      });
    }

    onProgress?.("Processing slides...");

    // Find all slide XML files
    const slideFiles = Object.keys(zip.files)
      .filter((name) => name.match(/ppt\/slides\/slide\d+\.xml$/))
      .sort((a, b) => {
        const numA = parseInt(a.match(/slide(\d+)/)?.[1] || "0");
        const numB = parseInt(b.match(/slide(\d+)/)?.[1] || "0");
        return numA - numB;
      });

    // Process all slides (no limit since images are stored externally)
    for (let i = 0; i < slideFiles.length; i++) {
      const slideFile = slideFiles[i];
      const slideNum = i + 1;

      onProgress?.(`Processing slide ${slideNum}/${slideFiles.length}`);

      // Get slide XML
      const xmlContent = await zip.files[slideFile].async("text");

      // Get slide relationships (for images)
      const relsPath = `ppt/slides/_rels/slide${slideNum}.xml.rels`;
      let relationships: Record<string, string> = {};
      if (zip.files[relsPath]) {
        const relsXml = await zip.files[relsPath].async("text");
        relationships = parseRelationshipsForStorage(relsXml, mediaFiles);
      }

      // Convert slide to HTML with storage URLs
      const slideHtml = convertSlideXmlToHtmlAdvanced(
        xmlContent,
        relationships,
      );

      slides.push({
        id: `slide-${slides.length + 1}`,
        content: slideHtml,
        notes: "",
        backgroundColor: "#ffffff",
      });
    }

    if (slides.length === 0) {
      slides.push({
        id: "slide-1",
        content:
          '<div style="text-align: center; padding: 40px;"><h1 style="font-size: 32px;">Presentation</h1><p style="font-size: 18px;">Content could not be fully extracted.</p></div>',
        notes: "",
        backgroundColor: "#ffffff",
      });
    }

    onProgress?.(`Loaded ${slides.length} slides with ${Object.keys(mediaFiles).length} images`);
    return slides;
  } catch (error) {
    console.error("Error parsing PPTX with storage:", error);
    return [
      {
        id: "slide-1",
        content:
          '<div style="text-align: center; padding: 40px;"><h1 style="font-size: 32px;">Presentation</h1><p style="font-size: 18px;">Error loading file</p></div>',
        notes: "",
        backgroundColor: "#ffffff",
      },
    ];
  }
}

// Parse relationships for storage URLs (similar to regular but for storage URLs)
function parseRelationshipsForStorage(
  relsXml: string,
  mediaFiles: Record<string, string>,
): Record<string, string> {
  const relationships: Record<string, string> = {};
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(relsXml, "text/xml");
    const rels = doc.getElementsByTagName("Relationship");

    for (let i = 0; i < rels.length; i++) {
      const rel = rels[i];
      const id = rel.getAttribute("Id") || "";
      const target = rel.getAttribute("Target") || "";
      const type = rel.getAttribute("Type") || "";

      if (type.includes("image")) {
        let fileName = target.split("/").pop() || "";

        // Try to find the image URL
        if (mediaFiles[fileName]) {
          relationships[id] = mediaFiles[fileName];
        } else {
          // Try lowercase
          const lowerFileName = fileName.toLowerCase();
          for (const [key, url] of Object.entries(mediaFiles)) {
            if (key.toLowerCase() === lowerFileName) {
              relationships[id] = url;
              break;
            }
          }
        }
      }
    }
  } catch (e) {
    console.warn("Could not parse relationships:", e);
  }
  return relationships;
}
