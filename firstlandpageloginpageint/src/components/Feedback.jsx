import { useState, useEffect, useRef } from "react";

const Feedback = () => {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    message: "",
  });
  const [status, setStatus] = useState("");
  const [focusedField, setFocusedField] = useState(null);
  const canvasRef = useRef(null);

  // Neural network background animation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    const resize = () => {
      canvas.width = canvas.offsetWidth * window.devicePixelRatio;
      canvas.height = canvas.offsetHeight * window.devicePixelRatio;
      ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    };
    resize();
    window.addEventListener("resize", resize);

    // Create nodes for neural network
    const nodes = [];
    const nodeCount = 40;
    for (let i = 0; i < nodeCount; i++) {
      nodes.push({
        x: Math.random() * canvas.offsetWidth,
        y: Math.random() * canvas.offsetHeight,
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        radius: Math.random() * 2 + 1,
      });
    }

    let animationId;
    const animate = () => {
      ctx.clearRect(0, 0, canvas.offsetWidth, canvas.offsetHeight);

      // Update and draw nodes
      nodes.forEach((node, i) => {
        node.x += node.vx;
        node.y += node.vy;

        // Bounce off edges
        if (node.x < 0 || node.x > canvas.offsetWidth) node.vx *= -1;
        if (node.y < 0 || node.y > canvas.offsetHeight) node.vy *= -1;

        // Draw node
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(100, 150, 255, 0.15)";
        ctx.fill();

        // Draw connections to nearby nodes
        nodes.forEach((other, j) => {
          if (i >= j) return;
          const dx = node.x - other.x;
          const dy = node.y - other.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 150) {
            ctx.beginPath();
            ctx.moveTo(node.x, node.y);
            ctx.lineTo(other.x, other.y);
            ctx.strokeStyle = `rgba(100, 150, 255, ${0.08 * (1 - dist / 150)})`;
            ctx.lineWidth = 0.5;
            ctx.stroke();
          }
        });
      });

      animationId = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(animationId);
    };
  }, []);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus("sending");

    setTimeout(() => {
      setStatus("success");
      setFormData({ name: "", email: "", message: "" });
      setTimeout(() => setStatus(""), 3000);
    }, 1000);
  };

  return (
    <section id="feedback" className="py-24 bg-black relative overflow-hidden">
      {/* Neural Network Canvas Background */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{ opacity: 0.6 }}
      />

      {/* Animated gradient glows */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div
          className="absolute top-1/4 -left-32 w-[500px] h-[500px] rounded-full blur-[100px]"
          style={{
            background:
              "radial-gradient(circle, rgba(80, 120, 200, 0.12) 0%, transparent 70%)",
            animation: "floatOrb1 12s ease-in-out infinite",
          }}
        />
        <div
          className="absolute bottom-1/4 -right-32 w-[400px] h-[400px] rounded-full blur-[100px]"
          style={{
            background:
              "radial-gradient(circle, rgba(120, 80, 200, 0.1) 0%, transparent 70%)",
            animation: "floatOrb2 15s ease-in-out infinite",
          }}
        />
        <div
          className="absolute top-1/2 left-1/3 w-[300px] h-[300px] rounded-full blur-[80px]"
          style={{
            background:
              "radial-gradient(circle, rgba(60, 150, 200, 0.08) 0%, transparent 70%)",
            animation: "floatOrb3 10s ease-in-out infinite",
          }}
        />
      </div>

      {/* Subtle moving light streak */}
      <div
        className="absolute top-0 left-0 w-full h-[1px] pointer-events-none"
        style={{
          background:
            "linear-gradient(90deg, transparent, rgba(255,255,255,0.1), transparent)",
          animation: "lightStreak 8s ease-in-out infinite",
        }}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          {/* LEFT SIDE - Vision Statement */}
          <div className="relative">
            {/* Large glowing quotation mark background */}
            <div
              className="absolute -top-20 -left-12 text-[200px] pointer-events-none select-none"
              style={{
                fontFamily: "Georgia, serif",
                color: "transparent",
                background:
                  "linear-gradient(180deg, rgba(100, 150, 255, 0.15) 0%, rgba(150, 100, 255, 0.05) 100%)",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                filter:
                  "blur(2px) drop-shadow(0 0 40px rgba(100, 150, 255, 0.2))",
                animation: "floatQuote 8s ease-in-out infinite",
              }}
            >
              "
            </div>

            <div className="relative z-10 space-y-6">
              {/* Cinematic headline with silver gradient */}
              <h2
                className="text-4xl md:text-5xl leading-tight"
                style={{
                  fontFamily: '"Inter", "Helvetica Neue", sans-serif',
                  fontWeight: 200,
                  letterSpacing: "-0.02em",
                  background:
                    "linear-gradient(180deg, #F5F7FA 0%, #B8C4D0 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                  backgroundClip: "text",
                  filter: "drop-shadow(0 4px 20px rgba(150, 180, 220, 0.15))",
                }}
              >
                We didn't just build another meeting platform.
              </h2>
              <p
                className="text-xl leading-relaxed"
                style={{
                  color: "rgba(200, 210, 220, 0.8)",
                  fontFamily: '"Inter", sans-serif',
                  fontWeight: 300,
                }}
              >
                We built a space where language, ability, and distance no longer
                divide people.
              </p>
              <p
                className="text-xl leading-relaxed"
                style={{
                  color: "rgba(200, 210, 220, 0.8)",
                  fontFamily: '"Inter", sans-serif',
                  fontWeight: 300,
                }}
              >
                Every feature in ConnectVee was crafted to make communication
                more human, more inclusive, and more intelligent.
              </p>
              <div className="pt-4">
                <p
                  className="text-sm italic"
                  style={{ color: "rgba(150, 160, 180, 0.6)" }}
                >
                  — The ConnectVee Team
                </p>
              </div>
            </div>
          </div>

          {/* RIGHT SIDE - Futuristic Glass Form */}
          <div className="relative">
            {/* Form container with glassmorphism */}
            <div
              className="relative p-8 rounded-3xl"
              style={{
                background:
                  "linear-gradient(135deg, rgba(20, 30, 50, 0.6) 0%, rgba(10, 20, 40, 0.4) 100%)",
                backdropFilter: "blur(20px)",
                WebkitBackdropFilter: "blur(20px)",
                border: "1px solid rgba(100, 150, 255, 0.15)",
                boxShadow: `
                  0 0 40px rgba(80, 120, 200, 0.08),
                  0 25px 50px rgba(0, 0, 0, 0.3),
                  inset 0 1px 0 rgba(255, 255, 255, 0.05)
                `,
                animation: "floatForm 6s ease-in-out infinite",
              }}
            >
              {/* Inner glow accent */}
              <div
                className="absolute top-0 left-0 right-0 h-[1px] rounded-t-3xl"
                style={{
                  background:
                    "linear-gradient(90deg, transparent, rgba(100, 150, 255, 0.3), transparent)",
                }}
              />

              <h3
                className="text-2xl mb-2"
                style={{
                  fontFamily: '"Inter", sans-serif',
                  fontWeight: 300,
                  color: "rgba(255, 255, 255, 0.9)",
                }}
              >
                Send us a message
              </h3>
              <p
                className="text-sm mb-6"
                style={{ color: "rgba(150, 160, 180, 0.6)" }}
              >
                Your message will be sent to the ConnectVee team.
              </p>

              <form onSubmit={handleSubmit} className="space-y-6">
                {/* Name Input */}
                <div>
                  <label
                    htmlFor="name"
                    className="block mb-2 text-sm"
                    style={{ color: "rgba(180, 190, 210, 0.8)" }}
                  >
                    Name
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      id="name"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      onFocus={() => setFocusedField("name")}
                      onBlur={() => setFocusedField(null)}
                      required
                      className="w-full px-4 py-3 rounded-xl text-white placeholder-gray-500 focus:outline-none transition-all duration-500"
                      style={{
                        background: "rgba(10, 20, 40, 0.6)",
                        border:
                          focusedField === "name"
                            ? "1px solid rgba(100, 150, 255, 0.5)"
                            : "1px solid rgba(100, 150, 255, 0.15)",
                        boxShadow:
                          focusedField === "name"
                            ? "0 0 20px rgba(100, 150, 255, 0.2), inset 0 0 20px rgba(100, 150, 255, 0.05)"
                            : "inset 0 0 10px rgba(0, 0, 0, 0.2)",
                      }}
                      placeholder="Your name"
                    />
                    {/* Focus sweep animation */}
                    <div
                      className="absolute inset-0 rounded-xl pointer-events-none overflow-hidden"
                      style={{
                        opacity: focusedField === "name" ? 1 : 0,
                        transition: "opacity 0.3s ease",
                      }}
                    >
                      <div
                        className="absolute top-0 left-0 w-full h-full"
                        style={{
                          background:
                            "linear-gradient(90deg, transparent, rgba(100, 150, 255, 0.1), transparent)",
                          animation:
                            focusedField === "name"
                              ? "inputSweep 1.5s ease-out"
                              : "none",
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Email Input */}
                <div>
                  <label
                    htmlFor="email"
                    className="block mb-2 text-sm"
                    style={{ color: "rgba(180, 190, 210, 0.8)" }}
                  >
                    Email
                  </label>
                  <div className="relative">
                    <input
                      type="email"
                      id="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      onFocus={() => setFocusedField("email")}
                      onBlur={() => setFocusedField(null)}
                      required
                      className="w-full px-4 py-3 rounded-xl text-white placeholder-gray-500 focus:outline-none transition-all duration-500"
                      style={{
                        background: "rgba(10, 20, 40, 0.6)",
                        border:
                          focusedField === "email"
                            ? "1px solid rgba(100, 150, 255, 0.5)"
                            : "1px solid rgba(100, 150, 255, 0.15)",
                        boxShadow:
                          focusedField === "email"
                            ? "0 0 20px rgba(100, 150, 255, 0.2), inset 0 0 20px rgba(100, 150, 255, 0.05)"
                            : "inset 0 0 10px rgba(0, 0, 0, 0.2)",
                      }}
                      placeholder="your@email.com"
                    />
                    <div
                      className="absolute inset-0 rounded-xl pointer-events-none overflow-hidden"
                      style={{
                        opacity: focusedField === "email" ? 1 : 0,
                        transition: "opacity 0.3s ease",
                      }}
                    >
                      <div
                        className="absolute top-0 left-0 w-full h-full"
                        style={{
                          background:
                            "linear-gradient(90deg, transparent, rgba(100, 150, 255, 0.1), transparent)",
                          animation:
                            focusedField === "email"
                              ? "inputSweep 1.5s ease-out"
                              : "none",
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Message Textarea */}
                <div>
                  <label
                    htmlFor="message"
                    className="block mb-2 text-sm"
                    style={{ color: "rgba(180, 190, 210, 0.8)" }}
                  >
                    Message
                  </label>
                  <div className="relative">
                    <textarea
                      id="message"
                      name="message"
                      value={formData.message}
                      onChange={handleChange}
                      onFocus={() => setFocusedField("message")}
                      onBlur={() => setFocusedField(null)}
                      required
                      rows="5"
                      className="w-full px-4 py-3 rounded-xl text-white placeholder-gray-500 focus:outline-none resize-none transition-all duration-500"
                      style={{
                        background: "rgba(10, 20, 40, 0.6)",
                        border:
                          focusedField === "message"
                            ? "1px solid rgba(100, 150, 255, 0.5)"
                            : "1px solid rgba(100, 150, 255, 0.15)",
                        boxShadow:
                          focusedField === "message"
                            ? "0 0 20px rgba(100, 150, 255, 0.2), inset 0 0 20px rgba(100, 150, 255, 0.05)"
                            : "inset 0 0 10px rgba(0, 0, 0, 0.2)",
                      }}
                      placeholder="Tell us what you think..."
                    />
                    <div
                      className="absolute inset-0 rounded-xl pointer-events-none overflow-hidden"
                      style={{
                        opacity: focusedField === "message" ? 1 : 0,
                        transition: "opacity 0.3s ease",
                      }}
                    >
                      <div
                        className="absolute top-0 left-0 w-full h-full"
                        style={{
                          background:
                            "linear-gradient(90deg, transparent, rgba(100, 150, 255, 0.1), transparent)",
                          animation:
                            focusedField === "message"
                              ? "inputSweep 1.5s ease-out"
                              : "none",
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Submit Button with pulse glow */}
                <button
                  type="submit"
                  disabled={status === "sending"}
                  className="w-full px-6 py-4 rounded-xl font-semibold transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{
                    background:
                      "linear-gradient(135deg, rgba(255, 255, 255, 0.95) 0%, rgba(220, 230, 250, 0.9) 100%)",
                    color: "#0a1020",
                    boxShadow:
                      "0 0 30px rgba(100, 150, 255, 0.2), 0 10px 30px rgba(0, 0, 0, 0.3)",
                    animation:
                      status !== "sending"
                        ? "buttonPulse 3s ease-in-out infinite"
                        : "none",
                  }}
                >
                  {status === "sending" ? "Sending..." : "Send Message"}
                </button>

                {status === "success" && (
                  <p
                    className="text-center text-sm"
                    style={{
                      color: "rgba(100, 200, 150, 0.9)",
                      animation: "fadeIn 0.5s ease-out",
                    }}
                  >
                    ✓ Message sent successfully!
                  </p>
                )}
              </form>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes floatOrb1 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(30px, -30px) scale(1.1); }
        }
        @keyframes floatOrb2 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(-20px, 20px) scale(1.05); }
        }
        @keyframes floatOrb3 {
          0%, 100% { transform: translate(0, 0); }
          50% { transform: translate(15px, -15px); }
        }
        @keyframes floatQuote {
          0%, 100% { transform: translateY(0) rotate(-2deg); opacity: 0.8; }
          50% { transform: translateY(-10px) rotate(0deg); opacity: 1; }
        }
        @keyframes floatForm {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-8px); }
        }
        @keyframes lightStreak {
          0% { transform: translateX(-100%); opacity: 0; }
          50% { opacity: 1; }
          100% { transform: translateX(100%); opacity: 0; }
        }
        @keyframes inputSweep {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
        @keyframes buttonPulse {
          0%, 100% { box-shadow: 0 0 30px rgba(100, 150, 255, 0.2), 0 10px 30px rgba(0, 0, 0, 0.3); }
          50% { box-shadow: 0 0 50px rgba(100, 150, 255, 0.35), 0 10px 40px rgba(0, 0, 0, 0.4); }
        }
        @keyframes fadeIn {
          0% { opacity: 0; transform: translateY(10px); }
          100% { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </section>
  );
};

export default Feedback;
