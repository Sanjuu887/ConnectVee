import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LuArrowUpRight, LuMenu, LuMoon, LuSun, LuX } from "react-icons/lu";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { hasStoredAdminSession } from "../../utils/adminAuth";

const NAV_ITEMS = [
  { label: "ABOUT", href: "#about" },
  { label: "FEATURES", href: "#features" },
  { label: "HOW IT WORKS", href: "#how-it-works" },
  { label: "PLATFORM", href: "#platform" },
  { label: "FAQ", href: "#faq" },
  { label: "TEAM MEMBERS", href: "#developed-by" },
];

export function ConnectVeeEmblem({ darkSurface = false, size = 32 }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center rounded-full border transition-colors duration-300 shrink-0 ${
          darkSurface
            ? "bg-[#0f1722] border-[#7dd3fc]/40 text-[#7dd3fc]"
            : "bg-[#0a0f14] border-white/25 text-[#6ce5ff]"
        }`}
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="w-[56%] h-[56%]">
          <circle cx="9.2" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.9" />
          <circle cx="14.8" cy="12" r="4.5" stroke="#ffffff" strokeOpacity="0.88" strokeWidth="1.9" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" />
        </svg>
      </span>
      <span
        className={`cv-display text-[17px] font-semibold tracking-[-0.03em] transition-colors duration-300 ${
          darkSurface ? "text-white" : "text-[#0a0f14]"
        }`}
      >
        ConnectVee
      </span>
    </span>
  );
}

export default function CinematicNavbar({ onAnchorClick }) {
  const { theme, toggleTheme } = useTheme();
  const { currentUser } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [overDarkSection, setOverDarkSection] = useState(false);
  const isVerifiedUser = Boolean(currentUser?.emailVerified);
  const isAdminLoggedIn = hasStoredAdminSession();
  const brandHref = isAdminLoggedIn ? "/admin" : isVerifiedUser ? "/dashboard" : "#hero";

  const isDarkSurface = theme === "dark" || overDarkSection;

  useEffect(() => {
    const checkSurface = () => {
      const darkStart = document.getElementById("platform");
      if (!darkStart) return;
      const rect = darkStart.getBoundingClientRect();
      setOverDarkSection(rect.top <= 90);
    };

    checkSurface();
    window.addEventListener("scroll", checkSurface, { passive: true });
    window.addEventListener("resize", checkSurface, { passive: true });
    return () => {
      window.removeEventListener("scroll", checkSurface);
      window.removeEventListener("resize", checkSurface);
    };
  }, []);

  const handleLinkClick = (e, href) => {
    setMobileOpen(false);
    if (onAnchorClick) {
      onAnchorClick(e, href);
    }
  };

  return (
    <header className="cv-nav-shell">
      <div className={`cv-nav-pill ${isDarkSurface ? "is-dark-surface" : ""}`}>
        {/* LEFT: ConnectVee logo mark + wordmark */}
        {isAdminLoggedIn || isVerifiedUser ? (
          <Link
            to={brandHref}
            className="shrink-0 no-underline focus:outline-none"
            aria-label={isAdminLoggedIn ? "ConnectVee Admin Dashboard" : "ConnectVee Dashboard"}
          >
            <ConnectVeeEmblem darkSurface={isDarkSurface} size={32} />
          </Link>
        ) : (
          <a
            href="#hero"
            onClick={(e) => handleLinkClick(e, "#hero")}
            className="shrink-0 no-underline focus:outline-none"
            aria-label="ConnectVee Home"
          >
            <ConnectVeeEmblem darkSurface={isDarkSurface} size={32} />
          </a>
        )}

        {/* CENTER: Navigation Links */}
        <nav aria-label="Primary" className="hidden lg:flex items-center gap-5 xl:gap-6">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={(e) => handleLinkClick(e, item.href)}
              className="cv-nav-link"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* RIGHT: Theme Toggle + Secondary SIGN UP + Primary SIGN IN CTA */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            title={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            className={`inline-flex items-center justify-center w-9 h-9 rounded-full border transition-colors cursor-pointer ${
              isDarkSurface
                ? "border-white/18 bg-white/[0.06] text-white/85 hover:text-[#7dd3fc] hover:border-[#7dd3fc]/45"
                : "border-[#0a0f14]/14 bg-white/75 text-[#0a0f14]/80 hover:text-[#0a0f14] hover:bg-white"
            }`}
          >
            {theme === "light" ? <LuMoon className="w-4 h-4" /> : <LuSun className="w-4 h-4" />}
          </button>

          {!isVerifiedUser && !isAdminLoggedIn && (
            <Link to="/signup" className="hidden sm:inline-block cv-nav-link px-2.5">
              SIGN UP
            </Link>
          )}

          <Link
            to={isAdminLoggedIn ? "/admin" : isVerifiedUser ? "/dashboard" : "/signin"}
            className="cv-cta-pill"
          >
            <span>{isAdminLoggedIn ? "ADMIN" : isVerifiedUser ? "DASHBOARD" : "SIGN IN"}</span>
            <span className="cv-cta-badge" aria-hidden="true">
              <LuArrowUpRight className="w-3.5 h-3.5" strokeWidth={2.4} />
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className={`lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-full border transition-colors cursor-pointer ${
              isDarkSurface
                ? "border-white/20 bg-white/10 text-white"
                : "border-[#0a0f14]/15 bg-white/75 text-[#0a0f14]"
            }`}
          >
            {mobileOpen ? <LuX className="w-4 h-4" /> : <LuMenu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Floating Glass Drawer */}
      {mobileOpen && (
        <div
          className={`lg:hidden pointer-events-auto mt-2.5 w-full max-w-[1180px] rounded-3xl p-4 backdrop-blur-2xl border shadow-2xl transition-all ${
            isDarkSurface
              ? "bg-[#080d14]/92 border-[#7dd3fc]/20 text-white"
              : "bg-[#eef2f6]/92 border-white/80 text-[#0a0f14]"
          }`}
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => handleLinkClick(e, item.href)}
                className={`cv-mono text-xs tracking-[0.06em] uppercase px-4 py-3 rounded-2xl no-underline transition-colors ${
                  isDarkSurface
                    ? "text-white/85 hover:bg-white/10 hover:text-[#7dd3fc]"
                    : "text-[#0a0f14]/85 hover:bg-white/75"
                }`}
              >
                {item.label}
              </a>
            ))}
            {!isVerifiedUser && (
              <Link
                to="/signup"
                onClick={() => setMobileOpen(false)}
                className={`cv-mono text-xs tracking-[0.06em] uppercase px-4 py-3 rounded-2xl no-underline transition-colors ${
                  isDarkSurface
                    ? "text-white/85 hover:bg-white/10 hover:text-[#7dd3fc]"
                    : "text-[#0a0f14]/85 hover:bg-white/75"
                }`}
              >
                SIGN UP
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
