import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { logout } from "../../services/authService";

// Dynamically resolve URLs using the current hostname
// so LAN users (other laptops on the same WiFi) reach the correct host.
// If the Dashboard is opened from localhost, links are localhost.
// If opened from 192.168.x.x, links use that IP — so share links work for LAN.
const MEETING_APP_URL =
  import.meta.env.VITE_MEETING_APP_URL ||
  `http://${window.location.hostname}:5174`;
const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL || `http://${window.location.hostname}:8000`;
const AI_BACKEND_URL =
  import.meta.env.VITE_AI_BACKEND_URL ||
  `http://${window.location.hostname}:3001`;

/* ─── Floating Particle ─── */
const Particle = ({ delay, size, left, duration }) => (
  <div
    style={{
      position: "absolute",
      left: `${left}%`,
      bottom: "-10px",
      width: size,
      height: size,
      borderRadius: "50%",
      background:
        "radial-gradient(circle, rgba(100,180,255,0.7) 0%, transparent 70%)",
      boxShadow: `0 0 ${parseInt(size) * 2}px rgba(100,180,255,0.4)`,
      animation: `dashParticleRise ${duration}s ease-in-out infinite`,
      animationDelay: `${delay}s`,
      opacity: 0,
      pointerEvents: "none",
    }}
  />
);

/* ─── Animated Grid Background ─── */
const GridBackground = () => (
  <div
    style={{
      position: "absolute",
      inset: 0,
      backgroundImage: `
        linear-gradient(rgba(100,180,255,0.03) 1px, transparent 1px),
        linear-gradient(90deg, rgba(100,180,255,0.03) 1px, transparent 1px)
      `,
      backgroundSize: "60px 60px",
      pointerEvents: "none",
    }}
  />
);

/* ─── Glowing Orb ─── */
const GlowOrb = ({ color, size, top, left, delay }) => (
  <div
    style={{
      position: "absolute",
      top,
      left,
      width: size,
      height: size,
      borderRadius: "50%",
      background: `radial-gradient(circle, ${color} 0%, transparent 70%)`,
      filter: "blur(60px)",
      opacity: 0.4,
      animation: `orbFloat 12s ease-in-out infinite`,
      animationDelay: `${delay}s`,
      pointerEvents: "none",
    }}
  />
);

/* ─── Glass Card wrapper ─── */
const GlassCard = ({
  children,
  hovered,
  borderColor,
  glowColor,
  onClick,
  animDelay = "0s",
}) => (
  <div
    onClick={onClick}
    style={{
      position: "relative",
      borderRadius: "24px",
      background:
        "linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 100%)",
      backdropFilter: "blur(24px)",
      WebkitBackdropFilter: "blur(24px)",
      border: `1px solid ${borderColor || "rgba(100,180,255,0.12)"}`,
      padding: "32px",
      cursor: onClick ? "pointer" : "default",
      transition: "all 0.4s cubic-bezier(0.4, 0, 0.2, 1)",
      overflow: "hidden",
      transform: hovered ? "translateY(-4px)" : "translateY(0)",
      boxShadow: hovered
        ? `0 25px 60px rgba(0,0,0,0.5), 0 0 40px ${glowColor || "rgba(59,130,246,0.15)"}, inset 0 1px 0 rgba(255,255,255,0.1)`
        : "0 10px 40px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.06)",
      animation: `dashFadeIn 0.6s ease-out ${animDelay} both`,
    }}
  >
    {/* Light sweep */}
    <div
      style={{
        position: "absolute",
        top: "-100%",
        left: "-50%",
        width: "200%",
        height: "100%",
        background:
          "linear-gradient(90deg, transparent, rgba(255,255,255,0.04), transparent)",
        transform: "rotate(25deg)",
        animation: "lightStreak 8s ease-in-out infinite",
        pointerEvents: "none",
      }}
    />
    {children}
  </div>
);

/* ─── Modal Overlay ─── */
const ModalOverlay = ({ children, onClose }) => (
  <div
    onClick={onClose}
    style={{
      position: "fixed",
      inset: 0,
      zIndex: 1000,
      background: "rgba(0,0,0,0.7)",
      backdropFilter: "blur(8px)",
      WebkitBackdropFilter: "blur(8px)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      animation: "dashFadeIn 0.2s ease-out",
    }}
  >
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        width: "92%",
        maxWidth: "440px",
        borderRadius: "24px",
        background:
          "linear-gradient(135deg, rgba(15,15,30,0.97) 0%, rgba(10,10,25,0.98) 100%)",
        border: "1px solid rgba(255,255,255,0.1)",
        boxShadow:
          "0 30px 80px rgba(0,0,0,0.6), 0 0 40px rgba(59,130,246,0.08)",
        padding: "36px 32px",
        animation: "dashFadeIn 0.3s ease-out",
      }}
    >
      {children}
    </div>
  </div>
);

const Dashboard = () => {
  const navigate = useNavigate();
  const { currentUser, userProfile } = useAuth();
  const [meetingId, setMeetingId] = useState("");
  const [meetingName, setMeetingName] = useState("");
  const [showProfile, setShowProfile] = useState(false);
  const [hoveredCard, setHoveredCard] = useState(null);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [joinError, setJoinError] = useState("");
  const [createError, setCreateError] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [scheduleTitle, setScheduleTitle] = useState("");
  const [scheduleDesc, setScheduleDesc] = useState("");
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleHour, setScheduleHour] = useState("12");
  const [scheduleMinute, setScheduleMinute] = useState("00");
  const [schedulePeriod, setSchedulePeriod] = useState("AM");
  const [scheduleParticipants, setScheduleParticipants] = useState([]);
  const [scheduleEmailInput, setScheduleEmailInput] = useState("");
  const [isScheduling, setIsScheduling] = useState(false);
  const [scheduleError, setScheduleError] = useState("");
  const [scheduleSuccess, setScheduleSuccess] = useState(null);
  const profileRef = useRef(null);

  // Get user data from context or localStorage
  const storedUser = JSON.parse(
    localStorage.getItem("connectvee_user") || "{}",
  );
  const displayName = userProfile
    ? `${userProfile.firstName} ${userProfile.lastName}`.trim()
    : storedUser.displayName || currentUser?.displayName || "User";
  const email =
    userProfile?.email || storedUser.email || currentUser?.email || "";
  const initials =
    userProfile?.initials ||
    storedUser.initials ||
    (() => {
      const parts = displayName.trim().split(/\s+/);
      const f = parts[0]?.[0] || "";
      const l = parts.length > 1 ? parts[parts.length - 1][0] : "";
      return (f + l).toUpperCase() || "U";
    })();

  useEffect(() => {
    if (!currentUser) {
      navigate("/signin");
      return;
    }
    // Update stored user data
    localStorage.setItem(
      "connectvee_user",
      JSON.stringify({
        email,
        uid: currentUser.uid,
        displayName,
        initials,
        firstName: userProfile?.firstName || storedUser.firstName || "",
        lastName: userProfile?.lastName || storedUser.lastName || "",
        photoURL: userProfile?.photoURL || storedUser.photoURL || null,
        provider: userProfile?.provider || storedUser.provider || "email",
        verified: userProfile?.verified ?? currentUser.emailVerified,
      }),
    );
  }, [currentUser, userProfile, navigate]);

  // Helper: append user params to any meeting-app URL
  const withUserParams = (url) => {
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}uname=${encodeURIComponent(displayName)}&uemail=${encodeURIComponent(email)}&uinitials=${encodeURIComponent(initials)}`;
  };

  // Live clock
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Close profile popup on outside click
  useEffect(() => {
    const handler = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setShowProfile(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleCreateMeeting = async () => {
    if (!meetingName.trim()) {
      setCreateError("Please enter a meeting name");
      return;
    }
    setCreateError("");
    setIsCreating(true);

    try {
      const res = await fetch(`${BACKEND_URL}/create-room`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meeting_name: meetingName.trim(),
          host_name: displayName || "Host",
        }),
      });
      const data = await res.json();
      const roomId = data.room_id;

      // Navigate to meeting app with state
      setShowCreateModal(false);
      setMeetingName("");
      window.location.href = withUserParams(
        `${MEETING_APP_URL}/meeting?name=${encodeURIComponent(meetingName.trim())}&room=${roomId}&host=true`,
      );
    } catch (err) {
      console.error(err);
      // Fallback: navigate with just the name
      setShowCreateModal(false);
      setMeetingName("");
      window.location.href = withUserParams(
        `${MEETING_APP_URL}/meeting?name=${encodeURIComponent(meetingName.trim())}&host=true`,
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleJoinMeeting = async () => {
    const trimmed = meetingId.trim();
    if (!trimmed) {
      setJoinError("Please enter a meeting code or link");
      return;
    }
    setJoinError("");

    // Extract room ID from URL if a full link was pasted
    let roomId = trimmed;
    if (trimmed.includes("/join/")) {
      roomId = trimmed.split("/join/").pop();
    }
    if (trimmed.includes("/lobby/")) {
      roomId = trimmed.split("/lobby/").pop();
    }

    try {
      const res = await fetch(`${BACKEND_URL}/room/${roomId}`);
      const data = await res.json();
      if (data.exists) {
        setShowJoinModal(false);
        setMeetingId("");
        // Redirect to lobby first — participant picks mode & asks host for permission
        window.location.href = withUserParams(
          `${MEETING_APP_URL}/lobby/${roomId}`,
        );
      } else {
        setJoinError("Meeting not found. Check the code and try again.");
      }
    } catch {
      // Fallback: try navigating anyway
      setShowJoinModal(false);
      setMeetingId("");
      window.location.href = withUserParams(
        `${MEETING_APP_URL}/lobby/${roomId}`,
      );
    }
  };

  // Initialise schedule date/time to today + 1 hour when opening the modal
  const openScheduleModal = () => {
    const now = new Date();
    now.setHours(now.getHours() + 1, 0, 0, 0);
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    let h = now.getHours();
    const period = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    setScheduleDate(`${yyyy}-${mm}-${dd}`);
    setScheduleHour(String(h));
    setScheduleMinute("00");
    setSchedulePeriod(period);
    setScheduleTitle("");
    setScheduleDesc("");
    setScheduleParticipants([]);
    setScheduleEmailInput("");
    setScheduleError("");
    setScheduleSuccess(null);
    setShowScheduleModal(true);
  };

  const addScheduleParticipant = () => {
    const trimmed = scheduleEmailInput.trim().toLowerCase();
    if (!trimmed) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setScheduleError("Invalid email address");
      return;
    }
    if (scheduleParticipants.includes(trimmed)) {
      setScheduleError("Email already added");
      return;
    }
    setScheduleParticipants((prev) => [...prev, trimmed]);
    setScheduleEmailInput("");
    setScheduleError("");
  };

  const removeScheduleParticipant = (emailToRemove) => {
    setScheduleParticipants((prev) => prev.filter((e) => e !== emailToRemove));
  };

  const handleScheduleMeeting = async () => {
    if (!scheduleTitle.trim()) {
      setScheduleError("Please enter a meeting title");
      return;
    }
    if (!scheduleDate) {
      setScheduleError("Please select a date");
      return;
    }
    setScheduleError("");
    setIsScheduling(true);
    try {
      // Convert 12h AM/PM to 24h for Date parsing
      let h24 = parseInt(scheduleHour, 10);
      if (schedulePeriod === "AM" && h24 === 12) h24 = 0;
      if (schedulePeriod === "PM" && h24 !== 12) h24 += 12;
      const hh24 = String(h24).padStart(2, "0");
      const mm24 = scheduleMinute.padStart(2, "0");
      const dateTime = new Date(
        `${scheduleDate}T${hh24}:${mm24}`,
      ).toISOString();

      const res = await fetch(`${AI_BACKEND_URL}/api/schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: scheduleTitle.trim(),
          description: scheduleDesc.trim(),
          dateTime,
          participants: scheduleParticipants,
          organizer: { name: displayName, email },
          meetingUrl: MEETING_APP_URL,
        }),
      });

      // Guard against non-JSON responses (e.g. server not running)
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(
          "AI backend is not reachable. Make sure it is running on port 3001.",
        );
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to schedule meeting");
      setScheduleSuccess(data);
    } catch (err) {
      console.error(err);
      setScheduleError(err.message || "Failed to schedule meeting");
    } finally {
      setIsScheduling(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    localStorage.removeItem("connectvee_user");
    navigate("/signin");
  };

  const greeting = (() => {
    const h = currentTime.getHours();
    if (h < 12) return "Good Morning";
    if (h < 17) return "Good Afternoon";
    return "Good Evening";
  })();

  const firstName =
    userProfile?.firstName || storedUser.firstName || displayName.split(" ")[0];

  const particles = Array.from({ length: 20 }, (_, i) => ({
    delay: Math.random() * 8,
    size: `${Math.random() * 4 + 2}px`,
    left: Math.random() * 100,
    duration: Math.random() * 6 + 8,
  }));

  const formatDate = (dateStr) => {
    if (!dateStr) return "";
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background:
          "linear-gradient(135deg, #000000 0%, #060612 30%, #0a0a1a 60%, #000000 100%)",
        position: "relative",
        overflow: "hidden",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      {/* Background Effects */}
      <GridBackground />
      <GlowOrb
        color="rgba(59,130,246,0.12)"
        size="500px"
        top="-10%"
        left="-5%"
        delay={0}
      />
      <GlowOrb
        color="rgba(139,92,246,0.08)"
        size="400px"
        top="60%"
        left="70%"
        delay={3}
      />
      <GlowOrb
        color="rgba(59,130,246,0.06)"
        size="350px"
        top="30%"
        left="50%"
        delay={6}
      />

      {/* Floating Particles */}
      {particles.map((p, i) => (
        <Particle key={i} {...p} />
      ))}

      {/* ─── TOP NAV BAR ─── */}
      <nav
        style={{
          position: "fixed",
          top: "16px",
          left: "50%",
          transform: "translateX(-50%)",
          width: "calc(100% - 48px)",
          maxWidth: "1280px",
          height: "56px",
          borderRadius: "9999px",
          background: "rgba(10,10,20,0.65)",
          backdropFilter: "blur(16px)",
          WebkitBackdropFilter: "blur(16px)",
          border: "1px solid rgba(255,255,255,0.08)",
          boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 24px",
          zIndex: 50,
        }}
      >
        {/* Logo */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            cursor: "pointer",
          }}
          onClick={() => navigate("/")}
        >
          <img
            src="/src/logo/connectveelogooriginal.png"
            alt="ConnectVee"
            style={{ width: "32px", height: "32px", objectFit: "contain" }}
          />
          <span
            style={{
              fontSize: "1rem",
              fontWeight: 700,
              background:
                "linear-gradient(135deg, #ffffff 0%, rgba(255,255,255,0.7) 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              letterSpacing: "-0.02em",
            }}
          >
            ConnectVee
          </span>
        </div>

        {/* Clock */}
        <div
          style={{
            color: "rgba(255,255,255,0.5)",
            fontSize: "0.8rem",
            fontWeight: 400,
            letterSpacing: "0.05em",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {currentTime.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
          <span style={{ margin: "0 8px", opacity: 0.3 }}>|</span>
          {currentTime.toLocaleDateString([], {
            weekday: "short",
            month: "short",
            day: "numeric",
          })}
        </div>

        {/* Profile Avatar */}
        <div ref={profileRef} style={{ position: "relative" }}>
          <button
            onClick={() => setShowProfile(!showProfile)}
            style={{
              width: "38px",
              height: "38px",
              borderRadius: "50%",
              background: "linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)",
              border: "2px solid rgba(255,255,255,0.15)",
              color: "#fff",
              fontSize: "0.8rem",
              fontWeight: 700,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "all 0.3s ease",
              boxShadow: "0 0 20px rgba(59,130,246,0.3)",
              letterSpacing: "0.05em",
            }}
            onMouseEnter={(e) => {
              e.target.style.boxShadow = "0 0 30px rgba(59,130,246,0.5)";
              e.target.style.transform = "scale(1.08)";
            }}
            onMouseLeave={(e) => {
              e.target.style.boxShadow = "0 0 20px rgba(59,130,246,0.3)";
              e.target.style.transform = "scale(1)";
            }}
          >
            {initials}
          </button>

          {/* Profile Dropdown */}
          {showProfile && (
            <div
              style={{
                position: "absolute",
                top: "calc(100% + 12px)",
                right: 0,
                width: "280px",
                background: "rgba(15,15,30,0.95)",
                backdropFilter: "blur(24px)",
                WebkitBackdropFilter: "blur(24px)",
                borderRadius: "16px",
                border: "1px solid rgba(255,255,255,0.1)",
                boxShadow:
                  "0 20px 60px rgba(0,0,0,0.6), 0 0 40px rgba(59,130,246,0.1)",
                padding: "20px",
                zIndex: 100,
                animation: "dashFadeIn 0.2s ease-out",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  marginBottom: "16px",
                }}
              >
                <div
                  style={{
                    width: "48px",
                    height: "48px",
                    borderRadius: "50%",
                    background:
                      "linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#fff",
                    fontSize: "1rem",
                    fontWeight: 700,
                    letterSpacing: "0.05em",
                    flexShrink: 0,
                    boxShadow: "0 0 20px rgba(59,130,246,0.3)",
                  }}
                >
                  {initials}
                </div>
                <div style={{ overflow: "hidden" }}>
                  <div
                    style={{
                      color: "#fff",
                      fontWeight: 600,
                      fontSize: "0.9rem",
                      whiteSpace: "nowrap",
                      textOverflow: "ellipsis",
                      overflow: "hidden",
                    }}
                  >
                    {displayName}
                  </div>
                  <div
                    style={{
                      color: "rgba(255,255,255,0.4)",
                      fontSize: "0.75rem",
                      whiteSpace: "nowrap",
                      textOverflow: "ellipsis",
                      overflow: "hidden",
                    }}
                  >
                    {email}
                  </div>
                </div>
              </div>
              <div
                style={{
                  height: "1px",
                  background:
                    "linear-gradient(90deg, transparent, rgba(100,140,255,0.2), transparent)",
                  margin: "12px 0",
                }}
              />
              <button
                onClick={handleLogout}
                style={{
                  width: "100%",
                  padding: "10px",
                  borderRadius: "10px",
                  border: "1px solid rgba(239,68,68,0.2)",
                  background: "rgba(239,68,68,0.08)",
                  color: "#fca5a5",
                  fontSize: "0.8rem",
                  fontWeight: 500,
                  cursor: "pointer",
                  transition: "all 0.2s ease",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "rgba(239,68,68,0.15)";
                  e.currentTarget.style.borderColor = "rgba(239,68,68,0.4)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "rgba(239,68,68,0.08)";
                  e.currentTarget.style.borderColor = "rgba(239,68,68,0.2)";
                }}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                Sign Out
              </button>
            </div>
          )}
        </div>
      </nav>

      {/* ─── MAIN CONTENT ─── */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          maxWidth: "1100px",
          margin: "0 auto",
          padding: "120px 24px 60px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        {/* Greeting */}
        <div
          style={{
            textAlign: "center",
            marginBottom: "48px",
            animation: "dashFadeIn 0.6s ease-out",
          }}
        >
          <h1
            style={{
              fontSize: "clamp(1.8rem, 4vw, 2.8rem)",
              fontWeight: 700,
              color: "#ffffff",
              margin: "0 0 8px",
              letterSpacing: "-0.03em",
              lineHeight: 1.2,
            }}
          >
            {greeting},{" "}
            <span
              style={{
                background:
                  "linear-gradient(135deg, #60a5fa 0%, #a78bfa 50%, #60a5fa 100%)",
                backgroundSize: "200% 100%",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                animation: "dashGradientShift 4s ease infinite",
              }}
            >
              {firstName}
            </span>
          </h1>
          <p
            style={{
              color: "rgba(255,255,255,0.4)",
              fontSize: "1rem",
              fontWeight: 300,
              letterSpacing: "0.02em",
            }}
          >
            Start or join a meeting to connect with your team
          </p>
        </div>

        {/* ─── CARDS GRID ─── */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, 1fr)",
            gap: "24px",
            width: "100%",
            maxWidth: "960px",
          }}
        >
          {/* CREATE MEETING CARD */}
          <GlassCard
            hovered={hoveredCard === "create"}
            borderColor="rgba(100,180,255,0.12)"
            glowColor="rgba(59,130,246,0.15)"
            onClick={() => setShowCreateModal(true)}
            animDelay="0.1s"
          >
            <div
              onMouseEnter={() => setHoveredCard("create")}
              onMouseLeave={() => setHoveredCard(null)}
              style={{ position: "relative", zIndex: 2 }}
            >
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "16px",
                  background:
                    "linear-gradient(135deg, rgba(59,130,246,0.2) 0%, rgba(139,92,246,0.15) 100%)",
                  border: "1px solid rgba(59,130,246,0.2)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: "20px",
                  transition: "all 0.3s ease",
                  boxShadow:
                    hoveredCard === "create"
                      ? "0 0 30px rgba(59,130,246,0.3)"
                      : "none",
                }}
              >
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#60a5fa"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="2" y="3" width="20" height="14" rx="2" />
                  <path d="M8 21h8" />
                  <path d="M12 17v4" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="10" y1="10" x2="14" y2="10" />
                </svg>
              </div>
              <h3
                style={{
                  color: "#ffffff",
                  fontSize: "1.15rem",
                  fontWeight: 600,
                  marginBottom: "8px",
                }}
              >
                Create Meeting
              </h3>
              <p
                style={{
                  color: "rgba(255,255,255,0.4)",
                  fontSize: "0.82rem",
                  lineHeight: 1.5,
                  fontWeight: 300,
                  marginBottom: "24px",
                }}
              >
                Name your meeting and start collaborating in real-time
              </p>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "10px 20px",
                  borderRadius: "12px",
                  background:
                    "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
                  color: "#fff",
                  fontSize: "0.83rem",
                  fontWeight: 600,
                  boxShadow:
                    "0 0 20px rgba(59,130,246,0.3), 0 4px 15px rgba(59,130,246,0.2)",
                }}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M15.536 8.464a5 5 0 010 7.072" />
                  <path d="M18.364 5.636a9 9 0 010 12.728" />
                  <circle cx="6" cy="12" r="2" fill="currentColor" />
                  <line x1="8" y1="12" x2="12" y2="12" />
                </svg>
                Start Now
              </div>
            </div>
          </GlassCard>

          {/* JOIN MEETING CARD */}
          <GlassCard
            hovered={hoveredCard === "join"}
            borderColor="rgba(139,92,246,0.12)"
            glowColor="rgba(139,92,246,0.15)"
            onClick={() => setShowJoinModal(true)}
            animDelay="0.2s"
          >
            <div
              onMouseEnter={() => setHoveredCard("join")}
              onMouseLeave={() => setHoveredCard(null)}
              style={{ position: "relative", zIndex: 2 }}
            >
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "16px",
                  background:
                    "linear-gradient(135deg, rgba(139,92,246,0.2) 0%, rgba(59,130,246,0.15) 100%)",
                  border: "1px solid rgba(139,92,246,0.2)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: "20px",
                  transition: "all 0.3s ease",
                  boxShadow:
                    hoveredCard === "join"
                      ? "0 0 30px rgba(139,92,246,0.3)"
                      : "none",
                }}
              >
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#a78bfa"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4" />
                  <polyline points="10 17 15 12 10 7" />
                  <line x1="15" y1="12" x2="3" y2="12" />
                </svg>
              </div>
              <h3
                style={{
                  color: "#ffffff",
                  fontSize: "1.15rem",
                  fontWeight: 600,
                  marginBottom: "8px",
                }}
              >
                Join Meeting
              </h3>
              <p
                style={{
                  color: "rgba(255,255,255,0.4)",
                  fontSize: "0.82rem",
                  lineHeight: 1.5,
                  fontWeight: 300,
                  marginBottom: "24px",
                }}
              >
                Enter a meeting code or link to join an existing session
              </p>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "10px 20px",
                  borderRadius: "12px",
                  background:
                    "linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)",
                  color: "#fff",
                  fontSize: "0.83rem",
                  fontWeight: 600,
                  boxShadow:
                    "0 0 20px rgba(139,92,246,0.3), 0 4px 15px rgba(139,92,246,0.2)",
                }}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4" />
                  <polyline points="10 17 15 12 10 7" />
                  <line x1="15" y1="12" x2="3" y2="12" />
                </svg>
                Join Now
              </div>
            </div>
          </GlassCard>

          {/* MEETING LOCKER CARD */}
          <GlassCard
            hovered={hoveredCard === "locker"}
            borderColor="rgba(16,185,129,0.12)"
            glowColor="rgba(16,185,129,0.15)"
            onClick={() => {
              window.location.href = withUserParams(
                `${MEETING_APP_URL}/locker`,
              );
            }}
            animDelay="0.3s"
          >
            <div
              onMouseEnter={() => setHoveredCard("locker")}
              onMouseLeave={() => setHoveredCard(null)}
              style={{ position: "relative", zIndex: 2 }}
            >
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "16px",
                  background:
                    "linear-gradient(135deg, rgba(16,185,129,0.2) 0%, rgba(59,130,246,0.15) 100%)",
                  border: "1px solid rgba(16,185,129,0.2)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: "20px",
                  transition: "all 0.3s ease",
                  boxShadow:
                    hoveredCard === "locker"
                      ? "0 0 30px rgba(16,185,129,0.3)"
                      : "none",
                }}
              >
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2" />
                  <path d="M7 11V7a5 5 0 0110 0v4" />
                  <circle cx="12" cy="16" r="1" />
                </svg>
              </div>
              <h3
                style={{
                  color: "#ffffff",
                  fontSize: "1.15rem",
                  fontWeight: 600,
                  marginBottom: "8px",
                }}
              >
                Meeting Locker
              </h3>
              <p
                style={{
                  color: "rgba(255,255,255,0.4)",
                  fontSize: "0.82rem",
                  lineHeight: 1.5,
                  fontWeight: 300,
                  marginBottom: "24px",
                }}
              >
                View your saved meeting recordings and rejoin anytime
              </p>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "10px 20px",
                  borderRadius: "12px",
                  background:
                    "linear-gradient(135deg, #10b981 0%, #059669 100%)",
                  color: "#fff",
                  fontSize: "0.83rem",
                  fontWeight: 600,
                  boxShadow:
                    "0 0 20px rgba(16,185,129,0.3), 0 4px 15px rgba(16,185,129,0.2)",
                }}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2" />
                  <path d="M7 11V7a5 5 0 0110 0v4" />
                </svg>
                Open Locker
              </div>
            </div>
          </GlassCard>

          {/* SCHEDULE MEETING CARD */}
          <GlassCard
            hovered={hoveredCard === "schedule"}
            borderColor="rgba(245,158,11,0.12)"
            glowColor="rgba(245,158,11,0.15)"
            onClick={openScheduleModal}
            animDelay="0.4s"
          >
            <div
              onMouseEnter={() => setHoveredCard("schedule")}
              onMouseLeave={() => setHoveredCard(null)}
              style={{ position: "relative", zIndex: 2 }}
            >
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "16px",
                  background:
                    "linear-gradient(135deg, rgba(245,158,11,0.2) 0%, rgba(234,88,12,0.15) 100%)",
                  border: "1px solid rgba(245,158,11,0.2)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: "20px",
                  transition: "all 0.3s ease",
                  boxShadow:
                    hoveredCard === "schedule"
                      ? "0 0 30px rgba(245,158,11,0.3)"
                      : "none",
                }}
              >
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                  <path d="M8 14h.01" />
                  <path d="M12 14h.01" />
                  <path d="M16 14h.01" />
                  <path d="M8 18h.01" />
                  <path d="M12 18h.01" />
                </svg>
              </div>
              <h3
                style={{
                  color: "#ffffff",
                  fontSize: "1.15rem",
                  fontWeight: 600,
                  marginBottom: "8px",
                }}
              >
                Schedule Meeting
              </h3>
              <p
                style={{
                  color: "rgba(255,255,255,0.4)",
                  fontSize: "0.82rem",
                  lineHeight: 1.5,
                  fontWeight: 300,
                  marginBottom: "24px",
                }}
              >
                Pick a date & time and invite participants via email
              </p>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "10px 20px",
                  borderRadius: "12px",
                  background:
                    "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
                  color: "#fff",
                  fontSize: "0.83rem",
                  fontWeight: 600,
                  boxShadow:
                    "0 0 20px rgba(245,158,11,0.3), 0 4px 15px rgba(245,158,11,0.2)",
                }}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                Schedule
              </div>
            </div>
          </GlassCard>
        </div>
      </div>

      {/* ═══════ CREATE MEETING MODAL ═══════ */}
      {showCreateModal && (
        <ModalOverlay
          onClose={() => {
            setShowCreateModal(false);
            setMeetingName("");
            setCreateError("");
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              marginBottom: "8px",
            }}
          >
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "14px",
                background:
                  "linear-gradient(135deg, rgba(59,130,246,0.2), rgba(139,92,246,0.15))",
                border: "1px solid rgba(59,130,246,0.2)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#60a5fa"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="2" y="3" width="20" height="14" rx="2" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="10" y1="10" x2="14" y2="10" />
              </svg>
            </div>
            <h2
              style={{
                color: "#fff",
                fontSize: "1.25rem",
                fontWeight: 700,
                margin: 0,
              }}
            >
              Create a Meeting
            </h2>
          </div>
          <p
            style={{
              color: "rgba(255,255,255,0.4)",
              fontSize: "0.85rem",
              marginBottom: "24px",
            }}
          >
            Give your meeting a name to get started
          </p>
          <input
            type="text"
            placeholder="e.g. Team Standup, Design Review..."
            value={meetingName}
            onChange={(e) => {
              setMeetingName(e.target.value);
              setCreateError("");
            }}
            autoFocus
            onKeyDown={(e) => e.key === "Enter" && handleCreateMeeting()}
            style={{
              width: "100%",
              padding: "14px 16px",
              borderRadius: "12px",
              border: `1px solid ${createError ? "rgba(239,68,68,0.4)" : "rgba(100,180,255,0.15)"}`,
              background: "rgba(0,0,0,0.4)",
              color: "#fff",
              fontSize: "0.9rem",
              outline: "none",
              transition: "all 0.3s ease",
              boxShadow: "inset 0 3px 6px rgba(0,0,0,0.4)",
              fontFamily: "inherit",
              boxSizing: "border-box",
              letterSpacing: "0.01em",
            }}
          />
          {createError && (
            <p
              style={{
                color: "#fca5a5",
                fontSize: "0.75rem",
                margin: "8px 0 0",
              }}
            >
              {createError}
            </p>
          )}
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: "12px",
              marginTop: "24px",
            }}
          >
            <button
              onClick={() => {
                setShowCreateModal(false);
                setMeetingName("");
                setCreateError("");
              }}
              style={{
                padding: "10px 20px",
                borderRadius: "12px",
                background: "rgba(255,255,255,0.05)",
                border: "1px solid rgba(255,255,255,0.1)",
                color: "rgba(255,255,255,0.5)",
                fontSize: "0.85rem",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              onClick={handleCreateMeeting}
              disabled={isCreating}
              style={{
                padding: "10px 24px",
                borderRadius: "12px",
                border: "none",
                background: "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
                color: "#fff",
                fontSize: "0.85rem",
                fontWeight: 600,
                cursor: "pointer",
                boxShadow: "0 0 20px rgba(59,130,246,0.3)",
                opacity: isCreating ? 0.6 : 1,
              }}
            >
              {isCreating ? "Creating..." : "Create & Start"}
            </button>
          </div>
        </ModalOverlay>
      )}

      {/* ═══════ JOIN MEETING MODAL ═══════ */}
      {showJoinModal && (
        <ModalOverlay
          onClose={() => {
            setShowJoinModal(false);
            setMeetingId("");
            setJoinError("");
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              marginBottom: "8px",
            }}
          >
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "14px",
                background:
                  "linear-gradient(135deg, rgba(139,92,246,0.2), rgba(59,130,246,0.15))",
                border: "1px solid rgba(139,92,246,0.2)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#a78bfa"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4" />
                <polyline points="10 17 15 12 10 7" />
                <line x1="15" y1="12" x2="3" y2="12" />
              </svg>
            </div>
            <h2
              style={{
                color: "#fff",
                fontSize: "1.25rem",
                fontWeight: 700,
                margin: 0,
              }}
            >
              Join a Meeting
            </h2>
          </div>
          <p
            style={{
              color: "rgba(255,255,255,0.4)",
              fontSize: "0.85rem",
              marginBottom: "24px",
            }}
          >
            Enter the meeting code or link shared with you
          </p>
          <input
            type="text"
            placeholder="e.g. abc-def-ghi or paste meeting link"
            value={meetingId}
            onChange={(e) => {
              setMeetingId(e.target.value);
              setJoinError("");
            }}
            autoFocus
            onKeyDown={(e) => e.key === "Enter" && handleJoinMeeting()}
            style={{
              width: "100%",
              padding: "14px 16px",
              borderRadius: "12px",
              border: `1px solid ${joinError ? "rgba(239,68,68,0.4)" : "rgba(139,92,246,0.15)"}`,
              background: "rgba(0,0,0,0.4)",
              color: "#fff",
              fontSize: "0.9rem",
              outline: "none",
              transition: "all 0.3s ease",
              boxShadow: "inset 0 3px 6px rgba(0,0,0,0.4)",
              fontFamily: "'Inter', monospace",
              boxSizing: "border-box",
              letterSpacing: "0.05em",
            }}
          />
          {joinError && (
            <p
              style={{
                color: "#fca5a5",
                fontSize: "0.75rem",
                margin: "8px 0 0",
              }}
            >
              {joinError}
            </p>
          )}
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: "12px",
              marginTop: "24px",
            }}
          >
            <button
              onClick={() => {
                setShowJoinModal(false);
                setMeetingId("");
                setJoinError("");
              }}
              style={{
                padding: "10px 20px",
                borderRadius: "12px",
                background: "rgba(255,255,255,0.05)",
                border: "1px solid rgba(255,255,255,0.1)",
                color: "rgba(255,255,255,0.5)",
                fontSize: "0.85rem",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              onClick={handleJoinMeeting}
              style={{
                padding: "10px 24px",
                borderRadius: "12px",
                border: "none",
                background: "linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)",
                color: "#fff",
                fontSize: "0.85rem",
                fontWeight: 600,
                cursor: "pointer",
                boxShadow: "0 0 20px rgba(139,92,246,0.3)",
              }}
            >
              Join Meeting
            </button>
          </div>
        </ModalOverlay>
      )}

      {/* ═══════ SCHEDULE MEETING MODAL ═══════ */}
      {showScheduleModal && (
        <ModalOverlay
          onClose={() => {
            setShowScheduleModal(false);
            setScheduleSuccess(null);
          }}
        >
          {scheduleSuccess ? (
            /* ── Success view ── */
            <div style={{ textAlign: "center" }}>
              <div
                style={{
                  width: "64px",
                  height: "64px",
                  borderRadius: "50%",
                  background: "rgba(16,185,129,0.15)",
                  border: "1px solid rgba(16,185,129,0.3)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 20px",
                }}
              >
                <svg
                  width="32"
                  height="32"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
              <h2
                style={{
                  color: "#fff",
                  fontSize: "1.25rem",
                  fontWeight: 700,
                  marginBottom: "8px",
                }}
              >
                Meeting Scheduled!
              </h2>
              <p
                style={{
                  color: "rgba(255,255,255,0.5)",
                  fontSize: "0.85rem",
                  marginBottom: "6px",
                }}
              >
                <strong style={{ color: "#fbbf24" }}>
                  {scheduleSuccess.meeting?.title}
                </strong>
              </p>
              <p
                style={{
                  color: "rgba(255,255,255,0.4)",
                  fontSize: "0.8rem",
                  marginBottom: "16px",
                }}
              >
                {new Date(scheduleSuccess.meeting?.dateTime).toLocaleString(
                  "en-US",
                  {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  },
                )}
              </p>
              {/* ── Meeting Room Code ── */}
              {scheduleSuccess.roomId && (
                <div
                  style={{
                    background: "rgba(59,130,246,0.08)",
                    border: "1px solid rgba(59,130,246,0.2)",
                    borderRadius: "12px",
                    padding: "14px 18px",
                    marginBottom: "16px",
                  }}
                >
                  <p
                    style={{
                      color: "rgba(255,255,255,0.4)",
                      fontSize: "0.72rem",
                      margin: "0 0 6px",
                      textTransform: "uppercase",
                      letterSpacing: "0.5px",
                    }}
                  >
                    Meeting Code
                  </p>
                  <p
                    style={{
                      color: "#fbbf24",
                      fontSize: "1.3rem",
                      fontWeight: 700,
                      margin: 0,
                      letterSpacing: "2px",
                      fontFamily: "monospace",
                    }}
                  >
                    {scheduleSuccess.roomId}
                  </p>
                </div>
              )}

              {/* ── Start Meeting as Host ── */}
              {scheduleSuccess.hostUrl && (
                <button
                  onClick={() => {
                    const url = withUserParams(scheduleSuccess.hostUrl);
                    window.location.href = url;
                  }}
                  style={{
                    width: "100%",
                    padding: "14px 24px",
                    borderRadius: "14px",
                    border: "none",
                    background:
                      "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
                    color: "#fff",
                    fontSize: "0.95rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    boxShadow: "0 4px 20px rgba(59,130,246,0.35)",
                    marginBottom: "10px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    transition: "all 0.2s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = "translateY(-1px)";
                    e.currentTarget.style.boxShadow =
                      "0 6px 24px rgba(59,130,246,0.45)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = "translateY(0)";
                    e.currentTarget.style.boxShadow =
                      "0 4px 20px rgba(59,130,246,0.35)";
                  }}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                  Start Meeting as Host
                </button>
              )}

              {/* ── Copy Join Link ── */}
              {scheduleSuccess.joinUrl && (
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(scheduleSuccess.joinUrl);
                    // Brief visual feedback
                    const btn = document.getElementById("copy-join-link-btn");
                    if (btn) {
                      btn.textContent = "✓ Copied!";
                      setTimeout(() => {
                        btn.textContent = "📋 Copy Join Link for Participants";
                      }, 2000);
                    }
                  }}
                  id="copy-join-link-btn"
                  style={{
                    width: "100%",
                    padding: "10px 20px",
                    borderRadius: "12px",
                    border: "1px solid rgba(139,92,246,0.3)",
                    background: "rgba(139,92,246,0.1)",
                    color: "#a78bfa",
                    fontSize: "0.8rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    marginBottom: "16px",
                    transition: "all 0.2s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "rgba(139,92,246,0.18)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "rgba(139,92,246,0.1)";
                  }}
                >
                  📋 Copy Join Link for Participants
                </button>
              )}

              {scheduleSuccess.emailResults?.length > 0 && (
                <div style={{ marginBottom: "16px" }}>
                  <p
                    style={{
                      color: "rgba(255,255,255,0.4)",
                      fontSize: "0.78rem",
                      marginBottom: "8px",
                    }}
                  >
                    {scheduleSuccess.emailResults.filter((r) => r.sent).length >
                    0
                      ? `✉️ Invitations sent to ${scheduleSuccess.emailResults.filter((r) => r.sent).length} participant(s)`
                      : "⚠️ Could not send invitation emails"}
                    {scheduleSuccess.emailMode === "ethereal" && (
                      <span
                        style={{
                          display: "block",
                          color: "rgba(245,158,11,0.7)",
                          fontSize: "0.72rem",
                          marginTop: "4px",
                        }}
                      >
                        Using Ethereal test inbox — click preview links below to
                        view emails
                      </span>
                    )}
                  </p>
                  {/* Preview links for Ethereal emails */}
                  {scheduleSuccess.previewUrls?.length > 0 && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "6px",
                        marginTop: "8px",
                      }}
                    >
                      {scheduleSuccess.previewUrls.map((url, i) => (
                        <a
                          key={i}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            padding: "8px 14px",
                            borderRadius: "10px",
                            background: "rgba(59,130,246,0.1)",
                            border: "1px solid rgba(59,130,246,0.25)",
                            color: "#60a5fa",
                            fontSize: "0.76rem",
                            textDecoration: "none",
                            transition: "all 0.2s ease",
                            wordBreak: "break-all",
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background =
                              "rgba(59,130,246,0.18)";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background =
                              "rgba(59,130,246,0.1)";
                          }}
                        >
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
                            <polyline points="15 3 21 3 21 9" />
                            <line x1="10" y1="14" x2="21" y2="3" />
                          </svg>
                          View email #{i + 1}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <button
                onClick={() => {
                  setShowScheduleModal(false);
                  setScheduleSuccess(null);
                }}
                style={{
                  padding: "10px 28px",
                  borderRadius: "12px",
                  border: "none",
                  background:
                    "linear-gradient(135deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.04) 100%)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  color: "rgba(255,255,255,0.6)",
                  fontSize: "0.85rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Close
              </button>
            </div>
          ) : (
            /* ── Form view ── */
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  marginBottom: "8px",
                }}
              >
                <div
                  style={{
                    width: "44px",
                    height: "44px",
                    borderRadius: "14px",
                    background:
                      "linear-gradient(135deg, rgba(245,158,11,0.2), rgba(234,88,12,0.15))",
                    border: "1px solid rgba(245,158,11,0.2)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="3" y="4" width="18" height="18" rx="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                </div>
                <h2
                  style={{
                    color: "#fff",
                    fontSize: "1.25rem",
                    fontWeight: 700,
                    margin: 0,
                  }}
                >
                  Schedule a Meeting
                </h2>
              </div>
              <p
                style={{
                  color: "rgba(255,255,255,0.4)",
                  fontSize: "0.85rem",
                  marginBottom: "20px",
                }}
              >
                Set a date, time, and invite participants
              </p>

              {/* Title */}
              <label
                style={{
                  display: "block",
                  color: "rgba(255,255,255,0.5)",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  marginBottom: "6px",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                }}
              >
                Meeting Title
              </label>
              <input
                type="text"
                placeholder="e.g. Sprint Planning, 1-on-1..."
                value={scheduleTitle}
                onChange={(e) => {
                  setScheduleTitle(e.target.value);
                  setScheduleError("");
                }}
                autoFocus
                style={{
                  width: "100%",
                  padding: "12px 14px",
                  borderRadius: "10px",
                  border: "1px solid rgba(245,158,11,0.15)",
                  background: "rgba(0,0,0,0.4)",
                  color: "#fff",
                  fontSize: "0.88rem",
                  outline: "none",
                  boxShadow: "inset 0 3px 6px rgba(0,0,0,0.4)",
                  fontFamily: "inherit",
                  boxSizing: "border-box",
                  marginBottom: "14px",
                }}
              />

              {/* Description */}
              <label
                style={{
                  display: "block",
                  color: "rgba(255,255,255,0.5)",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  marginBottom: "6px",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                }}
              >
                Description (optional)
              </label>
              <input
                type="text"
                placeholder="What is this meeting about?"
                value={scheduleDesc}
                onChange={(e) => setScheduleDesc(e.target.value)}
                style={{
                  width: "100%",
                  padding: "12px 14px",
                  borderRadius: "10px",
                  border: "1px solid rgba(255,255,255,0.08)",
                  background: "rgba(0,0,0,0.4)",
                  color: "#fff",
                  fontSize: "0.88rem",
                  outline: "none",
                  boxShadow: "inset 0 3px 6px rgba(0,0,0,0.4)",
                  fontFamily: "inherit",
                  boxSizing: "border-box",
                  marginBottom: "14px",
                }}
              />

              {/* Date & Time */}
              <div
                style={{ display: "flex", gap: "12px", marginBottom: "14px" }}
              >
                <div style={{ flex: 1 }}>
                  <label
                    style={{
                      display: "block",
                      color: "rgba(255,255,255,0.5)",
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      marginBottom: "6px",
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                    }}
                  >
                    Date
                  </label>
                  <input
                    type="date"
                    value={scheduleDate}
                    onChange={(e) => setScheduleDate(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "12px 14px",
                      borderRadius: "10px",
                      border: "1px solid rgba(245,158,11,0.15)",
                      background: "rgba(0,0,0,0.4)",
                      color: "#fff",
                      fontSize: "0.88rem",
                      outline: "none",
                      boxShadow: "inset 0 3px 6px rgba(0,0,0,0.4)",
                      fontFamily: "inherit",
                      boxSizing: "border-box",
                      colorScheme: "dark",
                    }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label
                    style={{
                      display: "block",
                      color: "rgba(255,255,255,0.5)",
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      marginBottom: "6px",
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                    }}
                  >
                    Time
                  </label>
                  <div
                    style={{
                      display: "flex",
                      gap: "6px",
                      alignItems: "center",
                    }}
                  >
                    {/* Hour */}
                    <input
                      type="number"
                      min="1"
                      max="12"
                      placeholder="HH"
                      value={scheduleHour}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, "").slice(0, 2);
                        const n = parseInt(v, 10);
                        if (v === "" || (n >= 1 && n <= 12)) setScheduleHour(v);
                      }}
                      style={{
                        flex: 1,
                        padding: "12px 6px",
                        borderRadius: "10px",
                        border: "1px solid rgba(245,158,11,0.15)",
                        background: "rgba(0,0,0,0.4)",
                        color: "#fff",
                        fontSize: "0.95rem",
                        outline: "none",
                        boxShadow: "inset 0 3px 6px rgba(0,0,0,0.4)",
                        fontFamily: "inherit",
                        boxSizing: "border-box",
                        textAlign: "center",
                        MozAppearance: "textfield",
                        WebkitAppearance: "none",
                      }}
                    />
                    <span
                      style={{
                        color: "rgba(255,255,255,0.4)",
                        fontSize: "1.1rem",
                        fontWeight: 700,
                      }}
                    >
                      :
                    </span>
                    {/* Minute */}
                    <input
                      type="number"
                      min="0"
                      max="59"
                      placeholder="MM"
                      value={scheduleMinute}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, "").slice(0, 2);
                        const n = parseInt(v, 10);
                        if (v === "" || (n >= 0 && n <= 59))
                          setScheduleMinute(v);
                      }}
                      style={{
                        flex: 1,
                        padding: "12px 6px",
                        borderRadius: "10px",
                        border: "1px solid rgba(245,158,11,0.15)",
                        background: "rgba(0,0,0,0.4)",
                        color: "#fff",
                        fontSize: "0.95rem",
                        outline: "none",
                        boxShadow: "inset 0 3px 6px rgba(0,0,0,0.4)",
                        fontFamily: "inherit",
                        boxSizing: "border-box",
                        textAlign: "center",
                        MozAppearance: "textfield",
                        WebkitAppearance: "none",
                      }}
                    />
                    {/* AM / PM */}
                    <select
                      value={schedulePeriod}
                      onChange={(e) => setSchedulePeriod(e.target.value)}
                      style={{
                        width: "64px",
                        padding: "12px 6px",
                        borderRadius: "10px",
                        border: "1px solid rgba(245,158,11,0.15)",
                        background: "rgba(0,0,0,0.4)",
                        color: "#fbbf24",
                        fontSize: "0.82rem",
                        fontWeight: 700,
                        outline: "none",
                        boxShadow: "inset 0 3px 6px rgba(0,0,0,0.4)",
                        fontFamily: "inherit",
                        boxSizing: "border-box",
                        appearance: "none",
                        WebkitAppearance: "none",
                        textAlign: "center",
                        cursor: "pointer",
                        letterSpacing: "0.05em",
                      }}
                    >
                      <option value="AM" style={{ background: "#111" }}>
                        AM
                      </option>
                      <option value="PM" style={{ background: "#111" }}>
                        PM
                      </option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Participants */}
              <label
                style={{
                  display: "block",
                  color: "rgba(255,255,255,0.5)",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  marginBottom: "6px",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                }}
              >
                Invite Participants
              </label>
              <div
                style={{ display: "flex", gap: "8px", marginBottom: "10px" }}
              >
                <input
                  type="email"
                  placeholder="participant@email.com"
                  value={scheduleEmailInput}
                  onChange={(e) => {
                    setScheduleEmailInput(e.target.value);
                    setScheduleError("");
                  }}
                  onKeyDown={(e) =>
                    e.key === "Enter" &&
                    (e.preventDefault(), addScheduleParticipant())
                  }
                  style={{
                    flex: 1,
                    padding: "10px 14px",
                    borderRadius: "10px",
                    border: "1px solid rgba(255,255,255,0.08)",
                    background: "rgba(0,0,0,0.4)",
                    color: "#fff",
                    fontSize: "0.85rem",
                    outline: "none",
                    boxShadow: "inset 0 3px 6px rgba(0,0,0,0.4)",
                    fontFamily: "inherit",
                    boxSizing: "border-box",
                  }}
                />
                <button
                  onClick={addScheduleParticipant}
                  type="button"
                  style={{
                    padding: "10px 16px",
                    borderRadius: "10px",
                    border: "none",
                    background:
                      "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
                    color: "#fff",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  Add
                </button>
              </div>

              {/* Participant Chips */}
              {scheduleParticipants.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "8px",
                    marginBottom: "14px",
                    maxHeight: "100px",
                    overflowY: "auto",
                  }}
                >
                  {scheduleParticipants.map((pe) => (
                    <span
                      key={pe}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "5px 12px",
                        borderRadius: "999px",
                        background: "rgba(245,158,11,0.12)",
                        border: "1px solid rgba(245,158,11,0.25)",
                        color: "#fbbf24",
                        fontSize: "0.78rem",
                      }}
                    >
                      {pe}
                      <span
                        onClick={() => removeScheduleParticipant(pe)}
                        style={{
                          cursor: "pointer",
                          opacity: 0.6,
                          fontSize: "1rem",
                          lineHeight: 1,
                        }}
                      >
                        &times;
                      </span>
                    </span>
                  ))}
                </div>
              )}

              {/* Error */}
              {scheduleError && (
                <p
                  style={{
                    color: "#fca5a5",
                    fontSize: "0.75rem",
                    margin: "0 0 10px",
                  }}
                >
                  {scheduleError}
                </p>
              )}

              {/* Actions */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "12px",
                  marginTop: "10px",
                }}
              >
                <button
                  onClick={() => {
                    setShowScheduleModal(false);
                    setScheduleSuccess(null);
                  }}
                  style={{
                    padding: "10px 20px",
                    borderRadius: "12px",
                    background: "rgba(255,255,255,0.05)",
                    border: "1px solid rgba(255,255,255,0.1)",
                    color: "rgba(255,255,255,0.5)",
                    fontSize: "0.85rem",
                    fontWeight: 500,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleScheduleMeeting}
                  disabled={isScheduling}
                  style={{
                    padding: "10px 24px",
                    borderRadius: "12px",
                    border: "none",
                    background:
                      "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
                    color: "#fff",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    boxShadow: "0 0 20px rgba(245,158,11,0.3)",
                    opacity: isScheduling ? 0.6 : 1,
                  }}
                >
                  {isScheduling ? "Scheduling..." : "Schedule & Send Invites"}
                </button>
              </div>
            </>
          )}
        </ModalOverlay>
      )}

      {/* ─── CSS KEYFRAMES ─── */}
      <style>{`
        @keyframes dashFadeIn {
          from { opacity: 0; transform: translateY(16px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes dashParticleRise {
          0% { opacity: 0; transform: translateY(0) scale(0.5); }
          15% { opacity: 0.8; }
          85% { opacity: 0.2; }
          100% { opacity: 0; transform: translateY(-100vh) scale(1.2); }
        }
        @keyframes orbFloat {
          0%, 100% { transform: translate(0, 0) scale(1); }
          33% { transform: translate(20px, -30px) scale(1.1); }
          66% { transform: translate(-15px, 15px) scale(0.95); }
        }
        @keyframes dashGradientShift {
          0%, 100% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
        }
        @media (max-width: 900px) {
          div[style*="grid-template-columns: repeat(2"] {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
};

export default Dashboard;
