import { useState } from "react";
import { Search, Mic, MicOff, VideoOff, UserPlus, Check, CheckCircle2, XCircle, Minus, X } from "lucide-react";

const COLORS = [
  "bg-[#5146E5]",
  "bg-[#16A36A]",
  "bg-[#2F5BEA]",
  "bg-[#4B5563]",
  "bg-[#0EA5E9]",
  "bg-[#6D28D9]",
];

export default function ParticipantsSidebar({
  participants,
  mutedParticipants,
  isHost,
  isHostMuted,
  isHostVideoOff,
  onToggleMute,
  onMuteAll,
  onAddParticipant,
  joinRequests = [],
  onApproveJoin,
  onRejectJoin,
  onCollapse,
  onClose,
}) {
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState(false);
  const [mutedFeedback, setMutedFeedback] = useState(false);

  const filtered = participants.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase()),
  );

  const handleAddParticipant = () => {
    if (onAddParticipant) {
      onAddParticipant();
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleMuteAllClick = () => {
    onMuteAll?.();
    setMutedFeedback(true);
    setTimeout(() => setMutedFeedback(false), 2000);
  };

  return (
    <aside
      className="w-full h-full flex flex-col shrink-0 transition-colors"
      style={{
        background: "var(--cv-surface)",
        color: "var(--cv-text)",
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 pt-3.5 pb-3 border-b" style={{ borderColor: "var(--cv-border)" }}>
        <div className="flex items-center gap-2">
          <h2
            className="text-xs font-bold tracking-widest uppercase select-none"
            style={{ color: "var(--cv-text-muted)" }}
          >
            Participants
          </h2>
          <span
            className="text-[11px] font-bold rounded-full min-w-[22px] h-[22px] flex items-center justify-center px-1.5"
            style={{ background: "var(--cv-surface-muted)", color: "var(--cv-text)" }}
          >
            {participants.length}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              aria-label="Minimize participants"
              title="Minimize participants"
              className="cv-icon-btn w-7 h-7"
            >
              <Minus size={13} />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close participants"
              title="Close participants"
              className="cv-close-btn"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Search */}
      <div className="px-4 pb-3">
        <div
          className="flex items-center gap-2 border rounded-xl px-3 py-2"
          style={{
            background: "var(--cv-input-bg)",
            borderColor: "var(--cv-border)",
          }}
        >
          <Search size={14} style={{ color: "var(--cv-text-subtle)" }} className="shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search participants..."
            className="bg-transparent text-xs outline-none w-full"
            style={{ color: "var(--cv-text)" }}
          />
        </div>
      </div>

      {/* Pending Join Requests (Host only) */}
      {isHost && joinRequests.length > 0 && (
        <div className="mx-3 mb-3 p-2.5 rounded-xl border space-y-2" style={{ borderColor: "var(--cv-border-strong)", background: "var(--cv-surface-muted)" }}>
          <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--cv-accent)" }}>
            Waiting in lobby ({joinRequests.length})
          </p>
          {joinRequests.map((req) => (
            <div key={req.user_id} className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="font-semibold truncate">{req.name}</p>
                <p className="text-[10px]" style={{ color: "var(--cv-text-muted)" }}>
                  {req.mode === "inclusive" ? "Inclusive Mode" : "Normal Mode"}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onApproveJoin?.(req.user_id)}
                  className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 cursor-pointer"
                  title="Admit"
                >
                  <CheckCircle2 size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => onRejectJoin?.(req.user_id)}
                  className="p-1.5 rounded-lg bg-red-500/15 text-red-500 hover:bg-red-500/25 cursor-pointer"
                  title="Deny"
                >
                  <XCircle size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* List */}
      <ul className="flex-1 overflow-y-auto px-3 space-y-1">
        {filtered.map((p, idx) => {
          const isMuted = p.isLocal ? isHostMuted : mutedParticipants[p.id];
          const isVideoOff = p.isLocal ? isHostVideoOff : p.isCameraOn === false;
          const color = COLORS[idx % COLORS.length];

          return (
            <li
              key={p.id}
              className="flex items-center gap-3 px-3 py-2 rounded-xl transition-colors border border-transparent hover:border-slate-500/20"
            >
              <div className="relative shrink-0">
                <div
                  className={`w-[34px] h-[34px] rounded-full ${color} flex items-center justify-center text-xs font-bold text-white shadow-xs`}
                >
                  {p.initials}
                </div>
                {isVideoOff && (
                  <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-red-500 flex items-center justify-center border-2 border-white dark:border-slate-900">
                    <VideoOff size={9} className="text-white" />
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <span className="text-[13px] font-medium block truncate leading-tight">
                  {p.name}
                </span>
                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                  {p.isHost && (
                    <span
                      className="text-[9px] px-1.5 py-0.5 rounded font-semibold leading-none tracking-wide"
                      style={{ background: "var(--cv-accent-soft)", color: "var(--cv-accent)" }}
                    >
                      HOST
                    </span>
                  )}
                  {p.inclusiveMode && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded font-semibold leading-none bg-purple-500/15 text-purple-400">
                      INCLUSIVE
                    </span>
                  )}
                </div>
              </div>

              {p.isLocal ? (
                <button
                  type="button"
                  onClick={onToggleMute}
                  title={isMuted ? "Unmute yourself" : "Mute yourself"}
                  className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                    isMuted
                      ? "bg-red-500/15 text-red-500 border border-red-500/25"
                      : "bg-emerald-500/15 text-emerald-500 border border-emerald-500/25"
                  }`}
                >
                  {isMuted ? <MicOff size={13} /> : <Mic size={13} />}
                </button>
              ) : (
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center ${
                    isMuted ? "bg-red-500/15 text-red-500" : "opacity-60"
                  }`}
                >
                  {isMuted ? <MicOff size={13} /> : <Mic size={13} />}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* Footer */}
      <div
        className="flex items-center gap-2.5 p-3.5 border-t"
        style={{ borderColor: "var(--cv-border)" }}
      >
        {isHost && (
          <button
            type="button"
            onClick={handleMuteAllClick}
            className="flex-1 py-2 px-3 text-xs font-semibold rounded-xl border transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            style={{
              background: "var(--cv-surface-muted)",
              borderColor: "var(--cv-border)",
              color: "var(--cv-text)",
            }}
          >
            <MicOff size={13} />
            <span>{mutedFeedback ? "Muted All" : "Mute All"}</span>
          </button>
        )}
        <button
          type="button"
          onClick={handleAddParticipant}
          className={`h-9 rounded-xl flex items-center justify-center gap-1.5 px-3 text-xs font-semibold transition-all cursor-pointer ${
            isHost ? "" : "flex-1"
          }`}
          style={
            copied
              ? { background: "var(--cv-emerald)", color: "#04070B" }
              : { background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }
          }
          title="Copy invite link"
        >
          {copied ? <Check size={15} /> : <UserPlus size={15} />}
          {!isHost && <span>{copied ? "Invite Copied" : "Copy Invite Link"}</span>}
        </button>
      </div>
    </aside>
  );
}
