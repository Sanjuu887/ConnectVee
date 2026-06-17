import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { FcGoogle } from "react-icons/fc";
import FuturisticBackground from "./FuturisticBackground";
import {
  signUpWithEmail,
  signInWithGoogle,
  signInWithMicrosoft,
} from "../../services/authService";

// Password requirement indicator component
const RequirementItem = ({ met, text }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: "0.5rem",
      fontSize: "0.75rem",
      color: met ? "rgba(74, 222, 128, 0.9)" : "rgba(255, 255, 255, 0.4)",
      transition: "color 0.2s ease",
    }}
  >
    <span
      style={{
        width: "16px",
        height: "16px",
        borderRadius: "50%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: met
          ? "rgba(74, 222, 128, 0.2)"
          : "rgba(255, 255, 255, 0.05)",
        border: met
          ? "1px solid rgba(74, 222, 128, 0.4)"
          : "1px solid rgba(255, 255, 255, 0.1)",
        fontSize: "0.6rem",
        transition: "all 0.2s ease",
      }}
    >
      {met ? "✓" : ""}
    </span>
    {text}
  </div>
);

const SignUpPage = () => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [error, setError] = useState("");
  const [passwordErrors, setPasswordErrors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [passwordRequirements, setPasswordRequirements] = useState({
    minLength: false,
    hasUppercase: false,
    hasLowercase: false,
    hasNumber: false,
    hasSpecial: false,
  });
  const [showRequirements, setShowRequirements] = useState(false);

  const validatePasswordRequirements = (password) => {
    setPasswordRequirements({
      minLength: password.length >= 8,
      hasUppercase: /[A-Z]/.test(password),
      hasLowercase: /[a-z]/.test(password),
      hasNumber: /[0-9]/.test(password),
      hasSpecial: /[!@#$%^&*(),.?":{}|<>_\-+=\[\]\\;'/`~]/.test(password),
    });
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setError("");
    setPasswordErrors([]);

    if (name === "password") {
      validatePasswordRequirements(value);
      setShowRequirements(value.length > 0);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setPasswordErrors([]);

    if (formData.password !== formData.confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    setLoading(true);
    const result = await signUpWithEmail(
      formData.email,
      formData.password,
      formData.firstName,
      formData.lastName,
    );
    setLoading(false);

    if (result.success) {
      // Store first/last name so they persist through the verification flow
      const fn = formData.firstName.trim();
      const ln = formData.lastName.trim();
      const initials = ((fn[0] || "") + (ln[0] || "")).toUpperCase() || "U";
      localStorage.setItem(
        "connectvee_user",
        JSON.stringify({
          email: formData.email,
          uid: result.user.uid,
          displayName: `${fn} ${ln}`.trim(),
          firstName: fn,
          lastName: ln,
          initials,
        }),
      );
      navigate("/verify-email", {
        state: {
          email: formData.email,
          userId: result.user.uid,
        },
      });
    } else {
      if (result.errors) {
        setPasswordErrors(result.errors);
      } else {
        setError(result.message);
      }
    }
  };

  const handleGoogleSignUp = async () => {
    setLoading(true);
    const result = await signInWithGoogle();
    setLoading(false);

    if (result.success) {
      localStorage.setItem(
        "connectvee_user",
        JSON.stringify({
          email: result.user?.email,
          uid: result.user?.uid,
          displayName: result.user?.displayName,
        }),
      );
      window.location.href =
        import.meta.env.VITE_MEETING_APP_URL ||
        `http://${window.location.hostname}:5174`;
    } else {
      setError(result.message);
    }
  };

  const handleMicrosoftSignUp = async () => {
    setLoading(true);
    const result = await signInWithMicrosoft();
    setLoading(false);

    if (result.success) {
      localStorage.setItem(
        "connectvee_user",
        JSON.stringify({
          email: result.user?.email,
          uid: result.user?.uid,
          displayName: result.user?.displayName,
        }),
      );
      window.location.href =
        import.meta.env.VITE_MEETING_APP_URL ||
        `http://${window.location.hostname}:5174`;
    } else {
      setError(result.message);
    }
  };

  return (
    <div className="auth-split-container">
      {/* Left Panel - Futuristic Background */}
      <FuturisticBackground />

      {/* Right Panel - Sign Up Form */}
      <div className="auth-light-panel">
        {/* Back Link */}
        <button onClick={() => navigate("/")} className="back-link">
          ← Back to Home
        </button>

        <div className="auth-form-card">
          {/* Title */}
          <h1 className="auth-form-title">Create Account</h1>
          <p className="auth-form-subtitle">Join us today and get started</p>

          {/* Error Alert */}
          {error && <div className="alert-light error">{error}</div>}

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
              onClick={handleGoogleSignUp}
              disabled={loading}
              className="btn-oauth-light"
            >
              <FcGoogle style={{ width: "20px", height: "20px" }} />
              Continue with Google
            </button>

            <button
              type="button"
              onClick={handleMicrosoftSignUp}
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

          {/* Sign Up Form */}
          <form onSubmit={handleSubmit}>
            {/* Name Fields */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "0.75rem",
                marginBottom: "1rem",
              }}
            >
              <div>
                <label htmlFor="firstName" className="label-light">
                  First Name
                </label>
                <input
                  id="firstName"
                  type="text"
                  name="firstName"
                  value={formData.firstName}
                  onChange={handleChange}
                  placeholder="John"
                  required
                  className="input-light"
                />
              </div>
              <div>
                <label htmlFor="lastName" className="label-light">
                  Last Name
                </label>
                <input
                  id="lastName"
                  type="text"
                  name="lastName"
                  value={formData.lastName}
                  onChange={handleChange}
                  placeholder="Doe"
                  required
                  className="input-light"
                />
              </div>
            </div>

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
                placeholder="john@example.com"
                required
                className="input-light"
              />
            </div>

            <div style={{ marginBottom: "0.5rem" }}>
              <label htmlFor="password" className="label-light">
                Password
              </label>
              <input
                id="password"
                type="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="Create a strong password"
                required
                className="input-light"
              />

              {/* Password Requirements Checklist */}
              {showRequirements && (
                <div
                  style={{
                    marginTop: "0.75rem",
                    padding: "0.75rem",
                    background: "rgba(0, 0, 0, 0.3)",
                    borderRadius: "10px",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.35rem",
                  }}
                >
                  <RequirementItem
                    met={passwordRequirements.minLength}
                    text="At least 8 characters"
                  />
                  <RequirementItem
                    met={passwordRequirements.hasUppercase}
                    text="One uppercase letter (A-Z)"
                  />
                  <RequirementItem
                    met={passwordRequirements.hasLowercase}
                    text="One lowercase letter (a-z)"
                  />
                  <RequirementItem
                    met={passwordRequirements.hasNumber}
                    text="One number (0-9)"
                  />
                  <RequirementItem
                    met={passwordRequirements.hasSpecial}
                    text="One special character (!@#$%...)"
                  />
                </div>
              )}
            </div>

            <div style={{ marginBottom: "1rem" }}>
              <label htmlFor="confirmPassword" className="label-light">
                Confirm Password
              </label>
              <input
                id="confirmPassword"
                type="password"
                name="confirmPassword"
                value={formData.confirmPassword}
                onChange={handleChange}
                placeholder="Confirm your password"
                required
                className="input-light"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary-blue"
            >
              {loading ? "Creating Account..." : "Sign Up"}
            </button>
          </form>

          {/* Sign In Link */}
          <div style={{ marginTop: "1.5rem", textAlign: "center" }}>
            <span style={{ color: "#6b7280", fontSize: "0.875rem" }}>
              Already have an account?{" "}
              <Link to="/signin" className="link-primary">
                Sign In
              </Link>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SignUpPage;
