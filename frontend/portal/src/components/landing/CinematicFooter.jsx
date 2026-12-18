import { Link } from "react-router-dom";
import { ConnectVeeEmblem } from "./CinematicNavbar";
import { useAuth } from "../../context/AuthContext";

const FOOTER_LINKS = [
  { label: "About", href: "#about" },
  { label: "Features", href: "#features" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "FAQ", href: "#faq" },
  { label: "Contact", href: "#contact" },
];

export default function CinematicFooter({ onAnchorClick, onOpenContact }) {
  const { currentUser } = useAuth();

  return (
    <footer id="contact" className="relative bg-[#04070b] text-[#94a3b8] border-t border-white/10 pt-14 pb-10 px-4 sm:px-6 lg:px-8">
      <span id="feedback" className="sr-only" aria-hidden="true" />
      <div className="max-w-[1180px] mx-auto space-y-12">
        <div className="flex flex-col md:flex-row justify-between items-start gap-10">
          {/* Brand Logo + Short Description */}
          <div className="max-w-sm space-y-4">
            <a
              href="#hero"
              onClick={(e) => onAnchorClick?.(e, "#hero")}
              className="inline-block no-underline"
              aria-label="Back to top"
            >
              <ConnectVeeEmblem darkSurface size={30} />
            </a>
            <p className="text-[13.5px] leading-[1.65] text-[#94a3b8]">
              An inclusive meeting platform uniting real-time speech and sign interaction,
              quiet AI assistance, live collaboration, rewind, and Smart Meeting Locker.
            </p>
          </div>

          {/* Product Navigation & Portal Access (Zero Social Media Links or Icons) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-10 sm:gap-14">
            <div className="space-y-3">
              <div className="cv-mono text-[10.5px] tracking-[0.14em] uppercase text-white/55">
                PRODUCT
              </div>
              <ul className="space-y-2.5 text-[13.5px] list-none p-0 m-0">
                {FOOTER_LINKS.map((item) => (
                  <li key={item.href}>
                    {item.href === "#contact" ? (
                      <button
                        type="button"
                        onClick={() => onOpenContact?.()}
                        className="text-[#cbd5e1] hover:text-[#7dd3fc] transition-colors bg-transparent border-0 p-0 text-[13.5px] cursor-pointer"
                      >
                        {item.label}
                      </button>
                    ) : (
                      <a
                        href={item.href}
                        onClick={(e) => onAnchorClick?.(e, item.href)}
                        className="text-[#cbd5e1] hover:text-[#7dd3fc] transition-colors no-underline"
                      >
                        {item.label}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              <div className="cv-mono text-[10.5px] tracking-[0.14em] uppercase text-white/55">
                PLATFORM
              </div>
              <ul className="space-y-2.5 text-[13.5px] list-none p-0 m-0">
                <li>
                  <a
                    href="#platform"
                    onClick={(e) => onAnchorClick?.(e, "#platform")}
                    className="text-[#cbd5e1] hover:text-[#7dd3fc] transition-colors no-underline"
                  >
                    Four Layers
                  </a>
                </li>
                <li>
                  <Link
                    to={currentUser ? "/dashboard" : "/signin"}
                    className="text-[#cbd5e1] hover:text-[#7dd3fc] transition-colors no-underline"
                  >
                    {currentUser ? "Dashboard" : "Sign In"}
                  </Link>
                </li>
                <li>
                  <Link
                    to={currentUser ? "/dashboard" : "/signup"}
                    className="text-[#cbd5e1] hover:text-[#7dd3fc] transition-colors no-underline"
                  >
                    {currentUser ? "Open Workspace" : "Get Started"}
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="pt-7 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/45">
          <span>&copy; {new Date().getFullYear()} ConnectVee. All rights reserved.</span>
          <span className="text-white/55">Developed by the ConnectVee Team</span>
          <a
            href="#hero"
            onClick={(e) => onAnchorClick?.(e, "#hero")}
            className="cv-mono text-[10.5px] tracking-[0.1em] uppercase text-white/60 hover:text-[#7dd3fc] transition-colors no-underline"
          >
            Back to top &uarr;
          </a>
        </div>
      </div>
    </footer>
  );
}
