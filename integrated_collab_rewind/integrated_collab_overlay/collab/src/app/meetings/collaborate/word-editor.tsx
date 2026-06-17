"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import {
  BoldIcon,
  ItalicIcon,
  UnderlineIcon,
  StrikethroughIcon,
  AlignLeftIcon,
  AlignCenterIcon,
  AlignRightIcon,
  AlignJustifyIcon,
  ListIcon,
  ListOrderedIcon,
  IndentIcon,
  OutdentIcon,
  UndoIcon,
  RedoIcon,
  PrinterIcon,
  SaveIcon,
  ScissorsIcon,
  ClipboardIcon,
  CopyIcon,
  HighlighterIcon,
  TypeIcon,
  ChevronDownIcon,
  SearchIcon,
  RotateCcwIcon,
  XIcon,
  ImageIcon,
  TableIcon,
  LinkIcon,
  BookmarkIcon,
  CalendarIcon,
  PaletteIcon,
  LayoutIcon,
  ColumnsIcon,
  RulerIcon,
  SpellCheckIcon,
  MailIcon,
  EyeIcon,
  HelpCircleIcon,
  FileIcon,
  FolderOpenIcon,
  PlusCircleIcon,
  MinusCircleIcon,
  GripVerticalIcon,
  BoxIcon,
  FileTextIcon,
  Share2Icon,
  DownloadIcon,
  Settings2Icon,
  ZoomInIcon,
  ZoomOutIcon,
  Maximize2Icon,
  PanelLeftIcon,
  MessageSquareIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface RemoteCursor {
  oderId: string;
  userName: string;
  userColor: string;
  cursorPosition?: number;
  selectionStart?: number;
  selectionEnd?: number;
  isTyping: boolean;
}

interface WordEditorProps {
  initialContent: string;
  fileName: string;
  onSave: (content: string) => void;
  onClose: () => void;
  readOnly?: boolean;
  onRequestAccess?: () => void;
  // Real-time sync props
  onContentChange?: (content: string) => void;
  onScroll?: (scrollTop: number, scrollLeft: number) => void;
  syncedScrollTop?: number;
  syncedScrollLeft?: number;
  lastEditedBy?: string;
  lastEditedAt?: number;
  // Cursor sync props
  onCursorChange?: (
    position: number | undefined,
    selectionStart?: number,
    selectionEnd?: number,
    isTyping?: boolean,
  ) => void;
  remoteCursors?: RemoteCursor[];
  currentUserId?: string;
}

const fontFamilies = [
  "Calibri",
  "Arial",
  "Times New Roman",
  "Georgia",
  "Verdana",
  "Tahoma",
  "Trebuchet MS",
  "Comic Sans MS",
  "Courier New",
];

const fontSizes = [
  8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72,
];

// MS Word Theme Colors - 10 columns x 6 rows (base + 5 shades)
const themeColors = [
  // Row 1 - Base colors
  [
    "#000000",
    "#44546A",
    "#4472C4",
    "#ED7D31",
    "#A5A5A5",
    "#FFC000",
    "#5B9BD5",
    "#70AD47",
    "#9E480E",
    "#997300",
  ],
  // Row 2 - 80% lighter
  [
    "#808080",
    "#D6DCE4",
    "#D9E2F3",
    "#FCE4D6",
    "#EDEDED",
    "#FFF2CC",
    "#DDEBF7",
    "#E2EFDA",
    "#F8CBAD",
    "#FFE699",
  ],
  // Row 3 - 60% lighter
  [
    "#595959",
    "#ADB9CA",
    "#B4C6E7",
    "#F8CBAD",
    "#DBDBDB",
    "#FFE699",
    "#BDD7EE",
    "#C6E0B4",
    "#F4B084",
    "#FFD966",
  ],
  // Row 4 - 40% lighter
  [
    "#404040",
    "#8497B0",
    "#8EAADB",
    "#F4B084",
    "#C9C9C9",
    "#FFD966",
    "#9DC3E6",
    "#A9D08E",
    "#ED7D31",
    "#FFC000",
  ],
  // Row 5 - 25% darker
  [
    "#262626",
    "#323F4F",
    "#2F5496",
    "#C65911",
    "#7B7B7B",
    "#BF9000",
    "#2E75B6",
    "#538135",
    "#C65911",
    "#806000",
  ],
  // Row 6 - 50% darker
  [
    "#0D0D0D",
    "#222A35",
    "#1F3864",
    "#833C0C",
    "#525252",
    "#7F6000",
    "#1F4E79",
    "#375623",
    "#833C0C",
    "#534D00",
  ],
];

// MS Word Standard Colors
const standardColors = [
  "#C00000",
  "#FF0000",
  "#FFC000",
  "#FFFF00",
  "#92D050",
  "#00B050",
  "#00B0F0",
  "#0070C0",
  "#002060",
  "#7030A0",
];

// Highlight colors (for text highlighting)
const highlightColors = [
  "#FFFF00",
  "#00FF00",
  "#00FFFF",
  "#FF00FF",
  "#0000FF",
  "#FF0000",
  "#000080",
  "#008080",
  "#008000",
  "#800080",
  "#800000",
  "#808000",
  "#808080",
  "#C0C0C0",
  "#FFFFFF",
];

export function WordEditor({
  initialContent,
  fileName,
  onSave,
  onClose,
  readOnly = false,
  onRequestAccess,
  onContentChange,
  onScroll,
  syncedScrollTop,
  syncedScrollLeft,
  lastEditedBy,
  lastEditedAt,
  onCursorChange,
  remoteCursors = [],
  currentUserId,
}: WordEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const editorContainerRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState("Home");
  const [selectedFont, setSelectedFont] = useState("Calibri");
  const [selectedSize, setSelectedSize] = useState(11);
  const [showFontDropdown, setShowFontDropdown] = useState(false);
  const [showSizeDropdown, setShowSizeDropdown] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showHighlightPicker, setShowHighlightPicker] = useState(false);
  const [currentColor, setCurrentColor] = useState("#000000");
  const [currentHighlight, setCurrentHighlight] = useState("#ffff00");
  const [showStyleDropdown, setShowStyleDropdown] = useState(false);
  const [showBulletLibrary, setShowBulletLibrary] = useState(false);
  const [showNumberLibrary, setShowNumberLibrary] = useState(false);
  const [wordCount, setWordCount] = useState(0);
  const [isModified, setIsModified] = useState(false);
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isTypingLocallyRef = useRef(false);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastLocalContentRef = useRef<string>("");
  const lastSyncedContentRef = useRef<string>("");
  const isLocalEditRef = useRef(false);
  const [cursorPositions, setCursorPositions] = useState<
    Record<string, { top: number; left: number }>
  >({});

  // Define updateWordCount first since it's used by other callbacks
  const updateWordCount = useCallback(() => {
    if (editorRef.current) {
      const text = editorRef.current.innerText || "";
      const words = text
        .trim()
        .split(/\s+/)
        .filter((w) => w.length > 0);
      setWordCount(words.length);
    }
  }, []);

  // Calculate visual position from character offset
  const calculateCursorPosition = useCallback(
    (charPosition: number): { top: number; left: number } | null => {
      if (!editorRef.current) return null;

      try {
        // Create a tree walker to find the text node and offset
        const walker = document.createTreeWalker(
          editorRef.current,
          NodeFilter.SHOW_TEXT,
          null,
        );

        let currentPos = 0;
        let node = walker.nextNode();

        while (node) {
          const nodeLength = (node.textContent || "").length;
          if (currentPos + nodeLength >= charPosition) {
            // Found the node containing the position
            const offset = Math.min(charPosition - currentPos, nodeLength);
            const range = document.createRange();
            range.setStart(node, offset);
            range.collapse(true);

            const rect = range.getBoundingClientRect();
            const editorRect = editorRef.current.getBoundingClientRect();

            // Calculate position relative to the editor
            return {
              top: rect.top - editorRect.top,
              left: rect.left - editorRect.left,
            };
          }
          currentPos += nodeLength;
          node = walker.nextNode();
        }

        // If position is past all text, position at the end
        if (editorRef.current.lastChild) {
          const range = document.createRange();
          range.selectNodeContents(editorRef.current);
          range.collapse(false);
          const rect = range.getBoundingClientRect();
          const editorRect = editorRef.current.getBoundingClientRect();
          return {
            top: rect.top - editorRect.top,
            left: rect.left - editorRect.left,
          };
        }

        return { top: 0, left: 0 };
      } catch (e) {
        return { top: 0, left: 0 };
      }
    },
    [],
  );

  // Update cursor positions when remoteCursors change
  useEffect(() => {
    const positions: Record<string, { top: number; left: number }> = {};

    for (const cursor of remoteCursors) {
      const pos = calculateCursorPosition(cursor.cursorPosition || 0);
      if (pos) {
        positions[cursor.oderId] = pos;
      }
    }

    setCursorPositions(positions);
  }, [remoteCursors, calculateCursorPosition, initialContent]);

  // Track last scroll position to prevent feedback loops
  const lastSyncedScrollRef = useRef<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const isScrollingRef = useRef(false);

  // Sync content from server (real-time updates from other users)
  // Only sync if we're not actively typing locally
  useEffect(() => {
    if (editorRef.current && initialContent) {
      // Don't sync if user is actively typing locally
      if (isTypingLocallyRef.current) {
        return;
      }

      // Don't sync if this is our own content we just sent
      if (lastLocalContentRef.current === initialContent) {
        lastSyncedContentRef.current = initialContent;
        return;
      }

      // Don't sync if content is the same as last synced
      if (lastSyncedContentRef.current === initialContent) {
        return;
      }

      // Don't sync if we just made a local edit (wait for server to catch up)
      if (isLocalEditRef.current) {
        // Clear after a short delay to allow future syncs
        setTimeout(() => {
          isLocalEditRef.current = false;
        }, 500);
        return;
      }

      // Only update if content is actually different from what's displayed
      if (editorRef.current.innerHTML !== initialContent) {
        // Save current cursor position before updating
        const selection = window.getSelection();
        let savedCursorPos = 0;
        let hasFocus = false;

        if (
          selection &&
          selection.rangeCount > 0 &&
          editorRef.current.contains(selection.anchorNode)
        ) {
          hasFocus = true;
          const range = selection.getRangeAt(0);
          const preCaretRange = range.cloneRange();
          preCaretRange.selectNodeContents(editorRef.current);
          preCaretRange.setEnd(range.startContainer, range.startOffset);
          savedCursorPos = preCaretRange.toString().length;
        }

        // Update content
        editorRef.current.innerHTML = initialContent;

        // Restore cursor position if we had focus
        if (hasFocus && selection) {
          try {
            // Find the text node and position to restore cursor
            const textContent = editorRef.current.textContent || "";
            const targetPos = Math.min(savedCursorPos, textContent.length);

            const walker = document.createTreeWalker(
              editorRef.current,
              NodeFilter.SHOW_TEXT,
              null,
            );

            let currentPos = 0;
            let node = walker.nextNode();

            while (node) {
              const nodeLength = (node.textContent || "").length;
              if (currentPos + nodeLength >= targetPos) {
                const range = document.createRange();
                range.setStart(node, targetPos - currentPos);
                range.collapse(true);
                selection.removeAllRanges();
                selection.addRange(range);
                break;
              }
              currentPos += nodeLength;
              node = walker.nextNode();
            }
          } catch (e) {
            // Silently fail if cursor restoration fails
          }
        }

        // Mark this content as synced
        lastSyncedContentRef.current = initialContent;
      }
      updateWordCount();
    }
  }, [initialContent, updateWordCount]);

  // Sync scroll position from server (real-time scroll sync) - only for viewers
  useEffect(() => {
    if (
      editorContainerRef.current &&
      syncedScrollTop !== undefined &&
      !isScrollingRef.current
    ) {
      // Only sync if the difference is significant (more than 10px) to avoid micro-adjustments
      const currentTop = editorContainerRef.current.scrollTop;
      const diff = Math.abs(currentTop - syncedScrollTop);

      if (diff > 10) {
        // Temporarily disable scroll events while we programmatically scroll
        isScrollingRef.current = true;
        editorContainerRef.current.scrollTop = syncedScrollTop;
        if (syncedScrollLeft !== undefined) {
          editorContainerRef.current.scrollLeft = syncedScrollLeft;
        }
        lastSyncedScrollRef.current = {
          top: syncedScrollTop,
          left: syncedScrollLeft ?? 0,
        };

        // Re-enable scroll events after a short delay
        setTimeout(() => {
          isScrollingRef.current = false;
        }, 200);
      }
    }
  }, [syncedScrollTop, syncedScrollLeft]);

  // Handle local scroll and emit to others
  const handleScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      // Don't emit scroll events while receiving sync
      if (isScrollingRef.current) return;

      const target = e.currentTarget;
      const newTop = target.scrollTop;
      const newLeft = target.scrollLeft;

      // Only emit if scroll position changed significantly from last synced position
      const topDiff = Math.abs(newTop - lastSyncedScrollRef.current.top);
      const leftDiff = Math.abs(newLeft - lastSyncedScrollRef.current.left);

      if (topDiff < 5 && leftDiff < 5) return;

      // Clear any existing timeout
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }

      // Debounce scroll updates with longer delay to prevent feedback
      scrollTimeoutRef.current = setTimeout(() => {
        if (onScroll) {
          lastSyncedScrollRef.current = { top: newTop, left: newLeft };
          onScroll(newTop, newLeft);
        }
      }, 150);
    },
    [onScroll],
  );

  // Handle content changes and emit to others
  const handleContentChange = useCallback(() => {
    if (editorRef.current) {
      // Mark as typing locally to prevent sync interference
      isTypingLocallyRef.current = true;

      // Clear previous typing timeout
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }

      // Reset typing flag after 2 seconds of no typing
      typingTimeoutRef.current = setTimeout(() => {
        isTypingLocallyRef.current = false;
      }, 2000);

      updateWordCount();
      setIsModified(true);

      // Save the content we're sending to prevent it from being synced back
      const currentContent = editorRef.current.innerHTML;
      lastLocalContentRef.current = currentContent;
      isLocalEditRef.current = true;

      // Emit content change for real-time sync
      if (onContentChange) {
        onContentChange(currentContent);
      }

      // Update cursor position and mark as typing
      if (onCursorChange) {
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
          const range = selection.getRangeAt(0);
          // Calculate approximate character position
          const preCaretRange = range.cloneRange();
          preCaretRange.selectNodeContents(editorRef.current);
          preCaretRange.setEnd(range.endContainer, range.endOffset);
          const position = preCaretRange.toString().length;

          const selectionStart = range.startOffset;
          const selectionEnd = range.endOffset;

          onCursorChange(position, selectionStart, selectionEnd, true);
        }
      }
    }
  }, [onContentChange, updateWordCount, onCursorChange]);

  // Track cursor/selection changes
  const handleSelectionChange = useCallback(() => {
    if (!editorRef.current || !onCursorChange) return;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    // Check if selection is within our editor
    const range = selection.getRangeAt(0);
    if (!editorRef.current.contains(range.commonAncestorContainer)) return;

    // Calculate position
    const preCaretRange = range.cloneRange();
    preCaretRange.selectNodeContents(editorRef.current);
    preCaretRange.setEnd(range.endContainer, range.endOffset);
    const position = preCaretRange.toString().length;

    const preSelectionRange = range.cloneRange();
    preSelectionRange.selectNodeContents(editorRef.current);
    preSelectionRange.setEnd(range.startContainer, range.startOffset);
    const selectionStart = preSelectionRange.toString().length;

    onCursorChange(position, selectionStart, position, false);
  }, [onCursorChange]);

  // Set up selection change listener
  useEffect(() => {
    document.addEventListener("selectionchange", handleSelectionChange);
    return () => {
      document.removeEventListener("selectionchange", handleSelectionChange);
    };
  }, [handleSelectionChange]);

  // Get typing users for display
  const typingUsers = remoteCursors.filter((c) => c.isTyping);

  const execCommand = (
    command: string,
    value: string | undefined = undefined,
  ) => {
    if (readOnly) return;
    // Focus the editor first
    editorRef.current?.focus();

    // For list commands, ensure we have a selection or create one
    if (command === "insertUnorderedList" || command === "insertOrderedList") {
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) {
        // Create a range at the end of the editor
        const range = document.createRange();
        if (editorRef.current) {
          range.selectNodeContents(editorRef.current);
          range.collapse(false);
          selection?.removeAllRanges();
          selection?.addRange(range);
        }
      }
    }

    document.execCommand(command, false, value);
    setIsModified(true);
    updateWordCount();

    // Sync formatting changes to other users
    handleContentChange();
  };

  const insertList = (ordered: boolean, style?: string) => {
    if (readOnly) return;
    editorRef.current?.focus();
    const selection = window.getSelection();

    // Close dropdowns
    setShowBulletLibrary(false);
    setShowNumberLibrary(false);

    // If style is "none", remove list formatting
    if (style === "none") {
      document.execCommand("insertHTML", false, "<p></p>");
      setIsModified(true);
      updateWordCount();
      return;
    }

    // Get the bullet/number style
    let listStyle = "";
    if (!ordered) {
      switch (style) {
        case "disc":
          listStyle = "disc";
          break;
        case "circle":
          listStyle = "circle";
          break;
        case "square":
          listStyle = "square";
          break;
        case "diamond":
          listStyle = "'◆'";
          break;
        case "arrow":
          listStyle = "'➤'";
          break;
        case "check":
          listStyle = "'✓'";
          break;
        default:
          listStyle = "disc";
      }
    } else {
      switch (style) {
        case "decimal":
          listStyle = "decimal";
          break;
        case "lower-alpha":
          listStyle = "lower-alpha";
          break;
        case "upper-alpha":
          listStyle = "upper-alpha";
          break;
        case "lower-roman":
          listStyle = "lower-roman";
          break;
        case "upper-roman":
          listStyle = "upper-roman";
          break;
        default:
          listStyle = "decimal";
      }
    }

    // Insert list with style
    const listTag = ordered ? "ol" : "ul";
    const selectedText = selection?.toString() || "";

    if (selectedText.length === 0) {
      const listHtml = `<${listTag} style="list-style-type: ${listStyle}; margin-left: 20px;"><li>&nbsp;</li></${listTag}>`;
      document.execCommand("insertHTML", false, listHtml);
    } else {
      // First insert the list
      document.execCommand(
        ordered ? "insertOrderedList" : "insertUnorderedList",
        false,
      );
      // Then try to apply style
      const lists = editorRef.current?.querySelectorAll(ordered ? "ol" : "ul");
      if (lists && lists.length > 0) {
        const lastList = lists[lists.length - 1] as HTMLElement;
        lastList.style.listStyleType = listStyle;
        lastList.style.marginLeft = "20px";
      }
    }

    setIsModified(true);
    updateWordCount();
    handleContentChange(); // Sync list changes
  };

  const handleFontChange = (font: string) => {
    setSelectedFont(font);
    execCommand("fontName", font);
    setShowFontDropdown(false);
  };

  const handleSizeChange = (size: number) => {
    setSelectedSize(size);
    // Convert to 1-7 scale that execCommand uses
    const sizeMap: { [key: number]: number } = {
      8: 1,
      9: 1,
      10: 2,
      11: 2,
      12: 3,
      14: 4,
      16: 4,
      18: 5,
      20: 5,
      22: 5,
      24: 6,
      26: 6,
      28: 6,
      36: 7,
      48: 7,
      72: 7,
    };
    execCommand("fontSize", String(sizeMap[size] || 3));
    setShowSizeDropdown(false);
  };

  const handleColorChange = (color: string) => {
    setCurrentColor(color);
    execCommand("foreColor", color);
    setShowColorPicker(false);
  };

  const handleHighlightChange = (color: string) => {
    setCurrentHighlight(color);
    execCommand("hiliteColor", color);
    setShowHighlightPicker(false);
  };

  const applyStyle = (style: string) => {
    switch (style) {
      case "normal":
        execCommand("formatBlock", "p");
        break;
      case "heading1":
        execCommand("formatBlock", "h1");
        break;
      case "heading2":
        execCommand("formatBlock", "h2");
        break;
      case "heading3":
        execCommand("formatBlock", "h3");
        break;
      case "title":
        execCommand("formatBlock", "h1");
        break;
    }
    setShowStyleDropdown(false);
  };

  const handleFind = () => {
    if (!findText || !editorRef.current) return;
    const selection = window.getSelection();
    // Use type assertion for window.find which is non-standard but supported in most browsers
    if ((window as any).find) {
      (window as any).find(findText, false, false, true, false, true, false);
    }
  };

  const handleReplace = () => {
    if (readOnly || !findText || !replaceText) return;
    const selection = window.getSelection();
    if (selection && selection.toString() === findText) {
      document.execCommand("insertText", false, replaceText);
      setIsModified(true);
    }
    handleFind();
  };

  const handleReplaceAll = () => {
    if (readOnly || !findText || !replaceText || !editorRef.current) return;
    const html = editorRef.current.innerHTML;
    const regex = new RegExp(
      findText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "gi",
    );
    editorRef.current.innerHTML = html.replace(regex, replaceText);
    setIsModified(true);
    updateWordCount();
  };

  const handleSave = () => {
    if (readOnly) return;
    if (editorRef.current) {
      onSave(editorRef.current.innerHTML);
      setIsModified(false);
    }
  };

  const handlePrint = () => {
    const printContent = editorRef.current?.innerHTML || "";
    const printWindow = window.open("", "_blank");
    if (printWindow) {
      printWindow.document.write(`
        <html>
          <head>
            <title>${fileName}</title>
            <style>
              body { font-family: Calibri, Arial, sans-serif; padding: 40px; max-width: 800px; margin: 0 auto; }
            </style>
          </head>
          <body>${printContent}</body>
        </html>
      `);
      printWindow.document.close();
      printWindow.print();
    }
  };

  const handleDownload = () => {
    const content = editorRef.current?.innerHTML || "";
    const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${fileName}</title>
  <style>
    body { font-family: Calibri, Arial, sans-serif; font-size: 11pt; line-height: 1.5; margin: 1in; }
    h1 { font-size: 24pt; color: #2563eb; font-weight: bold; }
    h2 { font-size: 18pt; color: #1d4ed8; font-weight: bold; }
    h3 { font-size: 14pt; font-weight: bold; }
    p { margin: 0 0 10pt 0; }
    table { border-collapse: collapse; margin: 10pt 0; }
    td, th { border: 1px solid #ccc; padding: 8px; }
  </style>
</head>
<body>
${content}
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      fileName.replace(/\.(docx?|doc)$/i, ".html") || "document.html";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full bg-[#f3f3f3]">
      {/* Title Bar */}
      <div className="h-9 bg-[#2b579a] flex items-center px-3 justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-5 h-5 bg-white/20 rounded-sm flex items-center justify-center">
            <span className="text-white text-xs font-bold">W</span>
          </div>
          <span className="text-white text-sm font-medium truncate max-w-[300px]">
            {fileName}
          </span>
          {isModified && (
            <span className="text-white/70 text-xs">• Unsaved</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {/* Last edited indicator - in title bar */}
          {lastEditedBy && lastEditedAt && typingUsers.length === 0 && (
            <div className="text-white/90 text-xs flex items-center gap-1">
              Last edited by <span className="font-medium">{lastEditedBy}</span>
            </div>
          )}

          {!readOnly && (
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

      {/* Ribbon Tabs */}
      <div className="h-7 bg-[#2b579a] flex items-end px-2 gap-1">
        {[
          "File",
          "Home",
          "Insert",
          "Design",
          "Layout",
          "References",
          "Mailings",
          "Review",
          "View",
          "Help",
        ].map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={cn(
              "px-3 py-1 text-xs rounded-t-sm transition-colors",
              activeTab === tab
                ? "bg-[#f3f3f3] text-gray-700"
                : "text-white/80 hover:bg-white/10",
            )}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Ribbon Toolbar */}
      <div className="bg-[#f3f3f3] border-b border-gray-300">
        {/* File Tab Content */}
        {activeTab === "File" && (
          <div className="flex items-center gap-2 px-4 py-2">
            <Button
              variant="ghost"
              className="h-9 px-4 flex items-center gap-2"
              onClick={handleSave}
            >
              <SaveIcon className="size-4" />
              <span>Save</span>
            </Button>
            <Button
              variant="ghost"
              className="h-9 px-4 flex items-center gap-2"
            >
              <FolderOpenIcon className="size-4" />
              <span>Open</span>
            </Button>
            <Button
              variant="ghost"
              className="h-9 px-4 flex items-center gap-2"
            >
              <FileIcon className="size-4" />
              <span>New</span>
            </Button>
            <Button
              variant="ghost"
              className="h-9 px-4 flex items-center gap-2"
              onClick={handlePrint}
            >
              <PrinterIcon className="size-4" />
              <span>Print</span>
            </Button>
            <Button
              variant="ghost"
              className="h-9 px-4 flex items-center gap-2"
            >
              <Share2Icon className="size-4" />
              <span>Share</span>
            </Button>
            <Button
              variant="ghost"
              className="h-9 px-4 flex items-center gap-2"
            >
              <DownloadIcon className="size-4" />
              <span>Export</span>
            </Button>
            <Button
              variant="ghost"
              className="h-9 px-4 flex items-center gap-2"
              onClick={onClose}
            >
              <XIcon className="size-4" />
              <span>Close</span>
            </Button>
          </div>
        )}

        {/* Home Tab Content */}
        {activeTab === "Home" && (
          <div className="flex items-center gap-1 px-2 py-1 flex-wrap">
            {/* Clipboard Group */}
            <div className="flex items-center border-r border-gray-300 pr-2 mr-2">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => execCommand("paste")}
              >
                <ClipboardIcon className="size-4 text-gray-600" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => execCommand("cut")}
              >
                <ScissorsIcon className="size-4 text-gray-600" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => execCommand("copy")}
              >
                <CopyIcon className="size-4 text-gray-600" />
              </Button>
            </div>

            {/* Undo/Redo */}
            <div className="flex items-center border-r border-gray-300 pr-2 mr-2">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => execCommand("undo")}
              >
                <UndoIcon className="size-4 text-gray-600" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => execCommand("redo")}
              >
                <RedoIcon className="size-4 text-gray-600" />
              </Button>
            </div>

            {/* Font Selection */}
            <div className="relative">
              <button
                className="flex items-center gap-1 h-7 px-2 bg-white border border-gray-300 rounded text-sm min-w-[120px] justify-between hover:border-blue-500"
                onClick={() => {
                  setShowFontDropdown(!showFontDropdown);
                  setShowSizeDropdown(false);
                }}
              >
                <span style={{ fontFamily: selectedFont }}>{selectedFont}</span>
                <ChevronDownIcon className="size-3 text-gray-500" />
              </button>
              {showFontDropdown && (
                <div className="absolute top-full left-0 mt-1 bg-white border border-gray-300 rounded shadow-lg z-50 max-h-60 overflow-auto w-48">
                  {fontFamilies.map((font) => (
                    <button
                      key={font}
                      className="w-full text-left px-3 py-1.5 hover:bg-blue-100 text-sm"
                      style={{ fontFamily: font }}
                      onClick={() => handleFontChange(font)}
                    >
                      {font}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Font Size */}
            <div className="relative ml-1">
              <button
                className="flex items-center gap-1 h-7 px-2 bg-white border border-gray-300 rounded text-sm w-14 justify-between hover:border-blue-500"
                onClick={() => {
                  setShowSizeDropdown(!showSizeDropdown);
                  setShowFontDropdown(false);
                }}
              >
                <span>{selectedSize}</span>
                <ChevronDownIcon className="size-3 text-gray-500" />
              </button>
              {showSizeDropdown && (
                <div className="absolute top-full left-0 mt-1 bg-white border border-gray-300 rounded shadow-lg z-50 max-h-60 overflow-auto w-16">
                  {fontSizes.map((size) => (
                    <button
                      key={size}
                      className="w-full text-left px-3 py-1 hover:bg-blue-100 text-sm"
                      onClick={() => handleSizeChange(size)}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Font Size Increase/Decrease */}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 ml-1"
              onClick={() => handleSizeChange(Math.min(72, selectedSize + 2))}
            >
              <span className="text-sm font-bold text-gray-600">A</span>
              <span className="text-[10px] text-gray-400 ml-0.5">▲</span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => handleSizeChange(Math.max(8, selectedSize - 2))}
            >
              <span className="text-xs text-gray-600">A</span>
              <span className="text-[10px] text-gray-400 ml-0.5">▼</span>
            </Button>

            <div className="w-px h-6 bg-gray-300 mx-1" />

            {/* Text Formatting */}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => execCommand("bold")}
            >
              <BoldIcon className="size-4 text-gray-600" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => execCommand("italic")}
            >
              <ItalicIcon className="size-4 text-gray-600" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => execCommand("underline")}
            >
              <UnderlineIcon className="size-4 text-gray-600" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => execCommand("strikeThrough")}
            >
              <StrikethroughIcon className="size-4 text-gray-600" />
            </Button>

            {/* Subscript/Superscript */}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => execCommand("subscript")}
            >
              <span className="text-sm text-gray-600">
                X<sub className="text-[8px]">2</sub>
              </span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => execCommand("superscript")}
            >
              <span className="text-sm text-gray-600">
                X<sup className="text-[8px]">2</sup>
              </span>
            </Button>

            <div className="w-px h-6 bg-gray-300 mx-1" />

            {/* Text Color */}
            <div className="relative">
              <button
                className="flex flex-col items-center h-7 px-1 hover:bg-gray-200 rounded"
                onClick={() => {
                  setShowColorPicker(!showColorPicker);
                  setShowHighlightPicker(false);
                }}
              >
                <TypeIcon className="size-4 text-gray-600" />
                <div
                  className="w-4 h-1 rounded-sm"
                  style={{ backgroundColor: currentColor }}
                />
              </button>
              {showColorPicker && (
                <div
                  className="absolute top-full left-0 mt-1 bg-white border border-gray-300 rounded-sm shadow-xl z-50 w-[196px]"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Automatic */}
                  <button
                    className="w-full flex items-center gap-2 px-3 py-2 hover:bg-blue-50 border-b border-gray-200"
                    onClick={() => handleColorChange("#000000")}
                  >
                    <div className="w-4 h-4 bg-black border border-gray-300" />
                    <span className="text-sm">Automatic</span>
                  </button>

                  {/* Theme Colors */}
                  <div className="px-3 py-2">
                    <p className="text-xs text-gray-500 mb-2 font-medium">
                      Theme Colors
                    </p>
                    <div className="grid gap-0.5">
                      {themeColors.map((row, rowIdx) => (
                        <div key={rowIdx} className="flex gap-0.5">
                          {row.map((color, colIdx) => (
                            <button
                              key={`${rowIdx}-${colIdx}`}
                              className="w-4 h-4 border border-gray-200 hover:border-blue-500 hover:scale-125 transition-transform"
                              style={{ backgroundColor: color }}
                              onClick={() => handleColorChange(color)}
                              title={color}
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Standard Colors */}
                  <div className="px-3 py-2 border-t border-gray-200">
                    <p className="text-xs text-gray-500 mb-2 font-medium">
                      Standard Colors
                    </p>
                    <div className="flex gap-0.5">
                      {standardColors.map((color, idx) => (
                        <button
                          key={idx}
                          className="w-4 h-4 border border-gray-200 hover:border-blue-500 hover:scale-125 transition-transform"
                          style={{ backgroundColor: color }}
                          onClick={() => handleColorChange(color)}
                          title={color}
                        />
                      ))}
                    </div>
                  </div>

                  {/* More Colors */}
                  <button className="w-full flex items-center gap-2 px-3 py-2 hover:bg-blue-50 border-t border-gray-200">
                    <div className="w-4 h-4 rounded-full bg-gradient-to-br from-red-500 via-green-500 to-blue-500" />
                    <span className="text-sm">More Colors...</span>
                  </button>

                  {/* Gradient */}
                  <button className="w-full flex items-center gap-2 px-3 py-2 hover:bg-blue-50 border-t border-gray-200">
                    <div className="w-4 h-4 bg-gradient-to-r from-gray-300 to-gray-600" />
                    <span className="text-sm">Gradient</span>
                    <ChevronDownIcon className="size-3 text-gray-400 ml-auto -rotate-90" />
                  </button>
                </div>
              )}
            </div>

            {/* Highlight Color */}
            <div className="relative">
              <button
                className="flex flex-col items-center h-7 px-1 hover:bg-gray-200 rounded"
                onClick={() => {
                  setShowHighlightPicker(!showHighlightPicker);
                  setShowColorPicker(false);
                }}
              >
                <HighlighterIcon className="size-4 text-gray-600" />
                <div
                  className="w-4 h-1 rounded-sm"
                  style={{ backgroundColor: currentHighlight }}
                />
              </button>
              {showHighlightPicker && (
                <div
                  className="absolute top-full left-0 mt-1 bg-white border border-gray-300 rounded-sm shadow-xl z-50 w-[180px]"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* No Color option */}
                  <button
                    className="w-full flex items-center gap-2 px-3 py-2 hover:bg-blue-50 border-b border-gray-200"
                    onClick={() => {
                      execCommand("removeFormat");
                      setShowHighlightPicker(false);
                    }}
                  >
                    <div className="w-4 h-4 border border-gray-300 bg-white relative">
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-full h-0.5 bg-red-500 rotate-45" />
                      </div>
                    </div>
                    <span className="text-sm">No Color</span>
                  </button>

                  {/* Highlight Colors Grid */}
                  <div className="p-2">
                    <div className="grid grid-cols-5 gap-1">
                      {highlightColors.map((color, idx) => (
                        <button
                          key={idx}
                          className="w-6 h-6 border border-gray-200 hover:border-blue-500 hover:scale-110 transition-transform"
                          style={{ backgroundColor: color }}
                          onClick={() => handleHighlightChange(color)}
                          title={color}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="w-px h-6 bg-gray-300 mx-1" />

            {/* Alignment */}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => execCommand("justifyLeft")}
            >
              <AlignLeftIcon className="size-4 text-gray-600" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => execCommand("justifyCenter")}
            >
              <AlignCenterIcon className="size-4 text-gray-600" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => execCommand("justifyRight")}
            >
              <AlignRightIcon className="size-4 text-gray-600" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => execCommand("justifyFull")}
            >
              <AlignJustifyIcon className="size-4 text-gray-600" />
            </Button>

            <div className="w-px h-6 bg-gray-300 mx-1" />

            {/* Bullet List with Dropdown */}
            <div className="relative">
              <button
                className="flex items-center h-7 px-1 hover:bg-gray-200 rounded"
                onClick={() => {
                  setShowBulletLibrary(!showBulletLibrary);
                  setShowNumberLibrary(false);
                }}
              >
                <ListIcon className="size-4 text-gray-600" />
                <ChevronDownIcon className="size-3 text-gray-500" />
              </button>
              {showBulletLibrary && (
                <div
                  className="absolute top-full left-0 mt-1 bg-white border border-gray-300 rounded-sm shadow-xl z-50 w-[220px]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="px-3 py-2 border-b border-gray-200">
                    <p className="text-sm font-medium text-gray-700">
                      Bullet Library
                    </p>
                  </div>
                  <div className="p-2">
                    <div className="grid grid-cols-6 gap-1">
                      {/* None */}
                      <button
                        className="w-8 h-8 border-2 border-blue-500 bg-blue-50 rounded flex items-center justify-center hover:bg-blue-100"
                        onClick={() => insertList(false, "none")}
                      >
                        <span className="text-xs text-gray-500">None</span>
                      </button>
                      {/* Filled Circle */}
                      <button
                        className="w-8 h-8 border border-gray-200 rounded flex items-center justify-center hover:border-blue-500 hover:bg-blue-50"
                        onClick={() => insertList(false, "disc")}
                      >
                        <span className="text-lg">●</span>
                      </button>
                      {/* Empty Circle */}
                      <button
                        className="w-8 h-8 border border-gray-200 rounded flex items-center justify-center hover:border-blue-500 hover:bg-blue-50"
                        onClick={() => insertList(false, "circle")}
                      >
                        <span className="text-lg">○</span>
                      </button>
                      {/* Square */}
                      <button
                        className="w-8 h-8 border border-gray-200 rounded flex items-center justify-center hover:border-blue-500 hover:bg-blue-50"
                        onClick={() => insertList(false, "square")}
                      >
                        <span className="text-lg">■</span>
                      </button>
                      {/* Diamond */}
                      <button
                        className="w-8 h-8 border border-gray-200 rounded flex items-center justify-center hover:border-blue-500 hover:bg-blue-50"
                        onClick={() => insertList(false, "diamond")}
                      >
                        <span className="text-lg">◆</span>
                      </button>
                      {/* Four Diamonds */}
                      <button
                        className="w-8 h-8 border border-gray-200 rounded flex items-center justify-center hover:border-blue-500 hover:bg-blue-50"
                        onClick={() => insertList(false, "disc")}
                      >
                        <span className="text-sm">❖</span>
                      </button>
                      {/* Arrow */}
                      <button
                        className="w-8 h-8 border border-gray-200 rounded flex items-center justify-center hover:border-blue-500 hover:bg-blue-50"
                        onClick={() => insertList(false, "arrow")}
                      >
                        <span className="text-lg text-blue-600">➤</span>
                      </button>
                      {/* Checkmark */}
                      <button
                        className="w-8 h-8 border border-gray-200 rounded flex items-center justify-center hover:border-blue-500 hover:bg-blue-50"
                        onClick={() => insertList(false, "check")}
                      >
                        <span className="text-lg">✓</span>
                      </button>
                    </div>
                  </div>
                  <div className="border-t border-gray-200">
                    <button className="w-full flex items-center gap-2 px-3 py-2 hover:bg-blue-50 text-sm text-gray-600">
                      <span className="text-gray-400">☰</span>
                      Change List Level
                      <ChevronDownIcon className="size-3 text-gray-400 ml-auto -rotate-90" />
                    </button>
                    <button className="w-full flex items-center gap-2 px-3 py-2 hover:bg-blue-50 text-sm text-blue-600">
                      Define New Bullet...
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Numbered List with Dropdown */}
            <div className="relative">
              <button
                className="flex items-center h-7 px-1 hover:bg-gray-200 rounded"
                onClick={() => {
                  setShowNumberLibrary(!showNumberLibrary);
                  setShowBulletLibrary(false);
                }}
              >
                <ListOrderedIcon className="size-4 text-gray-600" />
                <ChevronDownIcon className="size-3 text-gray-500" />
              </button>
              {showNumberLibrary && (
                <div
                  className="absolute top-full left-0 mt-1 bg-white border border-gray-300 rounded-sm shadow-xl z-50 w-[220px]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="px-3 py-2 border-b border-gray-200">
                    <p className="text-sm font-medium text-gray-700">
                      Numbering Library
                    </p>
                  </div>
                  <div className="p-2">
                    <div className="grid grid-cols-5 gap-1">
                      {/* None */}
                      <button
                        className="w-9 h-9 border-2 border-blue-500 bg-blue-50 rounded flex items-center justify-center hover:bg-blue-100"
                        onClick={() => insertList(true, "none")}
                      >
                        <span className="text-xs text-gray-500">None</span>
                      </button>
                      {/* 1. 2. 3. */}
                      <button
                        className="w-9 h-9 border border-gray-200 rounded flex flex-col items-start justify-center px-1 hover:border-blue-500 hover:bg-blue-50"
                        onClick={() => insertList(true, "decimal")}
                      >
                        <span className="text-[9px] leading-tight">1.</span>
                        <span className="text-[9px] leading-tight">2.</span>
                        <span className="text-[9px] leading-tight">3.</span>
                      </button>
                      {/* a. b. c. */}
                      <button
                        className="w-9 h-9 border border-gray-200 rounded flex flex-col items-start justify-center px-1 hover:border-blue-500 hover:bg-blue-50"
                        onClick={() => insertList(true, "lower-alpha")}
                      >
                        <span className="text-[9px] leading-tight">a.</span>
                        <span className="text-[9px] leading-tight">b.</span>
                        <span className="text-[9px] leading-tight">c.</span>
                      </button>
                      {/* A. B. C. */}
                      <button
                        className="w-9 h-9 border border-gray-200 rounded flex flex-col items-start justify-center px-1 hover:border-blue-500 hover:bg-blue-50"
                        onClick={() => insertList(true, "upper-alpha")}
                      >
                        <span className="text-[9px] leading-tight">A.</span>
                        <span className="text-[9px] leading-tight">B.</span>
                        <span className="text-[9px] leading-tight">C.</span>
                      </button>
                      {/* i. ii. iii. */}
                      <button
                        className="w-9 h-9 border border-gray-200 rounded flex flex-col items-start justify-center px-1 hover:border-blue-500 hover:bg-blue-50"
                        onClick={() => insertList(true, "lower-roman")}
                      >
                        <span className="text-[9px] leading-tight">i.</span>
                        <span className="text-[9px] leading-tight">ii.</span>
                        <span className="text-[9px] leading-tight">iii.</span>
                      </button>
                      {/* I. II. III. */}
                      <button
                        className="w-9 h-9 border border-gray-200 rounded flex flex-col items-start justify-center px-1 hover:border-blue-500 hover:bg-blue-50"
                        onClick={() => insertList(true, "upper-roman")}
                      >
                        <span className="text-[9px] leading-tight">I.</span>
                        <span className="text-[9px] leading-tight">II.</span>
                        <span className="text-[9px] leading-tight">III.</span>
                      </button>
                    </div>
                  </div>
                  <div className="border-t border-gray-200">
                    <button className="w-full flex items-center gap-2 px-3 py-2 hover:bg-blue-50 text-sm text-gray-600">
                      <span className="text-gray-400">☰</span>
                      Change List Level
                      <ChevronDownIcon className="size-3 text-gray-400 ml-auto -rotate-90" />
                    </button>
                    <button className="w-full flex items-center gap-2 px-3 py-2 hover:bg-blue-50 text-sm text-blue-600">
                      Define New Number Format...
                    </button>
                  </div>
                </div>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => execCommand("outdent")}
            >
              <OutdentIcon className="size-4 text-gray-600" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => execCommand("indent")}
            >
              <IndentIcon className="size-4 text-gray-600" />
            </Button>

            <div className="w-px h-6 bg-gray-300 mx-1" />

            {/* Styles Dropdown */}
            <div className="relative">
              <button
                className="flex items-center gap-1 h-7 px-2 bg-white border border-gray-300 rounded text-sm min-w-[90px] justify-between hover:border-blue-500"
                onClick={() => setShowStyleDropdown(!showStyleDropdown)}
              >
                <span>Normal</span>
                <ChevronDownIcon className="size-3 text-gray-500" />
              </button>
              {showStyleDropdown && (
                <div className="absolute top-full left-0 mt-1 bg-white border border-gray-300 rounded shadow-lg z-50 w-40">
                  <button
                    className="w-full text-left px-3 py-2 hover:bg-blue-100 text-sm"
                    onClick={() => applyStyle("normal")}
                  >
                    Normal
                  </button>
                  <button
                    className="w-full text-left px-3 py-2 hover:bg-blue-100 text-sm font-light"
                    onClick={() => applyStyle("title")}
                  >
                    No Spacing
                  </button>
                  <button
                    className="w-full text-left px-3 py-2 hover:bg-blue-100 text-xl font-semibold text-blue-600"
                    onClick={() => applyStyle("heading1")}
                  >
                    Heading 1
                  </button>
                  <button
                    className="w-full text-left px-3 py-2 hover:bg-blue-100 text-lg font-semibold text-blue-600"
                    onClick={() => applyStyle("heading2")}
                  >
                    Heading 2
                  </button>
                  <button
                    className="w-full text-left px-3 py-2 hover:bg-blue-100 text-base font-semibold text-blue-600"
                    onClick={() => applyStyle("heading3")}
                  >
                    Heading 3
                  </button>
                </div>
              )}
            </div>

            <div className="w-px h-6 bg-gray-300 mx-1" />

            {/* Find & Replace */}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setShowFindReplace(!showFindReplace)}
            >
              <SearchIcon className="size-4 text-gray-600" />
            </Button>

            {/* Save & Print */}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={handleSave}
            >
              <SaveIcon className="size-4 text-gray-600" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={handlePrint}
            >
              <PrinterIcon className="size-4 text-gray-600" />
            </Button>
          </div>
        )}

        {/* Insert Tab Content */}
        {activeTab === "Insert" && (
          <div className="flex items-center gap-2 px-4 py-2">
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <TableIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Table</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <ImageIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Pictures</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <BoxIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Shapes</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <LinkIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Link</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <BookmarkIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Bookmark</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <FileTextIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Header</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <FileTextIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Footer</span>
              </Button>
            </div>
            <div className="flex flex-col items-center">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <TypeIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Text Box</span>
              </Button>
            </div>
          </div>
        )}

        {/* Design Tab Content */}
        {activeTab === "Design" && (
          <div className="flex items-center gap-2 px-4 py-2">
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <p className="text-xs text-gray-500 mb-1">Themes</p>
              <div className="flex gap-1">
                <button className="w-10 h-8 rounded border-2 border-blue-500 bg-gradient-to-b from-blue-100 to-blue-200" />
                <button className="w-10 h-8 rounded border border-gray-300 bg-gradient-to-b from-gray-100 to-gray-200 hover:border-blue-400" />
                <button className="w-10 h-8 rounded border border-gray-300 bg-gradient-to-b from-green-100 to-green-200 hover:border-blue-400" />
                <button className="w-10 h-8 rounded border border-gray-300 bg-gradient-to-b from-purple-100 to-purple-200 hover:border-blue-400" />
              </div>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <PaletteIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Colors</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <TypeIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Fonts</span>
              </Button>
            </div>
            <div className="flex flex-col items-center">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <ImageIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Watermark</span>
              </Button>
            </div>
          </div>
        )}

        {/* Layout Tab Content */}
        {activeTab === "Layout" && (
          <div className="flex items-center gap-2 px-4 py-2">
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <LayoutIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Margins</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <FileIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Orientation</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <FileTextIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Size</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <ColumnsIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Columns</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <GripVerticalIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Breaks</span>
              </Button>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-xs text-gray-500 mr-2">Indent:</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => execCommand("indent")}
              >
                <IndentIcon className="size-4 text-gray-600" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => execCommand("outdent")}
              >
                <OutdentIcon className="size-4 text-gray-600" />
              </Button>
            </div>
          </div>
        )}

        {/* References Tab Content */}
        {activeTab === "References" && (
          <div className="flex items-center gap-2 px-4 py-2">
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <ListOrderedIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Table of Contents</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <BookmarkIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Footnote</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <FileTextIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Citation</span>
              </Button>
            </div>
            <div className="flex flex-col items-center">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <BookmarkIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Bibliography</span>
              </Button>
            </div>
          </div>
        )}

        {/* Mailings Tab Content */}
        {activeTab === "Mailings" && (
          <div className="flex items-center gap-2 px-4 py-2">
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <MailIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Envelopes</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <FileTextIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Labels</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <MailIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Start Mail Merge</span>
              </Button>
            </div>
            <div className="flex flex-col items-center">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <PlusCircleIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Select Recipients</span>
              </Button>
            </div>
          </div>
        )}

        {/* Review Tab Content */}
        {activeTab === "Review" && (
          <div className="flex items-center gap-2 px-4 py-2">
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <SpellCheckIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Spelling</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <BookmarkIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Thesaurus</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <FileTextIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Word Count</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <MessageSquareIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">New Comment</span>
              </Button>
            </div>
            <div className="flex flex-col items-center">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <EyeIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Track Changes</span>
              </Button>
            </div>
          </div>
        )}

        {/* View Tab Content */}
        {activeTab === "View" && (
          <div className="flex items-center gap-2 px-4 py-2">
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <p className="text-xs text-gray-500 mb-1">Views</p>
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs bg-blue-100"
                >
                  Print Layout
                </Button>
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs">
                  Web Layout
                </Button>
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs">
                  Outline
                </Button>
              </div>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <RulerIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Ruler</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <PanelLeftIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Navigation</span>
              </Button>
            </div>
            <div className="flex items-center gap-1 border-r border-gray-300 pr-4 mr-2">
              <span className="text-xs text-gray-500 mr-2">Zoom:</span>
              <Button variant="ghost" size="icon" className="h-7 w-7">
                <ZoomOutIcon className="size-4 text-gray-600" />
              </Button>
              <span className="text-xs text-gray-600">100%</span>
              <Button variant="ghost" size="icon" className="h-7 w-7">
                <ZoomInIcon className="size-4 text-gray-600" />
              </Button>
            </div>
            <div className="flex flex-col items-center">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <Maximize2Icon className="size-5 text-gray-600" />
                <span className="text-[10px]">Full Screen</span>
              </Button>
            </div>
          </div>
        )}

        {/* Help Tab Content */}
        {activeTab === "Help" && (
          <div className="flex items-center gap-2 px-4 py-2">
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <HelpCircleIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Help</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <SearchIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">Search</span>
              </Button>
            </div>
            <div className="flex flex-col items-center border-r border-gray-300 pr-4 mr-2">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <Settings2Icon className="size-5 text-gray-600" />
                <span className="text-[10px]">Options</span>
              </Button>
            </div>
            <div className="flex flex-col items-center">
              <Button
                variant="ghost"
                className="h-12 w-14 flex flex-col items-center gap-1"
              >
                <FileTextIcon className="size-5 text-gray-600" />
                <span className="text-[10px]">About</span>
              </Button>
            </div>
          </div>
        )}

        {/* Find & Replace Bar */}
        {showFindReplace && (
          <div className="flex items-center gap-2 px-3 py-2 bg-gray-100 border-t border-gray-300">
            <span className="text-sm text-gray-600">Find:</span>
            <input
              type="text"
              value={findText}
              onChange={(e) => setFindText(e.target.value)}
              className="h-6 px-2 border border-gray-300 rounded text-sm w-40"
              placeholder="Find text..."
            />
            <Button
              size="sm"
              variant="outline"
              className="h-6 text-xs"
              onClick={handleFind}
            >
              Find Next
            </Button>
            <span className="text-sm text-gray-600 ml-2">Replace:</span>
            <input
              type="text"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              className="h-6 px-2 border border-gray-300 rounded text-sm w-40"
              placeholder="Replace with..."
            />
            <Button
              size="sm"
              variant="outline"
              className="h-6 text-xs"
              onClick={handleReplace}
            >
              Replace
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-6 text-xs"
              onClick={handleReplaceAll}
            >
              Replace All
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 w-6 ml-auto"
              onClick={() => setShowFindReplace(false)}
            >
              <XIcon className="size-3" />
            </Button>
          </div>
        )}
      </div>

      {/* Read-Only Banner */}
      {readOnly && (
        <div className="bg-yellow-50 border-b border-yellow-200 px-4 py-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <svg
              className="size-4 text-yellow-600"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 15v2m0 0v2m0-2h2m-2 0H10m4-6V9a4 4 0 10-8 0v4m12 0a2 2 0 01-2 2H6a2 2 0 01-2-2v-4a2 2 0 012-2h12a2 2 0 012 2v4z"
              />
            </svg>
            <span className="text-yellow-800 text-sm font-medium">
              Read-Only Mode
            </span>
            <span className="text-yellow-600 text-sm">
              - You don&apos;t have permission to edit this document
            </span>
          </div>
          {onRequestAccess && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs border-yellow-400 text-yellow-700 hover:bg-yellow-100"
              onClick={onRequestAccess}
            >
              Request Edit Access
            </Button>
          )}
        </div>
      )}

      {/* Typing Indicators */}
      {typingUsers.length > 0 && (
        <div className="fixed top-20 left-4 z-50 flex flex-col gap-1">
          {typingUsers.map((user) => (
            <div
              key={user.oderId}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full shadow-lg text-white text-xs animate-pulse"
              style={{ backgroundColor: user.userColor }}
            >
              <span className="inline-flex gap-0.5">
                <span
                  className="w-1 h-1 bg-white rounded-full animate-bounce"
                  style={{ animationDelay: "0ms" }}
                />
                <span
                  className="w-1 h-1 bg-white rounded-full animate-bounce"
                  style={{ animationDelay: "150ms" }}
                />
                <span
                  className="w-1 h-1 bg-white rounded-full animate-bounce"
                  style={{ animationDelay: "300ms" }}
                />
              </span>
              {user.userName} is typing...
            </div>
          ))}
        </div>
      )}

      {/* Remote Cursors Legend */}
      {remoteCursors.length > 0 && (
        <div className="fixed bottom-20 left-4 z-50 bg-gray-900/80 text-white text-xs px-3 py-2 rounded-lg shadow-lg">
          <div className="font-semibold mb-1">Active Users:</div>
          {remoteCursors.map((cursor) => (
            <div key={cursor.oderId} className="flex items-center gap-2 py-0.5">
              <span
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: cursor.userColor }}
              />
              <span>{cursor.userName}</span>
              {cursor.isTyping && <span className="text-green-400">●</span>}
            </div>
          ))}
        </div>
      )}

      {/* Ruler */}
      <div className="h-6 bg-white border-b border-gray-300 flex items-center justify-center">
        <div className="flex items-end h-4 w-[816px] bg-gray-100 relative">
          {Array.from({ length: 17 }).map((_, i) => (
            <div key={i} className="flex-1 relative">
              <div className="absolute bottom-0 left-0 w-px h-2 bg-gray-400" />
              <span className="absolute bottom-2 left-1 text-[9px] text-gray-500">
                {i}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Document Area */}
      <div
        ref={editorContainerRef}
        className="flex-1 overflow-auto bg-[#525659] py-8"
        onScroll={handleScroll}
      >
        <div
          className={cn(
            "bg-white mx-auto shadow-lg relative",
            readOnly && "select-none",
          )}
          style={{
            width: "816px", // 8.5 inches at 96 DPI
            minHeight: "1056px", // 11 inches at 96 DPI
            padding: "96px", // 1 inch margins
          }}
        >
          {/* Remote Cursor Labels - positioned based on actual text positions */}
          {remoteCursors.map((cursor) => {
            const pos = cursorPositions[cursor.oderId];
            if (!pos) return null;

            return (
              <div
                key={cursor.oderId}
                className="absolute z-50 pointer-events-none transition-all duration-100"
                style={{
                  top: `${96 + pos.top}px`,
                  left: `${96 + pos.left}px`,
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

          <div
            ref={editorRef}
            contentEditable={!readOnly}
            className={cn(
              "w-full h-full outline-none",
              readOnly && "cursor-default",
            )}
            style={{
              fontFamily: selectedFont,
              lineHeight: "1.5",
              minHeight: "864px", // Page height minus margins
            }}
            onInput={() => {
              if (!readOnly) {
                handleContentChange();
              }
            }}
            suppressContentEditableWarning
          />
        </div>
      </div>

      {/* Status Bar */}
      <div className="h-6 bg-[#2b579a] flex items-center justify-between px-3">
        <div className="flex items-center gap-4 text-white/80 text-xs">
          <span>Page 1 of 1</span>
          <span>{wordCount} words</span>
          <span>English (India)</span>
          {readOnly && (
            <span className="px-2 py-0.5 bg-yellow-500/30 text-yellow-200 rounded text-[10px]">
              READ ONLY
            </span>
          )}
          {lastEditedBy && (
            <span className="px-2 py-0.5 bg-green-500/30 text-green-200 rounded text-[10px]">
              🔴 LIVE SYNC
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-white/60 text-xs">100%</span>
          <div className="w-20 h-1 bg-white/20 rounded-full">
            <div className="w-1/2 h-full bg-white rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
