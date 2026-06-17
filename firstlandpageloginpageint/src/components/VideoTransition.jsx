import { useEffect, useRef, useState } from "react";

const VideoTransition = () => {
  const videoRef = useRef(null);
  const [scrollProgress, setScrollProgress] = useState(0);

  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY;
      const windowHeight = window.innerHeight;

      // Start transition after hero section
      const heroHeight = windowHeight;
      const progress = Math.min(
        Math.max((scrollY - heroHeight * 0.7) / (windowHeight * 0.5), 0),
        1,
      );
      setScrollProgress(progress);

      // Auto-play video when visible
      if (progress > 0.2 && videoRef.current) {
        videoRef.current.play().catch(() => {});
      }
    };

    window.addEventListener("scroll", handleScroll);
    handleScroll();

    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <section className="relative py-32 bg-gradient-to-b from-black via-gray-950 to-black">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div
          className="transition-all duration-700 ease-out"
          style={{
            opacity: scrollProgress,
            transform: `translateY(${(1 - scrollProgress) * 50}px)`,
          }}
        >
          {/* Video Rectangle Container */}
          <div className="relative w-full max-w-5xl mx-auto bg-gradient-to-br from-gray-900 to-black rounded-2xl overflow-hidden shadow-[0_20px_80px_rgba(0,0,0,0.8)]">
            <video
              ref={videoRef}
              className="w-full aspect-video object-cover"
              loop
              muted
              playsInline
              poster="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 450'%3E%3Crect fill='%23111' width='800' height='450'/%3E%3C/svg%3E"
            >
              <source
                src="https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4"
                type="video/mp4"
              />
              Your browser does not support the video tag.
            </video>

            {/* Gradient overlay */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent pointer-events-none" />

            {/* Optional: Video title/description overlay */}
            <div className="absolute bottom-0 left-0 right-0 p-8 bg-gradient-to-t from-black/80 to-transparent">
              <h3 className="text-white text-2xl mb-2 font-thin font-display">
                Experience ConnectVee
              </h3>
              <p
                className="text-white/70 text-sm"
                style={{ fontFamily: '"Inter", sans-serif' }}
              >
                Seamless AI-powered communication across languages and borders
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default VideoTransition;
