import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  LuBookmark,
  LuCaptions,
  LuCheck,
  LuFileText,
  LuLink2,
  LuLock,
  LuMessageSquare,
  LuMic,
  LuShieldCheck,
  LuSparkles,
  LuUsers,
  LuVideo,
} from "react-icons/lu";
import { useTheme } from "../../context/ThemeContext";

gsap.registerPlugin(ScrollTrigger);

function ConnectStageVisual() {
  return (
    <div className="h-full w-full flex flex-col justify-between p-5 sm:p-6 bg-gradient-to-br from-[#0b1320] via-[#070c14] to-[#04070b] text-white">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-white/10">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#6ce5ff] shadow-[0_0_10px_#6ce5ff]" />
          <span className="cv-mono text-[10.5px] tracking-[0.08em] uppercase text-[#7dd3fc]">
            Lobby · Verified Room Admission
          </span>
        </div>
        <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/12 cv-mono text-[9.5px] text-white/80">
          ROOM #CV-408
        </span>
      </div>

      <div className="space-y-2.5 my-auto py-3">
        <div className="rounded-2xl bg-white/[0.04] border border-[#7dd3fc]/25 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#38bdf8]/20 border border-[#7dd3fc]/40 flex items-center justify-center cv-mono text-xs font-semibold text-[#7dd3fc]">
              ML
            </div>
            <div>
              <div className="text-[13px] font-medium text-white">Maya Lin · Host</div>
              <div className="cv-mono text-[9.5px] text-[#94a3b8]">Firebase ID Verified · WebRTC Ready</div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/30 cv-mono text-[9px] uppercase text-emerald-300">
            <LuCheck className="w-3 h-3" /> Connected
          </span>
        </div>

        <div className="rounded-2xl bg-white/[0.035] border border-white/10 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-white/[0.08] border border-white/15 flex items-center justify-center cv-mono text-xs font-semibold text-white">
              LP
            </div>
            <div>
              <div className="text-[13px] font-medium text-white">Liam Patel · Participant</div>
              <div className="cv-mono text-[9.5px] text-[#7dd3fc]">Inclusive Mode Pre-Enabled</div>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[#38bdf8]/15 border border-[#7dd3fc]/30 cv-mono text-[9px] uppercase text-[#7dd3fc]">
            Joining
          </span>
        </div>

        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-white/[0.06] border border-white/12 flex items-center justify-center cv-mono text-xs font-semibold text-white/80">
              PN
            </div>
            <div>
              <div className="text-[13px] font-medium text-white">Priya Nair · Collaborator</div>
              <div className="cv-mono text-[9.5px] text-[#94a3b8]">Admitted via Host Room Invite</div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 cv-mono text-[9.5px] uppercase text-[#94a3b8]">
            <LuUsers className="w-3.5 h-3.5 text-[#38bdf8]" /> Synced
          </span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/10">
        <div className="rounded-xl bg-white/[0.04] border border-white/8 px-3 py-2 flex items-center gap-2">
          <LuVideo className="w-3.5 h-3.5 text-[#6ce5ff]" />
          <span className="cv-mono text-[9px] uppercase text-white/85">HD Video</span>
        </div>
        <div className="rounded-xl bg-white/[0.04] border border-white/8 px-3 py-2 flex items-center gap-2">
          <LuMic className="w-3.5 h-3.5 text-[#6ce5ff]" />
          <span className="cv-mono text-[9px] uppercase text-white/85">Clear Audio</span>
        </div>
        <div className="rounded-xl bg-white/[0.04] border border-white/8 px-3 py-2 flex items-center gap-2">
          <LuLock className="w-3.5 h-3.5 text-[#6ce5ff]" />
          <span className="cv-mono text-[9px] uppercase text-white/85">Room Auth</span>
        </div>
      </div>
    </div>
  );
}

function CommunicateStageVisual() {
  return (
    <div className="relative h-full w-full flex flex-col justify-between p-5 sm:p-6 bg-[#060b12] text-white overflow-hidden">
      <img
        src="/media/studio-avatar.jpg"
        alt="ConnectVee real-time speech and sign communication stage"
        loading="lazy"
        className="absolute inset-0 w-full h-full object-cover object-center opacity-75"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#04070b] via-[#04070b]/45 to-[#04070b]/65"
      />

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#04070b]/85 backdrop-blur-md border border-[#7dd3fc]/35 cv-mono text-[9.5px] uppercase tracking-[0.08em] text-[#7dd3fc]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#6ce5ff]" />
          Speech ↔ Sign Avatar Active
        </span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#04070b]/85 backdrop-blur-md border border-white/15 cv-mono text-[9.5px] uppercase tracking-[0.08em] text-white/90">
          <LuFileText className="w-3 h-3 text-[#6ce5ff]" />
          Live Doc Co-Editing
        </span>
      </div>

      <div className="relative z-10 space-y-2.5">
        <div className="rounded-2xl bg-[#04070b]/88 backdrop-blur-md border border-[#7dd3fc]/25 p-3.5 space-y-1">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 cv-mono text-[9.5px] uppercase tracking-[0.08em] text-[#38bdf8]">
              <LuSparkles className="w-3.5 h-3.5" />
              Quiet AI Assistant
            </span>
            <span className="cv-mono text-[9px] uppercase text-[#94a3b8]">Private Context</span>
          </div>
          <p className="text-[12px] text-white/90 leading-snug">
            Recap: Maya confirmed live captioning &amp; shared spec review for this sprint.
          </p>
        </div>

        <div className="rounded-2xl bg-[#04070b]/90 backdrop-blur-md border border-white/12 p-3.5 space-y-1">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 cv-mono text-[9.5px] uppercase tracking-[0.08em] text-[#6ce5ff]">
              <LuCaptions className="w-3.5 h-3.5" />
              Live Attributed Captions
            </span>
            <span className="cv-mono text-[9px] uppercase text-white/60">2-Way Sync</span>
          </div>
          <p className="text-[12.5px] text-white leading-snug">
            &ldquo;Everyone can follow via voice, sign avatar, or shared notes simultaneously.&rdquo;
          </p>
        </div>
      </div>
    </div>
  );
}

function RememberStageVisual() {
  return (
    <div className="h-full w-full flex flex-col justify-between p-5 sm:p-6 bg-gradient-to-br from-[#0b1320] via-[#070c14] to-[#04070b] text-white">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <LuShieldCheck className="w-4 h-4 text-[#38bdf8]" />
          <span className="cv-mono text-[10.5px] tracking-[0.08em] uppercase text-white/90">
            Smart Meeting Locker · Session Archive
          </span>
        </div>
        <span className="px-2.5 py-0.5 rounded-full bg-[#38bdf8]/15 border border-[#7dd3fc]/30 cv-mono text-[9px] uppercase text-[#7dd3fc]">
          Encrypted Vault
        </span>
      </div>

      <div className="relative rounded-2xl overflow-hidden border border-white/12 h-[145px] my-2">
        <img
          src="/media/studio-rewind-frame.jpg"
          alt="Saved ConnectVee meeting recording playback preview"
          loading="lazy"
          className="w-full h-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#04070b] via-transparent to-[#04070b]/40"
        />
        <div className="absolute inset-x-3 bottom-2.5 space-y-1.5">
          <div className="flex items-center justify-between cv-mono text-[9.5px] uppercase">
            <span className="text-[#7dd3fc]">Product Design Sync · 42:18</span>
            <span className="text-white/85">Playback Ready</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/20 overflow-hidden">
            <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-[#38bdf8] to-[#7dd3fc]" />
          </div>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-2.5">
        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5">
          <div className="cv-mono text-[9.5px] uppercase tracking-[0.08em] text-[#38bdf8]">
            Saved Transcript
          </div>
          <p className="text-[11px] leading-snug text-[#cbd5e1]">
            <span className="cv-mono text-[9.5px] text-[#7dd3fc] mr-1">04:12</span>
            Maya: Accessibility targets locked for release.
          </p>
        </div>
        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5">
          <div className="cv-mono text-[9.5px] uppercase tracking-[0.08em] text-[#7dd3fc]">
            AI Summary
          </div>
          <p className="text-[11px] leading-snug text-[#cbd5e1]">
            Key decisions &amp; action items indexed for search and export.
          </p>
        </div>
      </div>

      <div className="pt-2.5 border-t border-white/10 flex items-center justify-between cv-mono text-[9.5px] uppercase">
        <span className="text-[#94a3b8]">Export .TXT / .MD · Searchable</span>
        <span className="text-[#6ce5ff]">UID Share Control</span>
      </div>
    </div>
  );
}

const STAGES = [
  {
    num: "01",
    label: "CONNECT",
    title: "Create or join a meeting.",
    description:
      "Launch an authenticated room from your dashboard or join a scheduled invite link with your preferred accessibility settings ready from the lobby.",
    icon: LuLink2,
    renderVisual: () => <ConnectStageVisual />,
  },
  {
    num: "02",
    label: "COMMUNICATE",
    title: "Interact through inclusive communication, AI assistance and real-time collaboration.",
    description:
      "Bridge voice and sign language in real time, query the quiet AI assistant for context, co-edit shared documents, and rewind consented discussions independently.",
    icon: LuMessageSquare,
    renderVisual: () => <CommunicateStageVisual />,
  },
  {
    num: "03",
    label: "REMEMBER",
    title: "Save, search and revisit important meeting discussions.",
    description:
      "Preserve consented recordings, full transcripts, and AI-generated summaries inside your personal Smart Meeting Locker with controlled sharing.",
    icon: LuBookmark,
    renderVisual: () => <RememberStageVisual />,
  },
];

const smoothstep = (t) => t * t * (3 - 2 * t);

function mapScrollToStagePos(progress) {
  const p = Math.max(0, Math.min(1, progress));
  // Dwell gently on each stage, separated by wide smoothstep crossfades
  if (p <= 0.1) return 0;
  if (p < 0.42) return smoothstep((p - 0.1) / 0.32);
  if (p <= 0.58) return 1;
  if (p < 0.9) return 1 + smoothstep((p - 0.58) / 0.32);
  return 2;
}

export default function HowItWorksSection() {
  const outerRef = useRef(null);
  const cardRefs = useRef([]);
  const visualRefs = useRef([]);
  const progressFillRef = useRef(null);
  const targetPosRef = useRef(0);
  const currentPosRef = useRef(0);
  const rafRef = useRef(0);
  const [active, setActive] = useState(0);
  const [isDesktopPin, setIsDesktopPin] = useState(true);
  const { isDark } = useTheme();

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setIsDesktopPin(mq.matches && !reduced.matches);
    sync();
    mq.addEventListener("change", sync);
    reduced.addEventListener("change", sync);
    return () => {
      mq.removeEventListener("change", sync);
      reduced.removeEventListener("change", sync);
    };
  }, []);

  useEffect(() => {
    const clearInlineStyles = () => {
      cardRefs.current.forEach((card) => {
        if (!card) return;
        card.style.opacity = "";
        card.style.transform = "";
      });
      visualRefs.current.forEach((visual) => {
        if (!visual) return;
        visual.style.opacity = "";
        visual.style.transform = "";
        visual.style.zIndex = "";
        visual.style.pointerEvents = "";
      });
      if (progressFillRef.current) {
        progressFillRef.current.style.transform = "";
      }
    };

    if (!isDesktopPin || !outerRef.current) {
      clearInlineStyles();
      return;
    }

    const applyStagePos = (pos) => {
      const clamped = Math.max(0, Math.min(2, pos));
      const nearest = Math.round(clamped);
      setActive((prev) => (prev !== nearest ? nearest : prev));

      cardRefs.current.forEach((card, idx) => {
        if (!card) return;
        const weight = Math.max(0, 1 - Math.abs(clamped - idx));
        const eased = smoothstep(weight);
        card.style.opacity = (0.58 + 0.42 * eased).toFixed(3);
        card.style.transform = `translate3d(${(eased * 4).toFixed(2)}px, 0, 0)`;
      });

      visualRefs.current.forEach((visual, idx) => {
        if (!visual) return;
        const dist = clamped - idx;
        const absDist = Math.abs(dist);
        const blend = Math.max(0, 1 - absDist);
        const opacity = blend <= 0 ? 0 : Math.pow(Math.sin(blend * Math.PI * 0.5), 1.12);
        const translateY = dist * -18;
        const scale = 1 - absDist * 0.022;

        visual.style.opacity = opacity.toFixed(3);
        visual.style.transform = `translate3d(0, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
        visual.style.zIndex = idx === nearest ? "10" : absDist < 1 ? "5" : "0";
        visual.style.pointerEvents = absDist < 0.45 ? "auto" : "none";
      });

      if (progressFillRef.current) {
        progressFillRef.current.style.transform = `scaleX(${(clamped / 2).toFixed(4)})`;
      }
    };

    const tick = () => {
      const delta = targetPosRef.current - currentPosRef.current;
      if (Math.abs(delta) < 0.0012) {
        currentPosRef.current = targetPosRef.current;
        applyStagePos(currentPosRef.current);
        rafRef.current = 0;
        return;
      }
      currentPosRef.current += delta * 0.15;
      applyStagePos(currentPosRef.current);
      rafRef.current = requestAnimationFrame(tick);
    };

    const scheduleTick = () => {
      if (!rafRef.current) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    const ctx = gsap.context(() => {
      const st = ScrollTrigger.create({
        trigger: outerRef.current,
        start: "top top",
        end: "bottom bottom",
        scrub: true,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          targetPosRef.current = mapScrollToStagePos(self.progress);
          scheduleTick();
        },
      });

      const initialPos = mapScrollToStagePos(st.progress || 0);
      targetPosRef.current = initialPos;
      currentPosRef.current = initialPos;
      applyStagePos(initialPos);
    }, outerRef);

    ScrollTrigger.refresh();
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      ctx.revert();
      clearInlineStyles();
    };
  }, [isDesktopPin]);

  const handleStageSelect = (idx) => {
    if (isDesktopPin && outerRef.current) {
      const rect = outerRef.current.getBoundingClientRect();
      const docTop = window.scrollY + rect.top;
      const scrollable = Math.max(1, outerRef.current.offsetHeight - window.innerHeight);
      const targetProgress = idx === 0 ? 0.05 : idx === 1 ? 0.5 : 0.95;
      const targetY = docTop + targetProgress * scrollable;
      window.dispatchEvent(new CustomEvent("cv-lenis-scroll-to", { detail: { top: targetY, duration: 0.9 } }));
    } else {
      setActive(idx);
    }
  };

  const renderContent = () => (
    <div className="max-w-[1220px] w-full mx-auto grid lg:grid-cols-12 gap-10 lg:gap-14 items-center">
      {/* Left: Synchronized Story Steps */}
      <div className="lg:col-span-6 space-y-6">
        <div>
          <div
            className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border cv-mono text-[11px] font-medium tracking-[0.08em] uppercase mb-4 transition-colors ${
              isDark
                ? "bg-white/[0.05] border-white/12 text-[#7dd3fc]"
                : "bg-white/80 border-[#0a0f14]/10 text-[#0a0f14]/80"
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8]" />
            <span>HOW IT WORKS</span>
          </div>
          <h2
            className={`cv-display text-[clamp(32px,4vw,48px)] font-medium leading-[1.08] tracking-[-0.035em] mb-3 ${
              isDark ? "text-white" : "text-[#0a0f14]"
            }`}
          >
            From First Join to Lasting Meeting Memory.
          </h2>
          <p className={`text-[15px] leading-[1.58] ${isDark ? "text-[#94a3b8]" : "text-[#5a6572]"}`}>
            Three intentional stages designed so every participant can connect effortlessly,
            collaborate deeply, and retain everything that mattered.
          </p>
        </div>

        <div className="space-y-2.5">
          {STAGES.map((item, idx) => {
            const isActive = idx === active;
            const Icon = item.icon;
            return (
              <button
                key={item.num}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => handleStageSelect(idx)}
                className={`w-full text-left flex items-start gap-4 p-4 sm:p-5 rounded-[22px] border cursor-pointer ${
                  isDesktopPin
                    ? "transition-[background-color,border-color,box-shadow] duration-500 ease-out will-change-[transform,opacity]"
                    : "transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                } ${
                  isDark
                    ? isActive
                      ? `bg-[#0d1624] border-[#38bdf8]/45 shadow-[0_18px_40px_-16px_rgba(0,0,0,0.85),0_0_24px_-12px_rgba(56,189,248,0.28)] ${
                          isDesktopPin ? "" : "translate-x-1"
                        }`
                      : `bg-white/[0.025] border-white/8 hover:bg-white/[0.05] ${
                          isDesktopPin ? "" : "opacity-65 hover:opacity-95"
                        }`
                    : isActive
                      ? `bg-white/95 border-[#0a0f14]/15 shadow-[0_16px_38px_-14px_rgba(10,15,20,0.14)] ${
                          isDesktopPin ? "" : "translate-x-1"
                        }`
                      : `bg-white/40 border-transparent hover:bg-white/65 ${
                          isDesktopPin ? "" : "opacity-75 hover:opacity-100"
                        }`
                }`}
              >
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 transition-all duration-500 ${
                    isDark
                      ? isActive
                        ? "bg-[#38bdf8] text-[#04070b] shadow-[0_0_20px_rgba(56,189,248,0.35)]"
                        : "bg-white/[0.06] text-white/75 border border-white/12"
                      : isActive
                        ? "bg-[#0a0f14] text-[#6ce5ff] shadow-[0_8px_20px_rgba(10,15,20,0.22)]"
                        : "bg-white text-[#0a0f14]/70 border border-[#0a0f14]/10"
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="cv-mono text-[10.5px] font-semibold tracking-[0.12em] text-[#38bdf8]">
                    {item.num} — {item.label}
                  </div>
                  <h3
                    className={`cv-display text-[17.5px] sm:text-[18.5px] font-semibold tracking-[-0.02em] ${
                      isDark ? "text-white" : "text-[#0a0f14]"
                    }`}
                  >
                    {item.title}
                  </h3>
                  <p className={`text-[13px] leading-[1.52] ${isDark ? "text-[#94a3b8]" : "text-[#5a6572]"}`}>
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Clean Stage Progress Indicator */}
        <div className="pt-1 flex items-center justify-between gap-4">
          {isDesktopPin ? (
            <div
              className={`relative h-1 w-28 rounded-full overflow-hidden ${
                isDark ? "bg-white/12" : "bg-[#0a0f14]/12"
              }`}
            >
              <div
                ref={progressFillRef}
                className="h-full w-full origin-left rounded-full bg-[#38bdf8] will-change-transform"
                style={{ transform: "scaleX(0)" }}
              />
            </div>
          ) : (
            <div className="flex items-center gap-2">
              {STAGES.map((st, i) => (
                <span
                  key={st.num}
                  className={`h-1 rounded-full transition-all duration-500 ${
                    i === active
                      ? "w-8 bg-[#38bdf8]"
                      : isDark
                        ? "w-3 bg-white/20"
                        : "w-3 bg-[#0a0f14]/20"
                  }`}
                />
              ))}
            </div>
          )}
          <div
            className={`cv-mono text-[10.5px] tracking-[0.14em] ${
              isDark ? "text-[#94a3b8]" : "text-[#5a6572]"
            }`}
          >
            <span>0{active + 1}</span>
            <span className={isDark ? "text-white/25 mx-1" : "text-[#0a0f14]/25 mx-1"}>/</span>
            <span>03</span>
          </div>
        </div>
      </div>

      {/* Right: Synchronized Crossfading Visual Stage */}
      <div className="lg:col-span-6">
        <div
          className={`relative rounded-[32px] border bg-[#060b12] h-[470px] sm:h-[520px] overflow-hidden ${
            isDark
              ? "border-[#7dd3fc]/22 shadow-[0_30px_70px_-20px_rgba(0,0,0,0.9),0_0_38px_-14px_rgba(56,189,248,0.2)]"
              : "border-white/95 shadow-[0_28px_64px_-22px_rgba(10,15,20,0.32)]"
          }`}
        >
          {STAGES.map((stage, idx) => {
            const isActive = idx === active;
            const offsetClass = isDesktopPin
              ? ""
              : isActive
                ? "opacity-100 translate-y-0 scale-100 z-10"
                : idx < active
                  ? "opacity-0 -translate-y-4 scale-[0.985] pointer-events-none z-0"
                  : "opacity-0 translate-y-4 scale-[0.985] pointer-events-none z-0";
            return (
              <div
                key={stage.num}
                ref={(el) => {
                  visualRefs.current[idx] = el;
                }}
                aria-hidden={!isActive}
                className={`absolute inset-0 will-change-[transform,opacity] ${
                  isDesktopPin
                    ? ""
                    : `transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${offsetClass}`
                }`}
              >
                {stage.renderVisual()}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <section
        id="how-it-works"
        ref={outerRef}
        className={`relative border-t transition-colors duration-300 ${
          isDark
            ? "bg-[#080d14] text-white border-white/10"
            : "bg-[#dce3ea] text-[#0a0f14] border-[#0a0f14]/8"
        } ${isDesktopPin ? "h-[300vh]" : "py-20 sm:py-24 px-4 sm:px-6 lg:px-8"}`}
      >
        {isDesktopPin ? (
          <div className="sticky top-0 h-screen w-full flex items-center px-6 lg:px-8 pt-14">
            {renderContent()}
          </div>
        ) : (
          renderContent()
        )}
      </section>

      {/* Intentional Light-to-Dark Cinematic Transition (or seamless dark fade in Dark Theme) */}
      <div
        className={`cv-light-to-dark-bridge ${isDark ? "is-dark-theme" : ""}`}
        aria-hidden="true"
      />
    </>
  );
}
