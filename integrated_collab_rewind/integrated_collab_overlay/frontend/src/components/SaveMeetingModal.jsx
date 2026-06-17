import { UploadCloud, Lock } from "lucide-react";

export default function SaveMeetingModal({
  isSaving,
  onSave,
  onDiscard,
  onCancel,
}) {
  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-[#141414] border border-white/[0.08] rounded-2xl p-6 max-w-sm w-full shadow-2xl">
        <div className="w-12 h-12 rounded-full bg-emerald-500/10 flex items-center justify-center border border-emerald-500/20 text-emerald-400 mb-6 mx-auto">
          <UploadCloud size={24} />
        </div>
        <h2 className="text-lg font-semibold text-white text-center mb-2">
          Meeting Ended
        </h2>
        <p className="text-white/50 text-sm text-center mb-8">
          Do you want to save this meeting recording to your secure locker?
        </p>

        <div className="space-y-3">
          <button
            onClick={onSave}
            disabled={isSaving}
            className="w-full flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 disabled:bg-white/[0.05] disabled:text-white/30 text-white font-semibold py-3 rounded-xl transition-all shadow-[0_4px_14px_0_rgba(16,185,129,0.39)] disabled:shadow-none cursor-pointer"
          >
            {isSaving ? "Saving..." : "Save to Locker"}
            {!isSaving && <Lock size={16} />}
          </button>

          <button
            onClick={onDiscard}
            disabled={isSaving}
            className="w-full bg-red-500/10 hover:bg-red-500/20 text-red-500 font-medium py-3 rounded-xl transition-all cursor-pointer"
          >
            Discard
          </button>

          <button
            onClick={onCancel}
            disabled={isSaving}
            className="w-full bg-transparent text-white/40 hover:text-white/80 font-medium py-2 rounded-xl text-sm transition-all cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
