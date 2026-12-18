import { FaLinkedinIn, FaGithub } from "react-icons/fa";
import { useTheme } from "../../context/ThemeContext";

const TEAM_MEMBERS = [
  {
    id: "01",
    isLead: true,
    name: "Sanjay Dharmireddi",
    role: "Team Lead & AI/ML Developer",
    description:
      "Led project development, built Speech-to-Sign functionality, and managed overall architecture and system integration.",
    linkedin: "https://www.linkedin.com/in/sanjay-dharmireddi-33b648348",
    github: "https://github.com/Sanjuu887",
  },
  {
    id: "02",
    isLead: false,
    name: "Hariprasad Tankala",
    role: "Sign Language Recognition Developer",
    description:
      "Developed Sign-to-Speech functionality, including gesture recognition and processing.",
    linkedin: "https://in.linkedin.com/in/hariprasad-tankala-78917635b",
    github: "https://github.com/Hariprasad1604",
  },
  {
    id: "03",
    isLead: false,
    name: "Nitish Naidu Chodagiri",
    role: "Integration & Authentication Developer",
    description:
      "Integrated Speech-to-Sign and Sign-to-Speech workflows and implemented authentication.",
    linkedin: "https://www.linkedin.com/in/nithish-naidu-81136735b",
    github: "https://github.com/nithishnaidu918",
  },
  {
    id: "04",
    isLead: false,
    name: "Khadeer Sajid Mohammad",
    role: "Frontend Developer",
    description:
      "Built the main application interface and Inclusive Mode frontend, focusing on usability and responsive design.",
    linkedin: "https://www.linkedin.com/in/khadeer-mohammad/",
    github: "https://github.com/khadeermohammad-dev",
  },
  {
    id: "05",
    isLead: false,
    name: "Sowjanya Vangala",
    role: "AI Features Developer",
    description:
      "Developed the AI Meeting Assistant, Smart Meeting Locker, meeting summaries, and transcripts.",
    linkedin: "https://www.linkedin.com/in/sowjanya-vangala-85a0512a7",
    github: "https://github.com/vangalasowjanya006-bit",
  },
  {
    id: "06",
    isLead: false,
    name: "Madhabathula Mahalakshmi",
    role: "Meeting Platform Developer",
    description:
      "Worked on WebRTC-based meetings, meeting creation, joining, and collaboration features.",
    linkedin: "https://www.linkedin.com/in/madhabathula-j-s-s-venkata-mahalakshmi-89228233b/",
    github: "https://github.com/madhabathulamahalakshmi",
  },
];

function MemberSocialLinks({ name, linkedin, github, accentHex }) {
  return (
    <div className="flex items-center gap-2">
      <a
        href={linkedin}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${name} on LinkedIn`}
        className="w-8 h-8 rounded-full border border-white/14 bg-white/[0.04] flex items-center justify-center text-[#94a3b8] hover:text-[#7dd3fc] hover:border-[#7dd3fc]/60 hover:bg-[#38bdf8]/15 hover:shadow-[0_0_14px_rgba(56,189,248,0.28)] transition-all duration-200 hover:-translate-y-0.5"
        style={{ "--hover-accent": accentHex }}
      >
        <FaLinkedinIn className="w-3.5 h-3.5" />
      </a>
      <a
        href={github}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${name} on GitHub`}
        className="w-8 h-8 rounded-full border border-white/14 bg-white/[0.04] flex items-center justify-center text-[#94a3b8] hover:text-white hover:border-white/55 hover:bg-white/[0.12] hover:shadow-[0_0_14px_rgba(255,255,255,0.16)] transition-all duration-200 hover:-translate-y-0.5"
      >
        <FaGithub className="w-3.5 h-3.5" />
      </a>
    </div>
  );
}

export default function DevelopedBySection() {
  const { theme } = useTheme();
  const isLight = theme === "light";
  const accentColor = isLight ? "#6ce5ff" : "#38bdf8";

  return (
    <section
      id="developed-by"
      className="relative bg-[#04070b] text-white py-20 sm:py-28 px-4 sm:px-6 lg:px-8 border-t border-white/10"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-64 opacity-55"
        style={{
          background: isLight
            ? "radial-gradient(48% 80% at 50% 0%, rgba(108, 229, 255, 0.11) 0%, rgba(4, 7, 11, 0) 80%)"
            : "radial-gradient(48% 80% at 50% 0%, rgba(56, 189, 248, 0.1) 0%, rgba(4, 7, 11, 0) 80%)",
        }}
      />

      <div className="relative z-10 max-w-[1160px] mx-auto space-y-12">
        {/* Centered Header */}
        <div className="text-center space-y-2.5">
          <h2
            className="cv-mono text-[11px] font-semibold tracking-[0.18em] uppercase"
            style={{ color: accentColor }}
          >
            DEVELOPED BY
          </h2>
          <p className="cv-display text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-white">
            The team behind ConnectVee.
          </p>
        </div>

        {/* All Six Members — Clean Equal-Size 3x2 Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
          {TEAM_MEMBERS.map((member) => (
            <article
              key={member.id}
              className={`group h-full rounded-2xl border p-6 flex flex-col justify-between gap-5 transition-all duration-300 hover:-translate-y-1 ${
                member.isLead
                  ? "border-[#38bdf8]/45 bg-gradient-to-b from-[#0e1a2b] to-[#070c14] shadow-[0_20px_44px_-18px_rgba(0,0,0,0.92),0_0_28px_-14px_rgba(56,189,248,0.34),inset_0_1px_0_rgba(125,211,252,0.22)] hover:border-[#7dd3fc]/70 hover:shadow-[0_22px_50px_-16px_rgba(0,0,0,0.95),0_0_38px_-12px_rgba(56,189,248,0.42)]"
                  : "border-white/10 bg-gradient-to-b from-[#0b121d] to-[#060a10] shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] hover:border-[#7dd3fc]/45 hover:shadow-[0_18px_38px_-16px_rgba(56,189,248,0.28)]"
              }`}
            >
              <div className="min-w-0 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className="cv-mono text-[10px] tracking-[0.14em] shrink-0"
                    style={{ color: accentColor }}
                  >
                    {member.id}
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-full border cv-mono text-[9.5px] font-medium tracking-[0.05em] uppercase leading-tight ${
                      member.isLead
                        ? "bg-[#38bdf8]/16 border-[#7dd3fc]/45 text-[#7dd3fc] font-semibold"
                        : "bg-white/[0.04] border-white/10 text-[#94a3b8] group-hover:border-[#7dd3fc]/30 group-hover:text-[#bae6fd] transition-colors"
                    }`}
                  >
                    {member.role}
                  </span>
                </div>

                <h3 className="cv-display text-[19px] font-medium tracking-[-0.015em] text-white leading-snug group-hover:text-[#e0f2fe] transition-colors break-words">
                  {member.name}
                </h3>

                <p
                  className={`text-[13px] leading-[1.62] ${
                    member.isLead ? "text-[#cbd5e1]" : "text-[#94a3b8]"
                  }`}
                >
                  {member.description}
                </p>
              </div>

              <div className="pt-3.5 border-t border-white/8 flex items-center justify-between gap-2">
                <span className="cv-mono text-[10px] tracking-[0.08em] uppercase text-white/35">
                  {member.isLead ? "Project Lead" : "ConnectVee Core"}
                </span>
                <MemberSocialLinks
                  name={member.name}
                  linkedin={member.linkedin}
                  github={member.github}
                  accentHex={accentColor}
                />
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
