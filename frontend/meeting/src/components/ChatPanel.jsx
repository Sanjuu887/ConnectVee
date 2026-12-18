import { useState, useRef, useEffect } from "react";
import { X, Send, MessageSquare, ArrowDown, Minus } from "lucide-react";

function getInitials(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  const first = parts[0]?.[0] || "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase() || "U";
}

export default function ChatPanel({ messages, onSend, onClose, onCollapse, displayName }) {
  const [text, setText] = useState("");
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [unseenCount, setUnseenCount] = useState(0);
  const scrollContainerRef = useRef(null);
  const bottomRef = useRef(null);
  const prevLenRef = useRef(messages.length);

  const scrollToLatest = (behavior = "smooth") => {
    bottomRef.current?.scrollIntoView({ behavior });
    setIsAtBottom(true);
    setUnseenCount(0);
  };

  useEffect(() => {
    const added = messages.length - prevLenRef.current;
    prevLenRef.current = messages.length;
    if (added <= 0) return;
    if (isAtBottom) {
      const raf = requestAnimationFrame(() => scrollToLatest("smooth"));
      return () => cancelAnimationFrame(raf);
    }
    const raf = requestAnimationFrame(() => setUnseenCount((c) => c + added));
    return () => cancelAnimationFrame(raf);
  }, [messages.length, isAtBottom]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 36;
    setIsAtBottom(nearBottom);
    if (nearBottom && unseenCount > 0) setUnseenCount(0);
  };

  const handleSend = () => {
    const msg = text.trim();
    if (!msg) return;
    onSend(msg);
    setText("");
    setIsAtBottom(true);
    setUnseenCount(0);
    requestAnimationFrame(() => scrollToLatest("smooth"));
  };

  return (
    <aside
      aria-label="Meeting Chat"
      className="flex flex-col w-full h-full overflow-hidden shrink-0"
      style={{
        background: "var(--cv-surface)",
        color: "var(--cv-text)",
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-4 py-3 border-b shrink-0"
        style={{ borderColor: "var(--cv-border)" }}
      >
        <div className="flex items-center gap-2">
          <MessageSquare size={15} style={{ color: "var(--cv-accent)" }} />
          <span className="cv-display text-[13.5px] font-semibold">Meeting Chat</span>
        </div>
        <div className="flex items-center gap-1">
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              aria-label="Minimize chat"
              title="Minimize chat"
              className="cv-icon-btn w-7 h-7"
            >
              <Minus size={13} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            title="Close chat"
            className="cv-close-btn"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 min-h-0"
        >
          {messages.length === 0 ? (
            <div className="h-full min-h-[160px] flex flex-col items-center justify-center text-center px-4 gap-2">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center"
                style={{ background: "var(--cv-accent-soft)", color: "var(--cv-accent)" }}
              >
                <MessageSquare size={18} />
              </div>
              <p className="text-xs font-medium" style={{ color: "var(--cv-text)" }}>
                No messages yet
              </p>
              <p className="text-[11px]" style={{ color: "var(--cv-text-muted)" }}>
                Messages shared here are visible to everyone in this meeting.
              </p>
            </div>
          ) : (
            messages.map((m, i) => {
              const isMe = m.sender === displayName;
              const prevSender = i > 0 ? messages[i - 1]?.sender : null;
              const isGrouped = prevSender === m.sender;
              const senderLabel = isMe ? "You" : m.sender;

              return (
                <div key={i} className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}>
                  {!isGrouped && (
                    <div className={`flex items-center gap-1.5 mb-1 ${isMe ? "flex-row-reverse" : ""}`}>
                      <span
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0"
                        style={{
                          background: isMe ? "var(--cv-accent-soft)" : "var(--cv-surface-muted)",
                          color: isMe ? "var(--cv-accent)" : "var(--cv-text)",
                        }}
                      >
                        {getInitials(senderLabel)}
                      </span>
                      <span
                        className="text-[10.5px] font-semibold"
                        style={{ color: isMe ? "var(--cv-accent)" : "var(--cv-text)" }}
                      >
                        {senderLabel}
                      </span>
                      <span className="cv-mono text-[9.5px]" style={{ color: "var(--cv-text-subtle)" }}>
                        {m.time}
                      </span>
                    </div>
                  )}

                  <div
                    className="max-w-[86%] px-3.5 py-2 rounded-2xl text-[12.5px] leading-relaxed break-words border"
                    style={
                      isMe
                        ? {
                            background: "var(--cv-accent)",
                            color: "var(--cv-accent-contrast)",
                            borderColor: "transparent",
                          }
                        : {
                            background: "var(--cv-surface-muted)",
                            color: "var(--cv-text)",
                            borderColor: "var(--cv-border)",
                          }
                    }
                  >
                    {m.text}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {unseenCount > 0 && (
          <button
            type="button"
            onClick={() => scrollToLatest("smooth")}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold shadow-lg cursor-pointer"
            style={{
              background: "var(--cv-accent)",
              color: "var(--cv-accent-contrast)",
            }}
          >
            <ArrowDown size={12} />
            <span>{unseenCount} new message{unseenCount > 1 ? "s" : ""}</span>
          </button>
        )}
      </div>

      {/* Input */}
      <div className="shrink-0 px-3 py-3 border-t" style={{ borderColor: "var(--cv-border)" }}>
        <div
          className="flex items-center gap-2 border rounded-full pl-4 pr-2 py-1.5"
          style={{
            background: "var(--cv-input-bg)",
            borderColor: "var(--cv-border-strong)",
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
            placeholder="Type a message..."
            className="flex-1 bg-transparent text-[12.5px] outline-none"
            style={{ color: "var(--cv-text)" }}
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={!text.trim()}
            className="w-8 h-8 rounded-full flex items-center justify-center disabled:opacity-35 transition-opacity cursor-pointer disabled:cursor-not-allowed"
            style={{
              background: "var(--cv-accent)",
              color: "var(--cv-accent-contrast)",
            }}
            aria-label="Send chat message"
          >
            <Send size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
}
