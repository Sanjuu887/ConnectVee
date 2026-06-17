import { useState, useEffect, useRef } from "react";

const Features = () => {
  const iconRefs = useRef([]);
  const [scrollProgress, setScrollProgress] = useState(0);
  const circuitSectionRef = useRef(null);
  const boxRefs = useRef([]);
  const featureRefs = useRef([]); // Refs for visibility detection
  const [boxPositions, setBoxPositions] = useState([]);
  const [visibleBoxes, setVisibleBoxes] = useState([]); // Track which boxes are visible
  const titleRef = useRef(null);
  const [activeLetterIndex, setActiveLetterIndex] = useState(-1);

  // All letters in the title
  const titleLetters = "SMARTERMEETINGSSTARTHERE".split("");
  const words = ["SMARTER", "MEETINGS", "START", "HERE"];

  const floatingIcons = [
    { icon: "🧍‍♂️", size: "large", blur: 0, opacity: 1 },
    { icon: "👤", size: "medium", blur: 1, opacity: 0.9 },
    { icon: "🔗", size: "small", blur: 2, opacity: 0.7 },
    { icon: "🎥", size: "medium", blur: 0, opacity: 1 },
    { icon: "☁️", size: "large", blur: 1, opacity: 0.85 },
    { icon: "🌐", size: "small", blur: 2, opacity: 0.75 },
    { icon: "🤝", size: "medium", blur: 1, opacity: 0.9 },
    { icon: "💡", size: "small", blur: 2, opacity: 0.8 },
    { icon: "⚡", size: "large", blur: 0, opacity: 1 },
    { icon: "🎯", size: "medium", blur: 1, opacity: 0.85 },
  ];

  const featureBoxes = [
    {
      id: 1,
      title: "Real-Time Translation",
      description:
        "Break language barriers instantly with AI-powered translation",
      side: "right",
      video:
        "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
      id: 2,
      title: "Smart Recording",
      description:
        "Intelligent transcription with speaker detection and summaries",
      side: "left",
      video:
        "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4",
    },
    {
      id: 3,
      title: "AI Meeting Assistant",
      description: "Get real-time suggestions and action items during meetings",
      side: "right",
      video:
        "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
    },
    {
      id: 4,
      title: "Seamless Integration",
      description: "Connect with your favorite tools and workflows",
      side: "left",
      video:
        "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
    },
    {
      id: 5,
      title: "Enterprise Security",
      description: "Bank-grade encryption and compliance standards",
      side: "right",
      video:
        "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4",
    },
  ];

  useEffect(() => {
    const handleScroll = () => {
      if (!circuitSectionRef.current) return;

      const rect = circuitSectionRef.current.getBoundingClientRect();
      const sectionHeight = circuitSectionRef.current.offsetHeight;
      const windowHeight = window.innerHeight;

      // Calculate scroll progress through the circuit section
      const startTrigger = windowHeight * 0.8;
      const scrolled = startTrigger - rect.top;
      const progress = Math.max(
        0,
        Math.min(1, scrolled / (sectionHeight + windowHeight * 0.5)),
      );

      setScrollProgress(progress);
    };

    window.addEventListener("scroll", handleScroll);
    handleScroll();

    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Scroll-based neon letter effect
  useEffect(() => {
    const handleNeonScroll = () => {
      if (!titleRef.current) return;

      const rect = titleRef.current.getBoundingClientRect();
      const windowHeight = window.innerHeight;

      // Start when title enters viewport, end when it's about to leave
      const startTrigger = windowHeight * 0.9;
      const endTrigger = -rect.height * 0.5;

      if (rect.top > startTrigger || rect.top < endTrigger) {
        setActiveLetterIndex(-1);
        return;
      }

      // Calculate progress (0 to 1)
      const progress = Math.max(
        0,
        Math.min(1, (startTrigger - rect.top) / (startTrigger - endTrigger)),
      );

      // Map progress to letter index
      const letterIndex = Math.floor(progress * titleLetters.length);
      setActiveLetterIndex(Math.min(letterIndex, titleLetters.length - 1));
    };

    window.addEventListener("scroll", handleNeonScroll);
    handleNeonScroll();

    return () => window.removeEventListener("scroll", handleNeonScroll);
  }, [titleLetters.length]);

  // Calculate actual dot positions from DOM
  useEffect(() => {
    const updateDotPositions = () => {
      if (!circuitSectionRef.current) return;

      const parentRect = circuitSectionRef.current.getBoundingClientRect();

      const positions = boxRefs.current.map((dotEl) => {
        if (!dotEl) return null;
        const rect = dotEl.getBoundingClientRect();

        return {
          x: rect.left - parentRect.left + rect.width / 2,
          y: rect.top - parentRect.top + rect.height / 2,
        };
      });

      setBoxPositions(positions);
    };

    updateDotPositions();
    window.addEventListener("resize", updateDotPositions);
    window.addEventListener("scroll", updateDotPositions);

    return () => {
      window.removeEventListener("resize", updateDotPositions);
      window.removeEventListener("scroll", updateDotPositions);
    };
  }, [scrollProgress]);

  // Intersection Observer to trigger animations when each box enters viewport
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const index = parseInt(entry.target.dataset.index, 10);
            setVisibleBoxes((prev) => {
              if (!prev.includes(index)) {
                return [...prev, index];
              }
              return prev;
            });
          }
        });
      },
      { threshold: 0.3, rootMargin: "-50px" },
    );

    featureRefs.current.forEach((ref) => {
      if (ref) observer.observe(ref);
    });

    return () => observer.disconnect();
  }, []);

  const getSizeClasses = (size) => {
    switch (size) {
      case "small":
        return "w-16 h-16 text-xl";
      case "large":
        return "w-32 h-32 text-5xl";
      default:
        return "w-24 h-24 text-3xl";
    }
  };

  return (
    <section
      id="features"
      className="py-32 bg-gradient-to-b from-black via-gray-950 to-black relative"
    >
      {/* Section Title */}
      <div
        ref={titleRef}
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-20 text-center mb-8"
      >
        <h2
          className="text-center leading-[0.85] mb-4"
          style={{
            fontFamily: '"Inter", "Helvetica Neue", sans-serif',
            fontWeight: 700,
            letterSpacing: "-0.08em",
            fontSize: "clamp(100px, 20vw, 220px)",
          }}
        >
          {(() => {
            let globalIndex = 0;
            return words.map((word, wordIdx) => (
              <span key={wordIdx} className="block">
                {word.split("").map((letter, letterIdx) => {
                  const currentIndex = globalIndex++;
                  const isActive = currentIndex === activeLetterIndex;
                  const isPast = currentIndex < activeLetterIndex;
                  return (
                    <span
                      key={letterIdx}
                      className={`inline-block transition-all duration-150 neon-letter ${
                        isActive
                          ? "neon-active"
                          : isPast
                            ? "neon-past"
                            : "neon-future"
                      }`}
                      style={{
                        transform: isActive ? "scale(1.05)" : "scale(1)",
                      }}
                    >
                      {letter}
                    </span>
                  );
                })}
              </span>
            ));
          })()}
        </h2>
        {/* Loading dots animation */}
        <div className="flex justify-center gap-2 mt-4">
          <span className="loading-dot" style={{ animationDelay: "0s" }} />
          <span className="loading-dot" style={{ animationDelay: "0.2s" }} />
          <span className="loading-dot" style={{ animationDelay: "0.4s" }} />
        </div>
      </div>

      {/* Circuit Line Animation Section */}
      <div ref={circuitSectionRef} className="relative mt-40 pb-32">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Central Vertical Spine with Animated Pulse */}
          <div className="absolute left-1/2 top-0 bottom-0 w-[1.5px] pointer-events-none z-10 overflow-hidden">
            <div
              className="absolute inset-0 bg-gradient-to-b from-transparent via-white/30 to-transparent"
              style={{ boxShadow: "0 0 6px rgba(255,255,255,0.4)" }}
            />
            {/* Moving pulse animation */}
            <div
              className="absolute w-full h-32 bg-gradient-to-b from-transparent via-white/60 to-transparent"
              style={{
                animation: "pulse-down 3s ease-in-out infinite",
                top: `-128px`,
              }}
            />
          </div>

          {/* Circuit Branch Connections */}
          {featureBoxes.map((box, index) => {
            const dot = boxPositions[index];
            if (!dot || !circuitSectionRef.current) return null;

            const spineX = circuitSectionRef.current.offsetWidth / 2;
            const isRight = box.side === "right";
            const isVisible = visibleBoxes.includes(index);

            // Full line length when visible, 0 when not
            const lineLength = isVisible ? Math.abs(dot.x - spineX) : 0;

            return (
              <div
                key={box.id}
                className="absolute inset-0 pointer-events-none z-10"
              >
                {/* Node on spine */}
                <div
                  style={{
                    position: "absolute",
                    left: spineX - 4,
                    top: dot.y - 4,
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: "white",
                    boxShadow: "0 0 12px rgba(255,255,255,0.9)",
                    transform: isVisible ? "scale(1)" : "scale(0)",
                    transition: "transform 0.5s ease 0.2s",
                  }}
                />

                {/* Horizontal line */}
                <div
                  style={{
                    position: "absolute",
                    top: dot.y,
                    height: 2,
                    background: "rgba(255,255,255,0.3)",
                    boxShadow: "0 0 6px rgba(255,255,255,0.4)",
                    left: isRight ? spineX : spineX - lineLength,
                    width: lineLength,
                    transformOrigin: isRight ? "left center" : "right center",
                    overflow: "hidden",
                    transition: "width 0.6s ease 0.4s, left 0.6s ease 0.4s",
                  }}
                >
                  {/* Moving pulse animation on horizontal line */}
                  {isVisible && (
                    <div
                      style={{
                        position: "absolute",
                        top: 0,
                        height: "100%",
                        width: "60px",
                        background:
                          "linear-gradient(to right, transparent, rgba(255,255,255,0.8), transparent)",
                        boxShadow: "0 0 10px rgba(255,255,255,0.6)",
                        animation: isRight
                          ? "pulse-right 2s ease-in-out infinite"
                          : "pulse-left 2s ease-in-out infinite",
                        left: isRight ? "-60px" : "auto",
                        right: isRight ? "auto" : "-60px",
                      }}
                    />
                  )}
                </div>

                {/* Glow pulse on card dot */}
                {isVisible && (
                  <div
                    style={{
                      position: "absolute",
                      left: dot.x - 5,
                      top: dot.y - 5,
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: "white",
                      boxShadow: "0 0 18px rgba(255,255,255,0.9)",
                      animation: "pulse-glow 2s infinite",
                    }}
                  />
                )}
              </div>
            );
          })}

          {/* Feature Boxes */}
          <div className="relative z-20">
            {featureBoxes.map((box, index) => {
              const isVisible = visibleBoxes.includes(index);
              const isRight = box.side === "right";

              return (
                <div
                  key={box.id}
                  ref={(el) => (featureRefs.current[index] = el)}
                  data-index={index}
                  className={`flex ${isRight ? "justify-end" : "justify-start"} mb-20`}
                  style={{
                    opacity: isVisible ? 1 : 0,
                    transform: isVisible ? "translateY(0)" : "translateY(40px)",
                    transition:
                      "opacity 0.8s ease-out, transform 0.8s ease-out",
                  }}
                >
                  <div
                    className={`
                      flex items-center
                      ${isRight ? "flex-row-reverse pr-8" : "flex-row pl-8"}
                    `}
                  >
                    {/* Video Container */}
                    <div
                      className="w-[400px] bg-[#0a0a0a] border rounded-2xl p-4 relative flex-shrink-0"
                      style={{
                        borderColor: isVisible
                          ? "rgba(255, 255, 255, 0.5)"
                          : "rgba(255, 255, 255, 0.2)",
                        boxShadow: isVisible
                          ? "0 0 40px rgba(255, 255, 255, 0.2), inset 0 0 20px rgba(255, 255, 255, 0.05)"
                          : "0 0 20px rgba(255, 255, 255, 0.05)",
                        transition: "all 0.4s ease-out 0.3s",
                      }}
                    >
                      {/* Connection indicator on box edge */}
                      <div
                        ref={(el) => (boxRefs.current[index] = el)}
                        className="absolute top-12 w-3 h-3 rounded-full"
                        style={{
                          left: isRight ? "-6px" : "auto",
                          right: isRight ? "auto" : "-6px",
                          backgroundColor: isVisible
                            ? "rgba(255,255,255,0.9)"
                            : "rgba(255,255,255,0.3)",
                          boxShadow: isVisible
                            ? "0 0 12px rgba(255,255,255,0.8)"
                            : "none",
                          transition: "all 0.3s ease-out 0.5s",
                        }}
                      />

                      <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-gray-900">
                        <video
                          className="w-full h-full object-cover"
                          autoPlay
                          loop
                          muted
                          playsInline
                        >
                          <source src={box.video} type="video/mp4" />
                        </video>
                        <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent pointer-events-none" />
                      </div>
                    </div>

                    {/* Text Content Beside Video */}
                    <div
                      className={`
                        max-w-xs
                        ${isRight ? "text-right mr-80" : "text-left ml-80"}
                      `}
                    >
                      <h3
                        className="text-xl md:text-2xl text-white mb-3"
                        style={{
                          fontFamily:
                            '"Inter", "DM Sans", -apple-system, sans-serif',
                          fontWeight: 400,
                          letterSpacing: "-0.02em",
                        }}
                      >
                        {box.title}
                      </h3>
                      <p className="text-gray-400 text-sm md:text-base leading-relaxed">
                        {box.description}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <style>{`
        @keyframes scroll-horizontal {
          0% {
            transform: translateX(0);
          }
          100% {
            transform: translateX(-${floatingIcons.length * 150}px);
          }
        }

        .animate-scroll-horizontal {
          animation: scroll-horizontal 25s linear infinite;
        }

        @keyframes float-vertical {
          0%,
          100% {
            transform: translateY(0px);
          }
          25% {
            transform: translateY(-12px);
          }
          50% {
            transform: translateY(0px);
          }
          75% {
            transform: translateY(8px);
          }
        }

        @keyframes pulse-down {
          0% {
            transform: translateY(-128px);
            opacity: 0;
          }
          50% {
            opacity: 1;
          }
          100% {
            transform: translateY(100vh);
            opacity: 0;
          }
        }

        @keyframes pulse-glow {
          0%,
          100% {
            opacity: 1;
            transform: scale(1);
          }
          50% {
            opacity: 0.7;
            transform: scale(1.1);
          }
        }

        @keyframes pulse-right {
          0% {
            transform: translateX(0);
            opacity: 0;
          }
          50% {
            opacity: 1;
          }
          100% {
            transform: translateX(calc(100% + 60px));
            opacity: 0;
          }
        }

        @keyframes pulse-left {
          0% {
            transform: translateX(0);
            opacity: 0;
          }
          50% {
            opacity: 1;
          }
          100% {
            transform: translateX(calc(-100% - 60px));
            opacity: 0;
          }
        }

        /* Loading dots animation */
        .loading-dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: linear-gradient(180deg, #F5F7FA 0%, #C9D1D9 100%);
          animation: dotBlink 1.4s ease-in-out infinite;
        }

        @keyframes dotBlink {
          0%, 80%, 100% {
            opacity: 0.2;
            transform: scale(0.8);
          }
          40% {
            opacity: 1;
            transform: scale(1);
          }
        }

        /* Neon letter effects */
        .neon-letter {
          -webkit-background-clip: text !important;
          background-clip: text !important;
          -webkit-text-fill-color: transparent !important;
        }

        .neon-future {
          background: linear-gradient(180deg, rgba(245,247,250,0.3) 0%, rgba(201,209,217,0.3) 100%);
        }

        .neon-past {
          background: linear-gradient(180deg, #F5F7FA 0%, #C9D1D9 100%);
          filter: drop-shadow(0 4px 25px rgba(0, 0, 0, 0.4));
        }

        .neon-active {
          background: linear-gradient(180deg, #00E5FF 0%, #7C4DFF 100%);
          filter: drop-shadow(0 0 20px rgba(0,229,255,0.9)) drop-shadow(0 0 40px rgba(124,77,255,0.7)) drop-shadow(0 0 60px rgba(0,229,255,0.5));
        }
      `}</style>
    </section>
  );
};

export default Features;
