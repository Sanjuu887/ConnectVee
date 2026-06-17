import { useState, useEffect } from "react";

const Navbar = ({ onToggleSignMode }) => {
  const [isDark, setIsDark] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showLoading, setShowLoading] = useState(true);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 50);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    // Trigger expansion animation only after loading screen is dismissed
    if (!showLoading) {
      const timer = setTimeout(() => {
        setIsExpanded(true);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [showLoading]);

  useEffect(() => {
    // Auto-dismiss loading screen after 4 seconds
    const timer = setTimeout(() => {
      setShowLoading(false);
    }, 4000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <>
      {/* Loading Screen */}
      {showLoading && (
        <div
          className="fixed inset-0 z-[100] bg-black flex items-center justify-center"
          style={{
            animation: "fadeIn 0.3s ease-out",
          }}
        >
          <div className="text-center">
            <img
              src="/src/logo/connectveelogooriginal.png"
              alt="ConnectVee Logo"
              className="w-64 h-64 sm:w-80 sm:h-80 lg:w-96 lg:h-96 object-contain mx-auto"
              style={{
                filter: "drop-shadow(0 0 40px rgba(255, 255, 255, 0.4))",
                animation: "pulseShadow 2s ease-in-out infinite",
              }}
            />
            {/* Loading Progress Bar */}
            <div className="mt-12 w-64 sm:w-80 lg:w-96 mx-auto">
              <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-white rounded-full"
                  style={{
                    animation: "loadProgress 4s ease-out forwards",
                    boxShadow: "0 0 10px rgba(255, 255, 255, 0.5)",
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Navbar */}
      <nav
        className={`fixed top-4 left-1/2 -translate-x-1/2 rounded-full z-50 transition-all duration-300 ${
          scrolled
            ? "shadow-[0_8px_40px_rgba(0,0,0,0.5)]"
            : "shadow-[0_8px_30px_rgba(0,0,0,0.35)]"
        }`}
        style={{
          backgroundColor: scrolled
            ? "rgba(10, 10, 10, 0.75)"
            : "rgba(20, 20, 20, 0.55)",
          backdropFilter: scrolled ? "blur(16px)" : "blur(12px)",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          width: isExpanded ? "95%" : "60px",
          maxWidth: isExpanded ? "1280px" : "60px",
          transition:
            "width 1.2s cubic-bezier(0.16, 1, 0.3, 1), max-width 1.2s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.3s ease",
          overflow: "hidden",
        }}
      >
        <div className="px-6 sm:px-8 lg:px-10">
          <div className="flex items-center justify-between h-12 relative">
            <div
              className="flex-shrink-0 flex items-center gap-2.5 group cursor-pointer"
              style={{
                opacity: isExpanded ? 1 : 1,
                transition: "opacity 0.3s ease",
              }}
            >
              <img
                src="/src/logo/connectveelogooriginal.png"
                alt="ConnectVee Logo"
                className="h-8 w-auto object-contain"
                style={{
                  filter:
                    "drop-shadow(0 0 8px rgba(255, 255, 255, 0.3)) drop-shadow(0 4px 12px rgba(0, 0, 0, 0.6))",
                }}
              />
              <h1
                className="text-xl text-white transition-all duration-300 group-hover:bg-gradient-to-r group-hover:from-white group-hover:via-gray-300 group-hover:to-white group-hover:bg-clip-text group-hover:text-transparent group-hover:animate-gradient font-thin font-display whitespace-nowrap"
                style={{
                  opacity: isExpanded ? 1 : 0,
                  transition: "opacity 0.6s ease 0.8s",
                }}
              >
                ConnectVee
              </h1>
            </div>
            <div
              className="hidden md:flex space-x-10 absolute left-1/2 -translate-x-1/2"
              style={{
                opacity: isExpanded ? 1 : 0,
                transition: "opacity 0.6s ease 1s",
              }}
            >
              <a
                href="#hero"
                className="text-[#EAEAEA] hover:text-white font-bold text-sm transition-all duration-300 relative group whitespace-nowrap"
                style={{ letterSpacing: "0.05em" }}
              >
                HOME
                <span className="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-300 group-hover:w-full"></span>
              </a>
              <a
                href="#features"
                className="text-[#EAEAEA] hover:text-white font-bold text-sm transition-all duration-300 relative group whitespace-nowrap"
                style={{ letterSpacing: "0.05em" }}
              >
                FEATURES
                <span className="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-300 group-hover:w-full"></span>
              </a>
              <a
                href="#contact"
                className="text-[#EAEAEA] hover:text-white font-bold text-sm transition-all duration-300 relative group whitespace-nowrap"
                style={{ letterSpacing: "0.05em" }}
              >
                CONTACT
                <span className="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-300 group-hover:w-full"></span>
              </a>
              <a
                href="#feedback"
                className="text-[#EAEAEA] hover:text-white font-bold text-sm transition-all duration-300 relative group whitespace-nowrap"
                style={{ letterSpacing: "0.05em" }}
              >
                SIGN IN
                <span className="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-300 group-hover:w-full"></span>
              </a>
            </div>

            {/* Right side buttons */}
            <div
              className="flex items-center gap-3"
              style={{
                opacity: isExpanded ? 1 : 0,
                transition: "opacity 0.6s ease 1s",
              }}
            >
              <button
                onClick={onToggleSignMode}
                className="px-5 py-2 rounded-full text-sm transition-all duration-300 hover:scale-105 active:scale-95"
                style={{
                  letterSpacing: "0.1em",
                  fontFamily: '"Inter", "Helvetica Neue", sans-serif',
                  fontWeight: 800,
                  background:
                    "linear-gradient(145deg, #ffffff 0%, #e8e8e8 50%, #d0d0d0 100%)",
                  color: "#1a1a1a",
                  boxShadow: `
                    0 4px 6px rgba(0, 0, 0, 0.4),
                    0 1px 3px rgba(0, 0, 0, 0.3),
                    0 8px 16px rgba(0, 0, 0, 0.2),
                    inset 0 1px 0 rgba(255, 255, 255, 0.9),
                    inset 0 -1px 2px rgba(0, 0, 0, 0.1)
                  `,
                  border: "1px solid rgba(255, 255, 255, 0.6)",
                  textShadow: "0 1px 0 rgba(255, 255, 255, 0.5)",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background =
                    "linear-gradient(145deg, #ffffff 0%, #f0f0f0 50%, #e0e0e0 100%)";
                  e.currentTarget.style.boxShadow = `
                    0 6px 10px rgba(0, 0, 0, 0.5),
                    0 2px 4px rgba(0, 0, 0, 0.35),
                    0 12px 24px rgba(0, 0, 0, 0.25),
                    inset 0 1px 0 rgba(255, 255, 255, 1),
                    inset 0 -1px 2px rgba(0, 0, 0, 0.08)
                  `;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background =
                    "linear-gradient(145deg, #ffffff 0%, #e8e8e8 50%, #d0d0d0 100%)";
                  e.currentTarget.style.boxShadow = `
                    0 4px 6px rgba(0, 0, 0, 0.4),
                    0 1px 3px rgba(0, 0, 0, 0.3),
                    0 8px 16px rgba(0, 0, 0, 0.2),
                    inset 0 1px 0 rgba(255, 255, 255, 0.9),
                    inset 0 -1px 2px rgba(0, 0, 0, 0.1)
                  `;
                }}
                onMouseDown={(e) => {
                  e.currentTarget.style.boxShadow = `
                    0 2px 3px rgba(0, 0, 0, 0.4),
                    0 1px 2px rgba(0, 0, 0, 0.3),
                    inset 0 2px 4px rgba(0, 0, 0, 0.15),
                    inset 0 1px 2px rgba(0, 0, 0, 0.1)
                  `;
                }}
                onMouseUp={(e) => {
                  e.currentTarget.style.boxShadow = `
                    0 6px 10px rgba(0, 0, 0, 0.5),
                    0 2px 4px rgba(0, 0, 0, 0.35),
                    0 12px 24px rgba(0, 0, 0, 0.25),
                    inset 0 1px 0 rgba(255, 255, 255, 1),
                    inset 0 -1px 2px rgba(0, 0, 0, 0.08)
                  `;
                }}
              >
                SIGNMODE
              </button>
              <button
                onClick={() => setIsDark(!isDark)}
                className={`flex-shrink-0 relative w-14 h-7 rounded-full transition-all duration-300 ${
                  isDark ? "bg-white/10" : "bg-white/15"
                }`}
                style={{
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                }}
                aria-label="Toggle theme"
              >
                <div
                  className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white/90 shadow-md transition-transform duration-300 flex items-center justify-center backdrop-blur-sm ${
                    isDark ? "translate-x-7" : "translate-x-0"
                  }`}
                >
                  {isDark ? (
                    <svg
                      className="h-3.5 w-3.5 text-yellow-400"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4 8a4 4 0 11-8 0 4 4 0 018 0zm-.464 4.95l.707.707a1 1 0 001.414-1.414l-.707-.707a1 1 0 00-1.414 1.414zm2.12-10.607a1 1 0 010 1.414l-.706.707a1 1 0 11-1.414-1.414l.707-.707a1 1 0 011.414 0zM17 11a1 1 0 100-2h-1a1 1 0 100 2h1zm-7 4a1 1 0 011 1v1a1 1 0 11-2 0v-1a1 1 0 011-1zM5.05 6.464A1 1 0 106.465 5.05l-.708-.707a1 1 0 00-1.414 1.414l.707.707zm1.414 8.486l-.707.707a1 1 0 01-1.414-1.414l.707-.707a1 1 0 011.414 1.414zM4 11a1 1 0 100-2H3a1 1 0 000 2h1z" />
                    </svg>
                  ) : (
                    <svg
                      className="h-3.5 w-3.5 text-gray-700"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z" />
                    </svg>
                  )}
                </div>
              </button>
            </div>
            <div
              className="md:hidden"
              style={{
                opacity: isExpanded ? 1 : 0,
                transition: "opacity 0.6s ease 1s",
              }}
            >
              <button className="text-white/80 hover:text-white transition-colors duration-200">
                <svg
                  className="h-5 w-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 6h16M4 12h16M4 18h16"
                  />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* Animations */}
      <style>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }

        @keyframes pulseShadow {
          0%,
          100% {
            filter: drop-shadow(0 0 40px rgba(255, 255, 255, 0.4));
          }
          50% {
            filter: drop-shadow(0 0 80px rgba(255, 255, 255, 0.8));
          }
        }

        @keyframes loadProgress {
          from {
            width: 0%;
          }
          to {
            width: 100%;
          }
        }
      `}</style>
    </>
  );
};

export default Navbar;
