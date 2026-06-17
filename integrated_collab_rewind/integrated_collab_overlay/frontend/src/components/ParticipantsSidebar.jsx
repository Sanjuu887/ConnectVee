import { useState } from "react";
import { Search, Mic, MicOff, VideoOff, UserPlus, Check } from "lucide-react";

const COLORS = [
  "from-emerald-500 to-teal-600",
  "from-pink-500 to-rose-600",
  "from-blue-500 to-indigo-600",
  "from-amber-500 to-orange-600",
  "from-purple-500 to-violet-600",
  "from-cyan-500 to-sky-600",
];

export default function ParticipantsSidebar({
  participants,
  mutedParticipants,
  isHostMuted,
  isHostVideoOff,
  onToggleMute,
  onMuteAll,
  onAddParticipant,
}) {
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState(false);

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

  return (
    <aside className="w-[256px] bg-[#0A0A0A] border-l border-white/5 flex flex-col shrink-0">
      {/* Header */}
      <div className="flex items-center justify-between px-5 pt-5 pb-3">
        <h2 className="text-xs font-bold tracking-widest text-white/60 uppercase select-none">
          Participants
        </h2>
        <span className="text-[10px] font-bold bg-white/10 text-white/70 rounded-full min-w-[24px] h-[24px] flex items-center justify-center px-2 shadow-sm">
          {participants.length}
        </span>
      </div>

      {/* Search */}
      <div className="px-4 pb-4">
        <div className="flex items-center gap-2.5 bg-white/5 border border-white/5 rounded-xl px-3 py-2.5 focus-within:border-indigo-500/50 focus-within:bg-white/10 transition-all shadow-inner">
          <Search size={14} className="text-white/40 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search someone..."
            className="bg-transparent text-xs text-white/90 placeholder:text-white/30 outline-none w-full"
          />
        </div>
      </div>

      {/* List */}
      <ul className="flex-1 overflow-y-auto px-3 space-y-1 custom-scrollbar">
        {filtered.map((p, idx) => {
          const isMuted = p.isLocal ? isHostMuted : mutedParticipants[p.id];
          const isVideoOff = p.isLocal
            ? isHostVideoOff
            : p.isCameraOn === false;
          const color = COLORS[idx % COLORS.length];

          return (
            <li
              key={p.id}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/5 transition-all cursor-pointer group border border-transparent hover:border-white/5"
            >
              {/* Avatar */}
              <div className="relative shrink-0">
                <div
                  className={`w-[36px] h-[36px] rounded-full bg-gradient-to-br ${color} flex items-center justify-center text-[12px] font-bold text-white shadow-lg transform group-hover:scale-105 transition-transform duration-200`}
                >
                  {p.initials}
                </div>
                {isVideoOff && (
                  <div className="absolute -bottom-1 -right-1 w-[16px] h-[16px] rounded-full bg-red-500 flex items-center justify-center border-2 border-[#0A0A0A]">
                    <VideoOff size={9} className="text-white" />
                  </div>
                )}
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <span className="text-[13px] font-medium text-white/90 block truncate leading-tight group-hover:text-white transition-colors">
                  {p.name}
                </span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  {p.isHost && (
                    <span className="text-[9px] text-indigo-300 bg-indigo-500/10 px-1.5 py-0.5 rounded font-medium leading-none tracking-wide">
                      HOST
                    </span>
                  )}
                  {!p.isLocal && !p.isHost && (
                    <span className="text-[9px] text-emerald-400/60 font-medium leading-none tracking-wide flex items-center gap-1">
                      <div className="w-1 h-1 rounded-full bg-emerald-500/60 animate-pulse" />
                      CONNECTED
                    </span>
                  )}
                </div>
              </div>

              {/* Mic status */}
              <div
                className={`w-[30px] h-[30px] rounded-full flex items-center justify-center transition-all ${
                  isMuted
                    ? "bg-red-500/10 text-red-400 border border-red-500/20"
                    : "bg-white/5 text-white/40 group-hover:bg-white/10 group-hover:text-white/70"
                }`}
              >
                {isMuted ? <MicOff size={14} /> : <Mic size={14} />}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Footer */}
      <div className="flex items-center gap-3 p-4 border-t border-white/5 bg-[#080808]">
        <button
          onClick={onMuteAll}
          className="flex-1 py-2.5 px-4 text-[11.5px] font-semibold tracking-wide text-white/60 bg-white/5 rounded-xl hover:bg-white/10 hover:text-white transition-all cursor-pointer border border-white/5 flex items-center justify-center gap-2 group"
        >
          <MicOff
            size={14}
            className="text-white/40 group-hover:text-white/70 transition-colors"
          />
          Mute All
        </button>
        <button
          onClick={handleAddParticipant}
          className={`w-[40px] h-[40px] rounded-xl flex items-center justify-center transition-all border ${
            copied
              ? "bg-emerald-500/20 border-emerald-500/30 text-emerald-400"
              : "bg-indigo-600 border-indigo-500 text-white hover:bg-indigo-500 hover:shadow-[0_0_15px_rgba(99,102,241,0.3)] hover:-translate-y-0.5"
          } cursor-pointer`}
          title="Add Participant"
        >
          {copied ? <Check size={18} /> : <UserPlus size={18} />}
        </button>
      </div>
    </aside>
  );
}
