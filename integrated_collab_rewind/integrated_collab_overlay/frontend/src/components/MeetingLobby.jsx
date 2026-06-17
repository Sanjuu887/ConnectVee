import { useState, useEffect, useRef } from "react";
import { useParams, useSearchParams, useNavigate } from "react-router-dom";
import {
  Users,
  Accessibility,
  Monitor,
  Clock,
  CheckCircle,
  XCircle,
  ArrowLeft,
  Sparkles,
  Shield,
} from "lucide-react";
import { BACKEND_URL, LOGIN_APP_URL } from "../config/networkConfig";

export default function MeetingLobby() {
  const { roomId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // Read user info from URL params (passed from Dashboard)
  const userName =
    searchParams.get("name") || searchParams.get("initials") || "Guest";
  const userInitials =
    searchParams.get("initials") || userName.charAt(0).toUpperCase();

  const [step, setStep] = useState("loading"); // "loading" | "mode-select" | "waiting" | "approved" | "rejected"
  const [meetingName, setMeetingName] = useState("");
  const [hostName, setHostName] = useState("");
  const [selectedMode, setSelectedMode] = useState(null); // "normal" | "inclusive"
  const [lobbyUserId] = useState(`guest-${Date.now().toString(36).slice(-6)}`);
  const pollRef = useRef(null);
  const [dots, setDots] = useState("");

  // Animate waiting dots
  useEffect(() => {
    if (step !== "waiting") return;
    const iv = setInterval(() => {
      setDots((d) => (d.length >= 3 ? "" : d + "."));
    }, 500);
    return () => clearInterval(iv);
  }, [step]);

  // Check if room exists on mount
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/room/${roomId}`);
        const data = await res.json();
        if (data.exists) {
          setMeetingName(data.meeting_name || "Meeting");
          setHostName(data.host || "Host");
          setStep("mode-select");
        } else {
          setStep("not-found");
        }
      } catch {
        setStep("not-found");
      }
    })();
  }, [roomId]);

  // Submit join request
  const handleRequestJoin = async () => {
    if (!selectedMode) return;
    try {
      const res = await fetch(`${BACKEND_URL}/room/${roomId}/request-join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_name: userName,
          user_id: lobbyUserId,
          mode: selectedMode,
        }),
      });
      const data = await res.json();
      if (data.status === "pending") {
        setStep("waiting");
        startPolling();
      } else if (data.status === "room_not_found") {
        setStep("not-found");
      }
    } catch {
      setStep("not-found");
    }
  };

  // Poll for approval/rejection
  const startPolling = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(
          `${BACKEND_URL}/room/${roomId}/check-approval/${lobbyUserId}`,
        );
        const data = await res.json();
        if (data.status === "approved") {
          clearInterval(pollRef.current);
          setStep("approved");
          // After short animation, redirect to meeting
          setTimeout(() => {
            const allParams = new URLSearchParams(searchParams);
            navigate(
              `/join/${roomId}?${allParams.toString()}&mode=${selectedMode}&lobby_approved=true&lobby_user=${lobbyUserId}`,
              { replace: true },
            );
          }, 1500);
        } else if (data.status === "rejected") {
          clearInterval(pollRef.current);
          setStep("rejected");
        }
      } catch {}
    }, 2000);
  };

  // Cleanup
  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const goBack = () => {
    window.location.href = `${LOGIN_APP_URL}/dashboard`;
  };

  // ─────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────

  return (
    <div style={styles.page}>
      {/* Background effects */}
      <div style={styles.grid} />
      <div style={styles.orb1} />
      <div style={styles.orb2} />
      <div style={styles.orb3} />

      {/* Floating particles */}
      {[
        { left: "10%", delay: "0s", dur: "14s", size: "4px" },
        { left: "25%", delay: "2s", dur: "18s", size: "3px" },
        { left: "50%", delay: "4s", dur: "16s", size: "5px" },
        { left: "75%", delay: "1s", dur: "20s", size: "3px" },
        { left: "88%", delay: "5s", dur: "15s", size: "4px" },
      ].map((p, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: p.left,
            bottom: "-10px",
            width: p.size,
            height: p.size,
            borderRadius: "50%",
            background:
              "radial-gradient(circle, rgba(100,180,255,0.7) 0%, transparent 70%)",
            boxShadow: `0 0 ${parseInt(p.size) * 2}px rgba(100,180,255,0.4)`,
            animation: `lobbyParticleRise ${p.dur} ease-in-out infinite`,
            animationDelay: p.delay,
            opacity: 0,
            pointerEvents: "none",
          }}
        />
      ))}

      {/* ── LOADING ── */}
      {step === "loading" && (
        <div style={styles.card}>
          <div style={styles.spinner} />
          <p style={{ color: "rgba(255,255,255,0.5)", marginTop: 16 }}>
            Checking meeting...
          </p>
        </div>
      )}

      {/* ── NOT FOUND ── */}
      {step === "not-found" && (
        <div style={styles.card}>
          <XCircle size={48} style={{ color: "#f87171", marginBottom: 16 }} />
          <h2 style={styles.title}>Meeting Not Found</h2>
          <p style={styles.subtitle}>
            The meeting code <span style={styles.codeHighlight}>{roomId}</span>{" "}
            doesn't exist or has ended.
          </p>
          <button onClick={goBack} style={styles.primaryBtn}>
            <ArrowLeft size={18} /> Go Back to Dashboard
          </button>
        </div>
      )}

      {/* ── MODE SELECTION ── */}
      {step === "mode-select" && (
        <div style={{ ...styles.card, maxWidth: 620 }}>
          {/* Light sweep */}
          <div style={styles.lightSweep} />

          {/* Header */}
          <div
            style={{
              textAlign: "center",
              marginBottom: 28,
              position: "relative",
              zIndex: 2,
            }}
          >
            <div style={styles.iconBadge}>
              <Users size={28} style={{ color: "#fff" }} />
            </div>
            <h1 style={styles.title}>Join "{meetingName}"</h1>
            <p style={styles.subtitle}>
              Hosted by{" "}
              <span style={{ color: "rgba(59,130,246,0.9)" }}>{hostName}</span>
            </p>
            <p style={styles.codeLabel}>
              Room Code: <span style={styles.codeHighlight}>{roomId}</span>
            </p>
          </div>

          {/* Mode cards */}
          <p
            style={{
              ...styles.subtitle,
              textAlign: "center",
              marginBottom: 20,
            }}
          >
            Choose your meeting experience
          </p>

          <div style={styles.modeGrid}>
            {/* Normal Mode */}
            <button
              onClick={() => setSelectedMode("normal")}
              style={{
                ...styles.modeCard,
                borderColor:
                  selectedMode === "normal"
                    ? "rgba(59,130,246,0.5)"
                    : "rgba(255,255,255,0.08)",
                background:
                  selectedMode === "normal"
                    ? "rgba(59,130,246,0.08)"
                    : "rgba(255,255,255,0.02)",
                boxShadow:
                  selectedMode === "normal"
                    ? "0 0 30px rgba(59,130,246,0.15), inset 0 1px 0 rgba(59,130,246,0.2)"
                    : "none",
              }}
            >
              {selectedMode === "normal" && <div style={styles.selectedDot} />}
              <div
                style={{
                  ...styles.modeIcon,
                  background:
                    selectedMode === "normal"
                      ? "linear-gradient(135deg, #3b82f6, #6366f1)"
                      : "rgba(255,255,255,0.06)",
                }}
              >
                <Monitor
                  size={24}
                  style={{
                    color:
                      selectedMode === "normal"
                        ? "#fff"
                        : "rgba(255,255,255,0.5)",
                  }}
                />
              </div>
              <h3 style={styles.modeTitle}>Normal Mode</h3>
              <p style={styles.modeDesc}>
                Standard meeting experience with video, audio, chat, screen
                share, and all collaboration features.
              </p>
              <div style={styles.modeFeatures}>
                <span style={styles.featureTag}>HD Video</span>
                <span style={styles.featureTag}>Screen Recording</span>
                <span style={styles.featureTag}>Chat</span>
                <span style={styles.featureTag}>AI Assistant</span>
              </div>
            </button>

            {/* Inclusive Mode */}
            <button
              onClick={() => setSelectedMode("inclusive")}
              style={{
                ...styles.modeCard,
                borderColor:
                  selectedMode === "inclusive"
                    ? "rgba(139,92,246,0.5)"
                    : "rgba(255,255,255,0.08)",
                background:
                  selectedMode === "inclusive"
                    ? "rgba(139,92,246,0.08)"
                    : "rgba(255,255,255,0.02)",
                boxShadow:
                  selectedMode === "inclusive"
                    ? "0 0 30px rgba(139,92,246,0.15), inset 0 1px 0 rgba(139,92,246,0.2)"
                    : "none",
              }}
            >
              {selectedMode === "inclusive" && (
                <div style={{ ...styles.selectedDot, background: "#8b5cf6" }} />
              )}
              <div
                style={{
                  ...styles.modeIcon,
                  background:
                    selectedMode === "inclusive"
                      ? "linear-gradient(135deg, #8b5cf6, #a855f7)"
                      : "rgba(255,255,255,0.06)",
                }}
              >
                <Accessibility
                  size={24}
                  style={{
                    color:
                      selectedMode === "inclusive"
                        ? "#fff"
                        : "rgba(255,255,255,0.5)",
                  }}
                />
              </div>
              <h3 style={styles.modeTitle}>Inclusive Mode</h3>
              <p style={styles.modeDesc}>
                Enhanced accessibility with sign language recognition, live
                captions, high contrast, and assistive features.
              </p>
              <div style={styles.modeFeatures}>
                <span
                  style={{
                    ...styles.featureTag,
                    borderColor: "rgba(139,92,246,0.3)",
                  }}
                >
                  Sign Language
                </span>
                <span
                  style={{
                    ...styles.featureTag,
                    borderColor: "rgba(139,92,246,0.3)",
                  }}
                >
                  Live Captions
                </span>
                <span
                  style={{
                    ...styles.featureTag,
                    borderColor: "rgba(139,92,246,0.3)",
                  }}
                >
                  High Contrast
                </span>
                <span
                  style={{
                    ...styles.featureTag,
                    borderColor: "rgba(139,92,246,0.3)",
                  }}
                >
                  Text-to-Speech
                </span>
              </div>
            </button>
          </div>

          {/* Action buttons */}
          <div
            style={{
              marginTop: 28,
              display: "flex",
              flexDirection: "column",
              gap: 10,
              position: "relative",
              zIndex: 2,
            }}
          >
            <button
              onClick={handleRequestJoin}
              disabled={!selectedMode}
              style={{
                ...styles.primaryBtn,
                opacity: selectedMode ? 1 : 0.4,
                cursor: selectedMode ? "pointer" : "not-allowed",
                background:
                  selectedMode === "inclusive"
                    ? "linear-gradient(135deg, #8b5cf6 0%, #a855f7 100%)"
                    : "linear-gradient(135deg, #3b82f6 0%, #6366f1 100%)",
                boxShadow:
                  selectedMode === "inclusive"
                    ? "0 4px 20px rgba(139,92,246,0.35), 0 0 40px rgba(139,92,246,0.1)"
                    : "0 4px 20px rgba(59,130,246,0.35), 0 0 40px rgba(59,130,246,0.1)",
              }}
            >
              <Shield size={18} /> Ask to Join
            </button>
            <button onClick={goBack} style={styles.ghostBtn}>
              Go Back
            </button>
          </div>
        </div>
      )}

      {/* ── WAITING FOR APPROVAL ── */}
      {step === "waiting" && (
        <div style={styles.card}>
          <div style={styles.lightSweep} />
          <div style={{ position: "relative", zIndex: 2, textAlign: "center" }}>
            {/* Animated ring */}
            <div style={styles.waitingRingOuter}>
              <div style={styles.waitingRingInner}>
                <Clock size={32} style={{ color: "#3b82f6" }} />
              </div>
            </div>

            <h2 style={styles.title}>Asking to Join{dots}</h2>
            <p style={styles.subtitle}>Waiting for the host to let you in</p>

            <div style={styles.infoBox}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={styles.infoLabel}>Meeting:</span>
                <span style={styles.infoValue}>{meetingName}</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={styles.infoLabel}>Mode:</span>
                <span
                  style={{
                    ...styles.infoValue,
                    color: selectedMode === "inclusive" ? "#a78bfa" : "#60a5fa",
                  }}
                >
                  {selectedMode === "inclusive" ? "♿ Inclusive" : "🖥️ Normal"}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={styles.infoLabel}>Joining as:</span>
                <span style={styles.infoValue}>{userName}</span>
              </div>
            </div>

            <div style={styles.pulseBar}>
              <div style={styles.pulseBarInner} />
            </div>

            <button
              onClick={() => {
                if (pollRef.current) clearInterval(pollRef.current);
                setStep("mode-select");
                setSelectedMode(null);
              }}
              style={{ ...styles.ghostBtn, marginTop: 16 }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ── APPROVED ── */}
      {step === "approved" && (
        <div style={styles.card}>
          <div style={{ textAlign: "center", position: "relative", zIndex: 2 }}>
            <div style={styles.approvedIcon}>
              <CheckCircle size={48} style={{ color: "#34d399" }} />
            </div>
            <h2 style={{ ...styles.title, color: "#34d399" }}>You're In!</h2>
            <p style={styles.subtitle}>Joining the meeting now...</p>
            <div style={styles.approvedSpinner} />
          </div>
        </div>
      )}

      {/* ── REJECTED ── */}
      {step === "rejected" && (
        <div style={styles.card}>
          <div style={{ textAlign: "center", position: "relative", zIndex: 2 }}>
            <XCircle size={48} style={{ color: "#f87171", marginBottom: 16 }} />
            <h2 style={styles.title}>Request Declined</h2>
            <p style={styles.subtitle}>
              The host has declined your request to join this meeting.
            </p>
            <button
              onClick={goBack}
              style={{ ...styles.primaryBtn, marginTop: 20 }}
            >
              <ArrowLeft size={18} /> Back to Dashboard
            </button>
          </div>
        </div>
      )}

      {/* Keyframes */}
      <style>{`
        @keyframes lobbyParticleRise {
          0% { opacity: 0; transform: translateY(0) scale(0.5); }
          15% { opacity: 0.8; }
          85% { opacity: 0.2; }
          100% { opacity: 0; transform: translateY(-100vh) scale(1.2); }
        }
        @keyframes lobbyFadeIn {
          from { opacity: 0; transform: translateY(20px) scale(0.97); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes lobbyOrbFloat {
          0%, 100% { transform: translate(0, 0) scale(1); }
          33% { transform: translate(20px, -30px) scale(1.1); }
          66% { transform: translate(-15px, 15px) scale(0.95); }
        }
        @keyframes lobbySweep {
          0%, 100% { transform: translateX(-100%) rotate(25deg); }
          50% { transform: translateX(100%) rotate(25deg); }
        }
        @keyframes lobbySpinRing {
          to { transform: rotate(360deg); }
        }
        @keyframes lobbyPulseBar {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(200%); }
        }
        @keyframes lobbyPulseScale {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.1); opacity: 0.8; }
        }
        @keyframes lobbyApprovedPop {
          0% { transform: scale(0.5); opacity: 0; }
          60% { transform: scale(1.15); }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes lobbySpin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}

// ─────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────

const styles = {
  page: {
    minHeight: "100vh",
    background:
      "linear-gradient(135deg, #000000 0%, #060612 30%, #0a0a1a 60%, #000000 100%)",
    position: "relative",
    overflow: "hidden",
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "20px",
  },
  grid: {
    position: "absolute",
    inset: 0,
    backgroundImage:
      "linear-gradient(rgba(100,180,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(100,180,255,0.03) 1px, transparent 1px)",
    backgroundSize: "60px 60px",
    pointerEvents: "none",
  },
  orb1: {
    position: "absolute",
    top: "-8%",
    left: "-4%",
    width: 500,
    height: 500,
    borderRadius: "50%",
    background:
      "radial-gradient(circle, rgba(59,130,246,0.12) 0%, transparent 70%)",
    filter: "blur(60px)",
    opacity: 0.5,
    animation: "lobbyOrbFloat 12s ease-in-out infinite",
    pointerEvents: "none",
  },
  orb2: {
    position: "absolute",
    top: "55%",
    left: "72%",
    width: 400,
    height: 400,
    borderRadius: "50%",
    background:
      "radial-gradient(circle, rgba(139,92,246,0.08) 0%, transparent 70%)",
    filter: "blur(60px)",
    opacity: 0.4,
    animation: "lobbyOrbFloat 12s ease-in-out infinite 3s",
    pointerEvents: "none",
  },
  orb3: {
    position: "absolute",
    top: "25%",
    left: "50%",
    width: 350,
    height: 350,
    borderRadius: "50%",
    background:
      "radial-gradient(circle, rgba(59,130,246,0.06) 0%, transparent 70%)",
    filter: "blur(60px)",
    opacity: 0.4,
    animation: "lobbyOrbFloat 12s ease-in-out infinite 6s",
    pointerEvents: "none",
  },
  card: {
    position: "relative",
    zIndex: 10,
    width: "92%",
    maxWidth: 520,
    borderRadius: 28,
    background:
      "linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 100%)",
    backdropFilter: "blur(24px)",
    WebkitBackdropFilter: "blur(24px)",
    border: "1px solid rgba(100,180,255,0.12)",
    boxShadow:
      "0 25px 80px rgba(0,0,0,0.5), 0 0 40px rgba(59,130,246,0.08), inset 0 1px 0 rgba(255,255,255,0.08)",
    padding: "40px 36px 36px",
    animation: "lobbyFadeIn 0.6s ease-out both",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
  },
  lightSweep: {
    position: "absolute",
    top: "-100%",
    left: "-50%",
    width: "200%",
    height: "100%",
    background:
      "linear-gradient(90deg, transparent, rgba(255,255,255,0.04), transparent)",
    transform: "rotate(25deg)",
    animation: "lobbySweep 8s ease-in-out infinite",
    pointerEvents: "none",
  },
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: 16,
    background: "linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    margin: "0 auto 16px",
    boxShadow:
      "0 0 30px rgba(59,130,246,0.35), 0 8px 24px rgba(139,92,246,0.2)",
  },
  title: {
    fontSize: "1.45rem",
    fontWeight: 700,
    color: "#fff",
    margin: "0 0 6px",
    letterSpacing: "-0.02em",
  },
  subtitle: {
    fontSize: "0.85rem",
    color: "rgba(255,255,255,0.4)",
    margin: "0 0 4px",
  },
  codeLabel: {
    fontSize: "0.7rem",
    color: "rgba(255,255,255,0.3)",
    margin: "10px 0 0",
    fontFamily: "'SF Mono', 'Fira Code', monospace",
    letterSpacing: "0.06em",
  },
  codeHighlight: {
    color: "rgba(59,130,246,0.7)",
    fontFamily: "'SF Mono', 'Fira Code', monospace",
    padding: "2px 8px",
    borderRadius: 6,
    background: "rgba(59,130,246,0.08)",
    border: "1px solid rgba(59,130,246,0.15)",
    letterSpacing: "0.1em",
  },
  modeGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 14,
    width: "100%",
    position: "relative",
    zIndex: 2,
  },
  modeCard: {
    position: "relative",
    padding: "24px 18px 20px",
    borderRadius: 18,
    border: "1px solid rgba(255,255,255,0.08)",
    cursor: "pointer",
    transition: "all 0.3s ease",
    textAlign: "center",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 10,
    outline: "none",
  },
  selectedDot: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 10,
    height: 10,
    borderRadius: "50%",
    background: "#3b82f6",
    boxShadow: "0 0 10px rgba(59,130,246,0.6)",
  },
  modeIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "all 0.3s ease",
  },
  modeTitle: {
    fontSize: "0.95rem",
    fontWeight: 700,
    color: "#fff",
    margin: 0,
    letterSpacing: "-0.01em",
  },
  modeDesc: {
    fontSize: "0.7rem",
    color: "rgba(255,255,255,0.35)",
    margin: 0,
    lineHeight: 1.5,
  },
  modeFeatures: {
    display: "flex",
    flexWrap: "wrap",
    gap: 6,
    justifyContent: "center",
    marginTop: 4,
  },
  featureTag: {
    fontSize: "0.6rem",
    color: "rgba(255,255,255,0.45)",
    padding: "3px 8px",
    borderRadius: 6,
    border: "1px solid rgba(59,130,246,0.2)",
    background: "rgba(255,255,255,0.02)",
    letterSpacing: "0.03em",
  },
  primaryBtn: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    background: "linear-gradient(135deg, #3b82f6 0%, #6366f1 100%)",
    color: "#fff",
    fontWeight: 600,
    fontSize: "0.9rem",
    padding: "16px",
    borderRadius: 14,
    border: "none",
    cursor: "pointer",
    boxShadow:
      "0 4px 20px rgba(59,130,246,0.35), 0 0 40px rgba(59,130,246,0.1)",
    transition: "all 0.3s ease",
  },
  ghostBtn: {
    width: "100%",
    background: "transparent",
    border: "none",
    color: "rgba(255,255,255,0.3)",
    fontSize: "0.85rem",
    padding: 10,
    cursor: "pointer",
    transition: "color 0.2s",
  },
  // Waiting screen
  waitingRingOuter: {
    width: 90,
    height: 90,
    borderRadius: "50%",
    border: "3px solid rgba(59,130,246,0.15)",
    borderTopColor: "#3b82f6",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    margin: "0 auto 24px",
    animation: "lobbySpinRing 2s linear infinite",
  },
  waitingRingInner: {
    width: 60,
    height: 60,
    borderRadius: "50%",
    background: "rgba(59,130,246,0.08)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  infoBox: {
    marginTop: 20,
    padding: "16px 20px",
    borderRadius: 14,
    background: "rgba(255,255,255,0.02)",
    border: "1px solid rgba(255,255,255,0.06)",
    display: "flex",
    flexDirection: "column",
    gap: 10,
    width: "100%",
    maxWidth: 320,
  },
  infoLabel: {
    fontSize: "0.72rem",
    color: "rgba(255,255,255,0.3)",
    minWidth: 70,
    textAlign: "right",
  },
  infoValue: {
    fontSize: "0.8rem",
    color: "rgba(255,255,255,0.8)",
    fontWeight: 500,
  },
  pulseBar: {
    marginTop: 24,
    width: "100%",
    maxWidth: 240,
    height: 3,
    borderRadius: 2,
    background: "rgba(255,255,255,0.04)",
    overflow: "hidden",
    marginLeft: "auto",
    marginRight: "auto",
  },
  pulseBarInner: {
    width: "40%",
    height: "100%",
    borderRadius: 2,
    background: "linear-gradient(90deg, transparent, #3b82f6, transparent)",
    animation: "lobbyPulseBar 1.8s ease-in-out infinite",
  },
  // Approved screen
  approvedIcon: {
    animation: "lobbyApprovedPop 0.5s ease-out both",
    marginBottom: 12,
  },
  approvedSpinner: {
    width: 24,
    height: 24,
    border: "2px solid rgba(52,211,153,0.2)",
    borderTop: "2px solid #34d399",
    borderRadius: "50%",
    animation: "lobbySpin 0.8s linear infinite",
    margin: "16px auto 0",
  },
  spinner: {
    width: 40,
    height: 40,
    border: "3px solid rgba(59,130,246,0.15)",
    borderTop: "3px solid #3b82f6",
    borderRadius: "50%",
    animation: "lobbySpin 0.8s linear infinite",
  },
};
