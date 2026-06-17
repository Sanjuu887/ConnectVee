import { useState, useRef, useEffect } from "react";
import { X, Send } from "lucide-react";

export default function ChatPanel({ messages, onSend, onClose, displayName }) {
  const [text, setText] = useState("");
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = () => {
    const msg = text.trim();
    if (!msg) return;
    onSend(msg);
    setText("");
  };

  return (
    <div className="flex flex-col w-[340px] min-w-[280px] bg-[#111111] border-l border-white/[0.06] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06] shrink-0">
        <span className="text-[13px] font-semibold text-white/90">
          Meeting Chat
        </span>
        <button
          onClick={onClose}
          className="text-white/30 hover:text-white/70 transition-colors cursor-pointer p-1"
        >
          <X size={14} />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3 min-h-0">
        {messages.length === 0 && (
          <p className="text-white/20 text-[11px] text-center mt-10">
            No messages yet. Say something!
          </p>
        )}
        {messages.map((m, i) => {
          const isMe = m.sender === displayName;
          return (
            <div
              key={i}
              className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
            >
              <div className="flex items-center gap-1.5 mb-0.5">
                <span
                  className={`text-[10px] font-medium ${isMe ? "text-emerald-400/70" : "text-indigo-400/70"}`}
                >
                  {isMe ? "You" : m.sender}
                </span>
                <span className="text-[9px] text-white/20">{m.time}</span>
              </div>
              <div
                className={`max-w-[85%] px-3 py-2 rounded-xl text-[12px] leading-relaxed break-words
                  ${
                    isMe
                      ? "bg-emerald-500/15 text-emerald-100 border border-emerald-500/20 rounded-br-sm"
                      : "bg-white/[0.06] text-white/80 border border-white/[0.06] rounded-bl-sm"
                  }`}
              >
                {m.text}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="shrink-0 px-3 py-3 border-t border-white/[0.06]">
        <div className="flex items-center gap-2 bg-white/[0.04] border border-white/[0.08] rounded-xl px-3 py-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
            placeholder="Type a message…"
            className="flex-1 bg-transparent text-[12px] text-white/80 placeholder:text-white/25 outline-none"
          />
          <button
            onClick={handleSend}
            disabled={!text.trim()}
            className="text-emerald-400 hover:text-emerald-300 disabled:text-white/15 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Send size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
