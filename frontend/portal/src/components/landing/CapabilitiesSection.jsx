import { useTheme } from "../../context/ThemeContext";
import {
  InclusiveVisual,
  AssistantVisual,
  CollaborationVisual,
  RewindVisual,
  LockerVisual,
} from "./FeatureVisuals";

const CAPABILITIES = [
  {
    num: "01",
    name: "Inclusive Communication",
    headline: "Real-time Speech-to-Sign, Sign-to-Speech and Live Captions.",
    summary:
      "ConnectVee translates spoken dialogue into sequenced sign-language avatar clips, recognizes camera gestures for Sign-to-Speech playback, and streams attributed Live Captions across participants in the meeting.",
    tags: ["Speech-to-Sign", "Sign-to-Speech", "Live Captions", "Sign Vocabulary"],
    renderVisual: () => <InclusiveVisual variant="studio" />,
  },
  {
    num: "02",
    name: "AI Meeting Assistance",
    headline: "A quiet meeting assistant that keeps you oriented.",
    summary:
      "Stay effortlessly caught up without disrupting the conversation. Ask for recent discussion recaps, clarify technical points, review speaker-related details, and track personal reminders privately.",
    tags: [
      "Recent discussion summaries",
      "Clarifications",
      "Speaker-related information",
      "Personal reminders",
    ],
    renderVisual: () => <AssistantVisual variant="studio" />,
  },
  {
    num: "03",
    name: "Live Collaboration",
    headline: "Co-edit documents and manage room access together.",
    summary:
      "Bring shared documents, slides, and whiteboards directly into the meeting room with clear viewer and editor permissions enforced through host-controlled session access.",
    tags: [
      "Shared documents",
      "Real-time editing",
      "Viewer and editor permissions",
      "Host-controlled access",
    ],
    renderVisual: () => <CollaborationVisual variant="studio" />,
  },
  {
    num: "04",
    name: "Meeting Rewind",
    headline: "Individual live rewind without interrupting anyone else.",
    summary:
      "Need to double-check a diagram or spoken explanation? Scrub back along your private timeline, pause or adjust playback speed, and jump straight back to the live moment whenever you are ready.",
    tags: ["Individual live rewind", "Playback controls", "Seek and pause", "Return to live"],
    renderVisual: () => <RewindVisual variant="studio" />,
  },
  {
    num: "05",
    name: "Smart Meeting Locker",
    headline: "Your personal archive of transcripts, summaries, and recordings.",
    summary:
      "Every consented recording is stored in your personal Smart Meeting Locker alongside full transcripts, AI summaries, and exportable meeting notes—with controlled sharing you can revoke anytime.",
    tags: [
      "Personal meeting storage",
      "Transcripts",
      "AI summaries",
      "Saved meeting content",
      "Controlled sharing",
    ],
    renderVisual: () => <LockerVisual variant="studio" />,
  },
];

export default function CapabilitiesSection() {
  const { isDark } = useTheme();

  return (
    <section
      id="features"
      className={`relative py-24 sm:py-32 px-4 sm:px-6 lg:px-8 border-t transition-colors duration-300 ${
        isDark
          ? "bg-[#04070b] text-white border-white/10"
          : "bg-[#e8edf2] text-[#0a0f14] border-[#0a0f14]/8"
      }`}
    >
      <div className="max-w-[1220px] mx-auto">
        <div
          className={`flex flex-col lg:flex-row lg:items-end justify-between gap-8 mb-20 pb-10 border-b ${
            isDark ? "border-white/12" : "border-[#0a0f14]/12"
          }`}
        >
          <div className="max-w-2xl">
            <div
              className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border cv-mono text-[11px] font-medium tracking-[0.08em] uppercase mb-5 ${
                isDark
                  ? "bg-white/[0.05] border-white/12 text-[#7dd3fc]"
                  : "bg-white/80 border-[#0a0f14]/10 text-[#0a0f14]/80"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8]" />
              <span>PLATFORM CAPABILITIES</span>
            </div>
            <h2
              className={`cv-display text-[clamp(34px,4.5vw,56px)] font-medium leading-[1.06] tracking-[-0.035em] ${
                isDark ? "text-white" : "text-[#0a0f14]"
              }`}
            >
              Five Connected Capabilities Inside Every Session.
            </h2>
          </div>
          <p className={`text-[15px] max-w-md leading-relaxed ${isDark ? "text-[#94a3b8]" : "text-[#5a6572]"}`}>
            Built into one unified WebRTC room architecture—each capability has its own purpose,
            controls, and privacy boundary.
          </p>
        </div>

        <div className="space-y-24 lg:space-y-32">
          {CAPABILITIES.map((cap, idx) => {
            const flip = idx % 2 === 1;
            return (
              <div
                key={cap.num}
                className="grid lg:grid-cols-12 gap-10 lg:gap-14 items-center"
              >
                <div className={`lg:col-span-5 space-y-5 ${flip ? "lg:order-2" : ""}`}>
                  <div className="flex items-center gap-3">
                    <span
                      className={`inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full border ${
                        isDark
                          ? "bg-[#38bdf8]/12 border-[#38bdf8]/35 text-[#7dd3fc]"
                          : "bg-white/90 border-[#0a0f14]/12 text-[#0284c7] shadow-xs"
                      }`}
                    >
                      <span className="cv-mono text-[10.5px] font-semibold opacity-75">
                        {cap.num}
                      </span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8]" />
                      <span className="cv-display text-[13.5px] font-semibold tracking-[-0.01em]">
                        {cap.name}
                      </span>
                    </span>
                  </div>

                  <h3
                    className={`cv-display text-[clamp(26px,3vw,36px)] font-medium leading-[1.15] tracking-[-0.03em] ${
                      isDark ? "text-white" : "text-[#0a0f14]"
                    }`}
                  >
                    {cap.headline}
                  </h3>

                  <p className={`text-[15px] leading-[1.65] ${isDark ? "text-[#94a3b8]" : "text-[#5a6572]"}`}>
                    {cap.summary}
                  </p>

                  <div className="flex flex-wrap gap-2 pt-2">
                    {cap.tags.map((tag) => (
                      <span
                        key={tag}
                        className={`px-3.5 py-1.5 rounded-full border cv-mono text-[10.5px] tracking-[0.04em] uppercase ${
                          isDark
                            ? "bg-white/[0.05] border-white/12 text-[#cbd5e1]"
                            : "bg-white/80 border-[#0a0f14]/10 text-[#0a0f14]/85"
                        }`}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                <div className={`lg:col-span-7 ${flip ? "lg:order-1" : ""}`}>
                  {cap.renderVisual()}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
