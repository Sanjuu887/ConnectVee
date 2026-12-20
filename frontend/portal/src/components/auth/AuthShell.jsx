import { Link } from "react-router-dom";
import { LuMoon, LuSun, LuArrowLeft } from "react-icons/lu";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { hasStoredAdminSession } from "../../utils/adminAuth";
import { ConnectVeeEmblem } from "../landing/CinematicNavbar";
import AuthInfinity3D from "./AuthInfinity3D";
import "../../styles/auth.css";

export default function AuthShell({
  children,
  backLabel = "Back to Home",
  backTo = "/",
  flipMode = false,
  isFlipped = false,
  front = null,
  back = null,
}) {
  const { theme, toggleTheme } = useTheme();
  const { currentUser } = useAuth();
  const isLight = theme === "light";
  const logoTarget = hasStoredAdminSession()
    ? "/admin"
    : currentUser?.emailVerified
      ? "/dashboard"
      : "/";

  return (
    <div
      data-auth-theme={theme}
      className="cv-auth-shell min-h-screen lg:h-screen lg:overflow-hidden flex flex-col lg:flex-row transition-colors duration-300"
    >
      {/* LEFT PANEL (46% desktop): Immersive Interactive 3D ConnectVee Brand Experience */}
      <aside
        className="relative lg:w-[46%] xl:w-[48%] lg:h-full flex flex-col justify-between overflow-hidden border-b lg:border-b-0 lg:border-r border-[var(--auth-border)] px-6 py-5 sm:px-8 sm:py-6 lg:px-10 lg:py-8 xl:px-12 xl:py-10 transition-colors duration-300"
        style={{ backgroundColor: isLight ? "#e8edf2" : "#04070b" }}
      >
        {/* Crossfading Light/Dark Radial Backdrop */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ease-out ${
            isLight ? "opacity-100" : "opacity-0"
          }`}
          style={{
            background:
              "radial-gradient(78% 68% at 50% 42%, #f5f8fb 0%, #e8edf2 54%, #cfd8e3 100%)",
          }}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ease-out ${
            isLight ? "opacity-0" : "opacity-100"
          }`}
          style={{
            background:
              "radial-gradient(72% 60% at 50% 42%, rgba(16, 40, 68, 0.56) 0%, #080d14 55%, #04070b 100%)",
          }}
        />
        {/* Full-Width Unclipped CONNECTVEE Watermark Centered Behind Infinity Sculpture */}
        <div
          aria-hidden="true"
          className="hidden lg:flex pointer-events-none select-none absolute inset-x-4 top-[42%] -translate-y-1/2 items-center justify-center cv-auth-display text-[clamp(48px,6vw,84px)] font-semibold tracking-[-0.04em] leading-none whitespace-nowrap"
          style={{ color: "var(--auth-watermark)" }}
        >
          CONNECTVEE
        </div>

        {/* Concentric Architectural Orbital Wireframe Rings */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="hidden lg:block absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[460px] h-[460px] rounded-full"
            style={{ border: "1px solid var(--auth-ring)" }}
          />
          <div
            className="hidden lg:block absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[310px] h-[310px] rounded-full"
            style={{ border: "1px solid var(--auth-ring)" }}
          />
        </div>

        {/* Top Bar inside Brand Panel */}
        <div className="relative z-10 flex items-center justify-between gap-4 shrink-0">
          <Link to={logoTarget} className="w-fit no-underline">
            <ConnectVeeEmblem darkSurface={!isLight} size={30} />
          </Link>

          <div className="flex lg:hidden items-center gap-2">
            <Link
              to={backTo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--auth-border)] bg-[var(--auth-card-bg)] cv-auth-mono text-[10px] uppercase tracking-[0.06em] text-[var(--auth-muted)] no-underline"
            >
              <LuArrowLeft className="w-3 h-3" />
              <span>{backLabel}</span>
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${isLight ? "dark" : "light"} theme`}
              className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-[var(--auth-border)] bg-[var(--auth-card-bg)] text-[var(--auth-text)] cursor-pointer"
            >
              {isLight ? <LuMoon className="w-3.5 h-3.5" /> : <LuSun className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Centerpiece Interactive 3D ConnectVee Infinity Mark */}
        <div className="relative z-10 my-3 lg:my-auto flex items-center justify-center shrink-0">
          <div className="hidden lg:flex">
            <AuthInfinity3D isLight={isLight} compact={false} />
          </div>
          <div className="flex lg:hidden">
            <AuthInfinity3D isLight={isLight} compact />
          </div>
        </div>

        {/* Minimal Editorial Brand Messaging */}
        <div className="relative z-10 max-w-md mx-auto lg:mx-0 text-center lg:text-left space-y-1.5 shrink-0">
          <div className="cv-auth-mono text-[10px] font-semibold tracking-[0.16em] uppercase text-[var(--auth-cyan)]">
            CONNECTVEE
          </div>
          <h2 className="cv-auth-display text-[20px] sm:text-[24px] xl:text-[28px] font-medium tracking-[-0.03em] leading-[1.12] text-[var(--auth-text)]">
            Communicate Conversations Beyond Boundaries.
          </h2>
          <p className="text-[12.5px] sm:text-[13.5px] leading-[1.5] text-[var(--auth-muted)]">
            One connected meeting experience for inclusive communication, intelligent assistance
            and real-time collaboration.
          </p>
        </div>
      </aside>

      {/* RIGHT PANEL (54% desktop): Viewport-Fitted Glass Authentication Experience */}
      <main
        className="relative lg:w-[54%] xl:w-[52%] lg:h-full flex-1 flex flex-col justify-between px-5 sm:px-8 py-5 lg:py-6 lg:overflow-y-auto transition-colors duration-300"
        style={{ backgroundColor: isLight ? "#e3e9ef" : "#05080e", color: "var(--auth-text)" }}
      >
        {/* Desktop Top Utility Row */}
        <div className="hidden lg:flex items-center justify-between max-w-[490px] w-full mx-auto mb-3 shrink-0">
          <Link
            to={backTo}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[var(--auth-border)] bg-[var(--auth-surface-subtle)] cv-auth-mono text-[10px] uppercase tracking-[0.06em] text-[var(--auth-muted)] hover:text-[var(--auth-text)] hover:border-[var(--auth-cyan)] transition-colors no-underline"
          >
            <LuArrowLeft className="w-3.5 h-3.5" />
            <span>{backLabel}</span>
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${isLight ? "dark" : "light"} theme`}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[var(--auth-border)] bg-[var(--auth-surface-subtle)] cv-auth-mono text-[10px] uppercase tracking-[0.06em] text-[var(--auth-text)] hover:border-[var(--auth-cyan)] cursor-pointer transition-colors"
          >
            {isLight ? <LuMoon className="w-3.5 h-3.5" /> : <LuSun className="w-3.5 h-3.5" />}
            <span>{isLight ? "Dark" : "Light"}</span>
          </button>
        </div>

        {/* Centered Architectural Glass Form Container */}
        <div className="flex-1 flex items-center justify-center py-1">
          {flipMode ? (
            <div className="cv-auth-flip-scene w-full max-w-[490px]">
              <div className={`cv-auth-flip-card ${isFlipped ? "is-flipped" : ""}`}>
                <div
                  aria-hidden={isFlipped}
                  inert={isFlipped}
                  className={`cv-auth-glass-card cv-auth-flip-face cv-auth-flip-front rounded-[26px] p-5 sm:p-7 ${
                    isFlipped ? "is-inactive" : "is-active"
                  }`}
                >
                  {front}
                </div>
                <div
                  aria-hidden={!isFlipped}
                  inert={!isFlipped}
                  className={`cv-auth-glass-card cv-auth-flip-face cv-auth-flip-back rounded-[26px] p-5 sm:p-7 ${
                    isFlipped ? "is-active" : "is-inactive"
                  }`}
                >
                  {back}
                </div>
              </div>
            </div>
          ) : (
            <div className="cv-auth-glass-card w-full max-w-[490px] rounded-[26px] p-5 sm:p-7">
              {children}
            </div>
          )}
        </div>

        <div className="hidden lg:block max-w-[490px] w-full mx-auto pt-2 text-center shrink-0">
          <span className="cv-auth-mono text-[9.5px] tracking-[0.1em] uppercase text-[var(--auth-subtle)]">
            Verified Firebase Authentication · Room-Scoped Access
          </span>
        </div>
      </main>
    </div>
  );
}
