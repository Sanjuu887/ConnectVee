import React, { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import Button from "../common/Button";
import Alert from "../common/Alert";
import { getAuth, sendEmailVerification } from "firebase/auth";

const EmailVerification = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { email } = location.state || {};

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [checking, setChecking] = useState(false);
  const pollRef = useRef(null);

  useEffect(() => {
    if (!email) {
      navigate("/signup");
      return;
    }

    // Poll Firebase every 3 seconds to check if the user clicked the link
    pollRef.current = setInterval(async () => {
      const auth = getAuth();
      const user = auth.currentUser;
      if (user) {
        await user.reload();
        if (user.emailVerified) {
          clearInterval(pollRef.current);
          setSuccess("Email verified! Redirecting to dashboard...");
          // Merge with existing stored data (has firstName, lastName, initials from signup)
          const existing = JSON.parse(
            localStorage.getItem("connectvee_user") || "{}",
          );
          const displayName = user.displayName || existing.displayName || "";
          const names = displayName.split(" ");
          const initials =
            existing.initials ||
            (
              (names[0]?.[0] || "") +
              (names.length > 1 ? names[names.length - 1][0] : "")
            ).toUpperCase() ||
            "U";
          localStorage.setItem(
            "connectvee_user",
            JSON.stringify({
              ...existing,
              email: user.email,
              uid: user.uid,
              displayName,
              initials,
              verified: true,
            }),
          );
          setTimeout(() => {
            window.location.href =
              import.meta.env.VITE_MEETING_APP_URL ||
              `http://${window.location.hostname}:5174`;
          }, 1500);
        }
      }
    }, 3000);

    return () => clearInterval(pollRef.current);
  }, [email, navigate]);

  // Cooldown timer for resend button
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleResend = async () => {
    setError("");
    const auth = getAuth();
    const user = auth.currentUser;
    if (!user) {
      setError("Session expired. Please sign up again.");
      return;
    }
    try {
      await sendEmailVerification(user);
      setSuccess("Verification email resent! Check your inbox.");
      setResendCooldown(60);
    } catch (err) {
      if (err.code === "auth/too-many-requests") {
        setError(
          "Too many requests. Please wait a moment before trying again.",
        );
      } else {
        setError(err.message || "Failed to resend email.");
      }
    }
  };

  const handleCheckNow = async () => {
    setChecking(true);
    setError("");
    const auth = getAuth();
    const user = auth.currentUser;
    if (user) {
      await user.reload();
      if (user.emailVerified) {
        setSuccess("Email verified! Redirecting to dashboard...");
        clearInterval(pollRef.current);
        // Merge with existing stored data (has firstName, lastName, initials from signup)
        const existing = JSON.parse(
          localStorage.getItem("connectvee_user") || "{}",
        );
        const displayName = user.displayName || existing.displayName || "";
        const names = displayName.split(" ");
        const initials =
          existing.initials ||
          (
            (names[0]?.[0] || "") +
            (names.length > 1 ? names[names.length - 1][0] : "")
          ).toUpperCase() ||
          "U";
        localStorage.setItem(
          "connectvee_user",
          JSON.stringify({
            ...existing,
            email: user.email,
            uid: user.uid,
            displayName,
            initials,
            verified: true,
          }),
        );
        setTimeout(() => {
          window.location.href =
            import.meta.env.VITE_MEETING_APP_URL ||
            `http://${window.location.hostname}:5174`;
        }, 1500);
      } else {
        setError(
          "Email not verified yet. Please click the link in your email.",
        );
      }
    }
    setChecking(false);
  };

  return (
    <div className="min-h-screen bg-black flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-8 shadow-2xl">
          {/* Icon */}
          <div className="text-center mb-6">
            <div className="w-16 h-16 bg-white/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg
                className="w-8 h-8 text-white"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                />
              </svg>
            </div>
            <h1 className="text-3xl font-bold text-white mb-2">
              Check Your Email
            </h1>
            <p className="text-white/60">We sent a verification link to</p>
            <p className="text-white font-medium mt-1">{email}</p>
          </div>

          {error && (
            <Alert message={error} type="error" onClose={() => setError("")} />
          )}
          {success && <Alert message={success} type="success" />}

          {/* Instructions */}
          <div className="space-y-4 mb-6">
            <div className="bg-white/5 rounded-lg p-4 border border-white/10">
              <div className="flex items-start gap-3">
                <span className="text-lg mt-0.5">1️⃣</span>
                <p className="text-white/70 text-sm">
                  Open your email inbox and find the message from{" "}
                  <strong className="text-white/90">ConnectVee</strong>
                </p>
              </div>
            </div>
            <div className="bg-white/5 rounded-lg p-4 border border-white/10">
              <div className="flex items-start gap-3">
                <span className="text-lg mt-0.5">2️⃣</span>
                <p className="text-white/70 text-sm">
                  Click the{" "}
                  <strong className="text-white/90">verification link</strong>{" "}
                  in the email
                </p>
              </div>
            </div>
            <div className="bg-white/5 rounded-lg p-4 border border-white/10">
              <div className="flex items-start gap-3">
                <span className="text-lg mt-0.5">3️⃣</span>
                <p className="text-white/70 text-sm">
                  Come back here — this page will{" "}
                  <strong className="text-white/90">
                    automatically detect
                  </strong>{" "}
                  verification
                </p>
              </div>
            </div>
          </div>

          {/* Waiting indicator */}
          {!success && (
            <div className="flex items-center justify-center gap-2 mb-6 text-white/40 text-sm">
              <svg
                className="animate-spin h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
              Waiting for email verification...
            </div>
          )}

          {/* Check Now button */}
          <Button
            variant="primary"
            onClick={handleCheckNow}
            disabled={checking || !!success}
          >
            {checking ? "Checking..." : "I've Verified — Check Now"}
          </Button>

          {/* Resend */}
          <div className="mt-6 text-center">
            <p className="text-white/60 text-sm">
              Didn't receive the email?{" "}
              {resendCooldown > 0 ? (
                <span className="text-white/40">
                  Resend in {resendCooldown}s
                </span>
              ) : (
                <button
                  className="text-white hover:underline font-medium"
                  onClick={handleResend}
                >
                  Resend Email
                </button>
              )}
            </p>
            <p className="text-white/40 text-xs mt-2">
              Check your spam folder if you don't see it
            </p>
          </div>
        </div>

        {/* Back Link */}
        <div className="mt-6 text-center">
          <button
            onClick={() => navigate("/signup")}
            className="text-white/60 hover:text-white text-sm transition-colors"
          >
            ← Back to Sign Up
          </button>
        </div>
      </div>
    </div>
  );
};

export default EmailVerification;
