import React, { useState } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { FcGoogle } from "react-icons/fc";
import FuturisticBackground from "./FuturisticBackground";
import {
  signInWithEmail,
  signInWithGoogle,
  signInWithMicrosoft,
  validatePassword,
} from "../../services/authService";

const SignInPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // If user came from an email invite, redirect to meeting after login
  const redirectAfterLogin = () => {
    const redirect = searchParams.get("redirect");
    if (redirect === "meeting") {
      const room = searchParams.get("room") || "";
      const name = searchParams.get("name") || "Participant";
      const meetingUrl = `http://${window.location.hostname}:5174/lobby/${room}?name=${encodeURIComponent(name)}`;
      window.location.href = meetingUrl;
    } else {
      navigate("/dashboard");
    }
  };
  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });
  const [error, setError] = useState("");
  const [passwordErrors, setPasswordErrors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setError("");
    if (name === "password") {
      setPasswordErrors([]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setPasswordErrors([]);

    const pwdErrors = validatePassword(formData.password);
    if (pwdErrors.length > 0) {
      setPasswordErrors(pwdErrors);
      return;
    }

    setLoading(true);
    const result = await signInWithEmail(formData.email, formData.password);
    setLoading(false);

    if (result.success) {
      const displayName = result.user?.displayName || formData.email;
      const nameParts = displayName.trim().split(/\s+/);
      localStorage.setItem(
        "connectvee_user",
        JSON.stringify({
          email: formData.email,
          uid: result.user?.uid,
          displayName: displayName,
          firstName: nameParts[0] || "",
          lastName: nameParts.length > 1 ? nameParts.slice(1).join(" ") : "",
          initials: getInitials(displayName),
          provider: "email",
        }),
      );
      redirectAfterLogin();
    } else {
      setError(result.message);
      setFailedAttempts((prev) => prev + 1);
    }
  };

  const getInitials = (displayName) => {
    if (!displayName) return "U";
    const parts = displayName.trim().split(/\s+/);
    const first = parts[0]?.[0] || "";
    const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
    return (first + last).toUpperCase() || "U";
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    const result = await signInWithGoogle();
    setLoading(false);

    if (result.success) {
      const displayName = result.user?.displayName || "";
      const nameParts = displayName.trim().split(/\s+/);
      localStorage.setItem(
        "connectvee_user",
        JSON.stringify({
          email: result.user?.email,
          uid: result.user?.uid,
          displayName: displayName,
          firstName: nameParts[0] || "",
          lastName: nameParts.length > 1 ? nameParts.slice(1).join(" ") : "",
          initials: getInitials(displayName),
          photoURL: result.user?.photoURL || null,
          provider: "google",
        }),
      );
      redirectAfterLogin();
    } else {
      setError(result.message);
    }
  };

  const handleMicrosoftSignIn = async () => {
    setLoading(true);
    const result = await signInWithMicrosoft();
    setLoading(false);

    if (result.success) {
      const displayName = result.user?.displayName || "";
      const nameParts = displayName.trim().split(/\s+/);
      localStorage.setItem(
        "connectvee_user",
        JSON.stringify({
          email: result.user?.email,
          uid: result.user?.uid,
          displayName: displayName,
          firstName: nameParts[0] || "",
          lastName: nameParts.length > 1 ? nameParts.slice(1).join(" ") : "",
          initials: getInitials(displayName),
          photoURL: result.user?.photoURL || null,
          provider: "microsoft",
        }),
      );
      redirectAfterLogin();
    } else {
      setError(result.message);
    }
  };

  return (
    <div className="auth-split-container">
      {/* Left Panel - Futuristic Background */}
      <FuturisticBackground />

      {/* Right Panel - Sign In Form */}
      <div className="auth-light-panel">
        {/* Back Link */}
        <button onClick={() => navigate("/")} className="back-link">
          ← Back to Home
        </button>

        <div className="auth-form-card">
          {/* Title */}
          <h1 className="auth-form-title">Welcome Back</h1>
          <p className="auth-form-subtitle">
            Sign in to continue to your account
          </p>

          {/* Error Alert */}
          {error && <div className="alert-light error">{error}</div>}

          {/* Failed attempts warning */}
          {failedAttempts >= 3 && (
            <div className="alert-light warning">
              Having trouble? Click 'Forgot Password' to reset.
            </div>
          )}

          {/* Password validation errors */}
          {passwordErrors.length > 0 && (
            <div style={{ marginBottom: "1rem" }}>
              {passwordErrors.map((err, idx) => (
                <div key={idx} className="alert-light error">
                  {err}
                </div>
              ))}
            </div>
          )}

          {/* OAuth Buttons */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "0.75rem",
              marginBottom: "1.5rem",
            }}
          >
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="btn-oauth-light"
            >
              <FcGoogle style={{ width: "20px", height: "20px" }} />
              Continue with Google
            </button>

            <button
              type="button"
              onClick={handleMicrosoftSignIn}
              disabled={loading}
              className="btn-oauth-light"
            >
              <svg width="18" height="18" viewBox="0 0 21 21">
                <rect x="1" y="1" width="9" height="9" fill="#f25022" />
                <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
                <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
                <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
              </svg>
              Continue with Microsoft
            </button>
          </div>

          {/* Divider */}
          <div className="divider-light">
            <span>or</span>
          </div>

          {/* Email Login Form */}
          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: "1rem" }}>
              <label htmlFor="email" className="label-light">
                Email
              </label>
              <input
                id="email"
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="Enter your email"
                required
                className="input-light"
              />
            </div>

            <div style={{ marginBottom: "0.75rem" }}>
              <label htmlFor="password" className="label-light">
                Password
              </label>
              <input
                id="password"
                type="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="Enter your password"
                required
                className="input-light"
              />
            </div>

            {/* Forgot Password Link */}
            <div style={{ textAlign: "right", marginBottom: "1.5rem" }}>
              <Link to="/forgot-password" className="link-secondary">
                Forgot Password?
              </Link>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary-blue"
            >
              {loading ? "Signing In..." : "Sign In"}
            </button>
          </form>

          {/* Sign Up Link */}
          <div style={{ marginTop: "1.5rem", textAlign: "center" }}>
            <span style={{ color: "#6b7280", fontSize: "0.875rem" }}>
              Don't have an account?{" "}
              <Link to="/signup" className="link-primary">
                Sign Up
              </Link>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SignInPage;
