import { useEffect, useRef, useState } from "react";

const VideoSection = () => {
  const [scrollProgress, setScrollProgress] = useState(0);
  const sectionRef = useRef(null);
  const videoRef = useRef(null);

  useEffect(() => {
    const handleScroll = () => {
      if (!sectionRef.current) return;

      const section = sectionRef.current;
      const sectionTop = section.offsetTop;
      const sectionHeight = section.offsetHeight;
      const scrollY = window.scrollY;
      const windowHeight = window.innerHeight;

      // Calculate scroll progress when section is in view
      const start = sectionTop - windowHeight + 200;
      const end = sectionTop + 300;
      const progress = Math.min(
        Math.max((scrollY - start) / (end - start), 0),
        1,
      );

      setScrollProgress(progress);

      // Play video when morphing completes
      if (progress > 0.7 && videoRef.current) {
        videoRef.current.play().catch(() => {
          // Auto-play might be blocked, ignore error
        });
      }
    };

    window.addEventListener("scroll", handleScroll);
    handleScroll(); // Initial check

    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Morph from circle to rectangle
  const size = 100 + scrollProgress * 800; // Start at 100px, grow to 900px
  const height = 100 + scrollProgress * 400; // Height grows to 500px
  const borderRadius = 50 - scrollProgress * 42; // 50% (circle) to 8% (rounded rectangle)
  const arrowOpacity = 1 - scrollProgress * 2; // Arrow fades quickly
  const videoOpacity = Math.max(0, (scrollProgress - 0.5) * 2); // Video fades in later

  return (
    <section
      ref={sectionRef}
      className="relative py-32 bg-gradient-to-b from-black to-gray-950"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-center min-h-[600px]">
        <div
          className="relative bg-gradient-to-br from-gray-950 to-black overflow-hidden transition-all duration-700 ease-out"
          style={{
            width: `${Math.min(size, 900)}px`,
            height: `${Math.min(height, 500)}px`,
            borderRadius: `${borderRadius}%`,
            boxShadow:
              scrollProgress < 0.3
                ? "0 0 60px 20px rgba(255, 255, 255, 0.3)"
                : "0 20px 60px rgba(0, 0, 0, 0.5)",
          }}
        >
          {/* Video that plays when rectangle is formed */}
          <div
            className="absolute inset-0 transition-opacity duration-700"
            style={{
              opacity: videoOpacity,
            }}
          >
            <video
              ref={videoRef}
              className="w-full h-full object-cover"
              loop
              muted
              playsInline
              poster="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 450'%3E%3Crect fill='%23111' width='800' height='450'/%3E%3C/svg%3E"
            >
              {/* Replace with your video source */}
              <source
                src="https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4"
                type="video/mp4"
              />
              Your browser does not support the video tag.
            </video>

            {/* Overlay gradient for better text visibility */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent pointer-events-none" />
          </div>

          {/* Dark background pattern */}
          <div className="absolute inset-0 opacity-20 pointer-events-none">
            <div
              className="w-full h-full"
              style={{
                backgroundImage:
                  "radial-gradient(circle at 50% 50%, rgba(255,255,255,0.1) 1px, transparent 1px)",
                backgroundSize: "30px 30px",
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
};

export default VideoSection;
