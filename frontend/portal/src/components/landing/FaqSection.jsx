import { useState } from "react";
import { LuPlus } from "react-icons/lu";

const FAQS = [
  {
    q: "What is ConnectVee?",
    a: "ConnectVee is an inclusive real-time meeting platform that brings together WebRTC video rooms, two-way speech and sign communication, a quiet AI meeting assistant, live collaborative editing, individual meeting rewind, and Smart Meeting Locker in one unified workspace.",
  },
  {
    q: "How does Inclusive Communication Mode work?",
    a: "Participants can enable Inclusive Mode from the meeting lobby or inside an active room. It displays live speaker-attributed captions and runs speech-to-avatar and sign-to-speech pipelines privately in the participant's workspace without disrupting standard video calls.",
  },
  {
    q: "Does ConnectVee support speech-to-sign and sign-to-speech?",
    a: "Yes. Spoken dialogue is sequenced into synchronized 3D sign-language avatar clips from ConnectVee's sign vocabulary, while camera-based hand-landmark recognition translates signed gestures into attributed captions and optional generated speech for remote participants.",
  },
  {
    q: "What can the AI Meeting Assistant do?",
    a: "The AI Meeting Assistant is grounded in your room's live transcript. It provides summaries of recent discussions, clarifies technical or conversation context, answers speaker-related questions, and helps track personal reminders—staying private unless you explicitly choose to share a response.",
  },
  {
    q: "How does individual meeting rewind work?",
    a: "When participants grant recording consent for the session, any member can scrub backward along their own personal timeline, pause, adjust playback speed, and jump straight back to the live call without affecting what anyone else sees.",
  },
  {
    q: "What is Smart Meeting Locker?",
    a: "Smart Meeting Locker is your personal archive for consented meeting recordings. Each saved session stores the video recording alongside its full transcript, AI summary, and exportable notes so you can search and revisit discussions anytime.",
  },
  {
    q: "How is meeting content shared?",
    a: "All saved recordings and transcripts remain private to the owner by default. Owners can grant read-only view access to specific users by UID and revoke that access at any time, while live collaborative documents respect host-controlled viewer and editor permissions.",
  },
];

export default function FaqSection() {
  const [openIndex, setOpenIndex] = useState(0);

  return (
    <section
      id="faq"
      className="relative bg-[#04070b] text-white py-24 sm:py-32 px-4 sm:px-6 lg:px-8 border-t border-white/10"
    >
      <div className="max-w-[1160px] mx-auto grid lg:grid-cols-12 gap-12 lg:gap-16 items-start">
        <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-28">
          <div className="cv-mono text-[11px] tracking-[0.14em] uppercase text-[#38bdf8]">
            FAQ
          </div>
          <h2 className="cv-display text-[clamp(36px,4.2vw,54px)] font-medium leading-[1.06] tracking-[-0.035em] text-white">
            Frequently Asked Questions.
          </h2>
          <p className="text-[14.5px] leading-[1.6] text-[#94a3b8]">
            Clear answers about inclusive communication, AI assistance, live collaboration,
            rewind, and Smart Meeting Locker.
          </p>
        </div>

        <div className="lg:col-span-8 border-t border-white/12">
          {FAQS.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div key={item.q} className="border-b border-white/12">
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? -1 : idx)}
                  aria-expanded={isOpen}
                  className="w-full py-6 sm:py-7 flex items-center justify-between gap-6 text-left cursor-pointer group"
                >
                  <span className="cv-display text-[19px] sm:text-[22px] font-medium tracking-[-0.02em] text-white group-hover:text-[#7dd3fc] transition-colors">
                    {item.q}
                  </span>
                  <span
                    className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 transition-all duration-300 ${
                      isOpen
                        ? "border-[#38bdf8] bg-[#38bdf8]/15 text-[#7dd3fc] rotate-45"
                        : "border-white/25 text-white/80 group-hover:border-white/55"
                    }`}
                  >
                    <LuPlus className="w-4 h-4" />
                  </span>
                </button>

                <div
                  className={`grid transition-all duration-300 ease-out ${
                    isOpen ? "grid-rows-[1fr] opacity-100 pb-7" : "grid-rows-[0fr] opacity-0"
                  }`}
                >
                  <div className="overflow-hidden">
                    <p className="text-[15px] leading-[1.7] text-[#94a3b8] pr-10">{item.a}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
