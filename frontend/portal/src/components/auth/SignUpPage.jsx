import React, { useState } from "react";
import { useNavigate, Link, useLocation, useSearchParams } from "react-router-dom";
import { FcGoogle } from "react-icons/fc";
import { LuArrowUpRight, LuEye, LuEyeOff, LuCheck } from "react-icons/lu";
import AuthShell from "./AuthShell";
import { buildLockerRedirectUrl, buildMeetingLobbyRedirectUrl } from "../../utils/meetingRedirect";
import {
  getValidIdToken,
  signUpWithEmail,
  signInWithGoogle,
  signInWithMicrosoft,
} from "../../services/authService";

const RequirementItem = ({ met, text }) => (
  <div className={`flex items-center gap-2 text-xs ${met ? "text-[var(--cv-success)]" : "text-[var(--auth-subtle)]"}`}>
    <span
      className={`w-4 h-4 rounded-full inline-flex items-center justify-center border ${
        met
          ? "border-[var(--cv-success)]/40 bg-[var(--cv-success-soft)]"
          : "border-[var(--auth-border)]"
      }`}
    >
      {met && <LuCheck className="w-2.5 h-2.5" />}
    </span>
    <span>{text}</span>
  </div>
);

export const SignUpForm = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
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
      hasSpecial: /[!@#$%^&*(),.?":{}|<>_\-+=[\]\\;'/`~]/.test(password),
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
      setError("Passwords do not match.");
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
      try {
        sessionStorage.setItem(
          "connectvee_pending_verification",
          JSON.stringify({ email: formData.email, search: location.search || "" }),
        );
      } catch { /* ignore */ }
      navigate(`/verify-email${location.search || ""}`, {
        replace: true,
        state: {
          email: formData.email,
          autoSent: Boolean(result.verificationSent),
          verificationError: result.verificationSent ? "" : result.message,
          cooldownSeconds: result.cooldownSeconds || 0,
        },
      });
    } else if (result.errors) {
      setPasswordErrors(result.errors);
    } else {
      setError(result.message);
    }
  };

  const handleOAuth = async (fn) => {
    setLoading(true);
    setError("");
    const result = await fn();
    setLoading(false);
    if (result.success) {
      if (!result.user?.emailVerified) {
        try {
          sessionStorage.setItem(
            "connectvee_pending_verification",
            JSON.stringify({ email: result.user?.email || "", search: location.search || "" }),
          );
        } catch { /* ignore */ }
        navigate(`/verify-email${location.search || ""}`, {
          replace: true,
          state: { email: result.user?.email || "", autoSent: false },
        });
        return;
      }
      const token = await getValidIdToken(result.user, true).catch(() => null);
      if (!token) {
        setError("Could not validate your new session. Please try signing in.");
        return;
      }
      const displayName = result.user?.displayName || result.user?.email || "";
      const parts = displayName.trim().split(/\s+/);
      localStorage.setItem(
        "connectvee_user",
        JSON.stringify({
          email: result.user?.email,
          uid: result.user?.uid,
          displayName,
          firstName: parts[0] || "",
          lastName: parts.length > 1 ? parts.slice(1).join(" ") : "",
        }),
      );
      if (searchParams.get("redirect") === "meeting" && searchParams.get("room")) {
        const meetingUrl = await buildMeetingLobbyRedirectUrl(searchParams, result.user);
        if (meetingUrl) {
          window.location.assign(meetingUrl);
          return;
        }
      }
      if (searchParams.get("redirect") === "locker" && result.user) {
        const lockerUrl = await buildLockerRedirectUrl(searchParams, result.user);
        if (lockerUrl) {
          window.location.assign(lockerUrl);
          return;
        }
      }
      navigate("/dashboard", { replace: true });
    } else {
      setError(result.message);
    }
  };

  return (
    <>
      <div className="mb-4">
        <div className="cv-auth-mono text-[10px] tracking-[0.14em] uppercase text-[var(--auth-cyan)] mb-1">
          GET STARTED
        </div>
        <h1 className="cv-auth-display text-[28px] font-medium tracking-[-0.035em] leading-[1.08] text-[var(--auth-text)]">
          Create Your Account
        </h1>
        <p className="text-[13px] text-[var(--auth-muted)] mt-1">
          Start connecting beyond communication barriers.
        </p>
      </div>

      {error && (
        <div role="alert" className="mb-4 px-3.5 py-2.5 rounded-xl border border-[var(--cv-danger)]/30 bg-[var(--cv-danger-soft)] text-[var(--cv-danger)] text-xs font-medium">
          {error}
        </div>
      )}

      {passwordErrors.length > 0 && (
        <div className="mb-4 space-y-1">
          {passwordErrors.map((err, idx) => (
            <div key={idx} className="px-3.5 py-2 rounded-xl border border-[var(--cv-danger)]/30 bg-[var(--cv-danger-soft)] text-[var(--cv-danger)] text-xs">
              {err}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 mb-3.5">
        <button
          type="button"
          onClick={() => handleOAuth(signInWithGoogle)}
          disabled={loading}
          className="cv-auth-oauth-btn disabled:opacity-50"
        >
          <FcGoogle size={17} />
          <span>Google</span>
        </button>

        <button
          type="button"
          onClick={() => handleOAuth(signInWithMicrosoft)}
          disabled={loading}
          className="cv-auth-oauth-btn disabled:opacity-50"
        >
          <svg width="15" height="15" viewBox="0 0 21 21" aria-hidden="true">
            <rect x="1" y="1" width="9" height="9" fill="#f25022" />
            <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
            <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
            <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
          </svg>
          <span>Microsoft</span>
        </button>
      </div>

      <div className="flex items-center gap-3 my-3.5">
        <div className="flex-1 border-t border-[var(--auth-border)]" />
        <span className="cv-auth-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--auth-subtle)] whitespace-nowrap">
          or register with email
        </span>
        <div className="flex-1 border-t border-[var(--auth-border)]" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="signup-firstName" className="block cv-auth-mono text-[10px] uppercase tracking-[0.06em] text-[var(--auth-muted)] mb-1">
              First name
            </label>
            <input
              id="signup-firstName"
              type="text"
              name="firstName"
              value={formData.firstName}
              onChange={handleChange}
              placeholder="Alex"
              required
              className="cv-auth-input px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="signup-lastName" className="block cv-auth-mono text-[10px] uppercase tracking-[0.06em] text-[var(--auth-muted)] mb-1">
              Last name
            </label>
            <input
              id="signup-lastName"
              type="text"
              name="lastName"
              value={formData.lastName}
              onChange={handleChange}
              placeholder="Rivera"
              required
              className="cv-auth-input px-3 py-2"
            />
          </div>
        </div>

        <div>
          <label htmlFor="signup-email" className="block cv-auth-mono text-[10px] uppercase tracking-[0.06em] text-[var(--auth-muted)] mb-1">
            Email address
          </label>
          <input
            id="signup-email"
            type="email"
            name="email"
            value={formData.email}
            onChange={handleChange}
            placeholder="name@company.com"
            required
            className="cv-auth-input px-3 py-2"
          />
        </div>

        <div>
          <label htmlFor="signup-password" className="block cv-auth-mono text-[10px] uppercase tracking-[0.06em] text-[var(--auth-muted)] mb-1">
            Password
          </label>
          <div className="relative">
            <input
              id="signup-password"
              type={showPassword ? "text" : "password"}
              name="password"
              value={formData.password}
              onChange={handleChange}
              placeholder="Create a strong password"
              required
              className="cv-auth-input pl-3 pr-11 py-2"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[var(--auth-muted)] hover:text-[var(--auth-text)] cursor-pointer"
            >
              {showPassword ? <LuEyeOff className="w-4 h-4" /> : <LuEye className="w-4 h-4" />}
            </button>
          </div>

          {showRequirements && (
            <div className="mt-2 p-2.5 rounded-xl border border-[var(--auth-border)] bg-[var(--auth-surface-subtle)] grid grid-cols-2 gap-x-3 gap-y-1">
              <RequirementItem met={passwordRequirements.minLength} text="8+ characters" />
              <RequirementItem met={passwordRequirements.hasUppercase} text="Uppercase (A-Z)" />
              <RequirementItem met={passwordRequirements.hasLowercase} text="Lowercase (a-z)" />
              <RequirementItem met={passwordRequirements.hasNumber} text="Number (0-9)" />
              <RequirementItem met={passwordRequirements.hasSpecial} text="Special char" />
            </div>
          )}
        </div>

        <div>
          <label htmlFor="signup-confirmPassword" className="block cv-auth-mono text-[10px] uppercase tracking-[0.06em] text-[var(--auth-muted)] mb-1">
            Confirm password
          </label>
          <div className="relative">
            <input
              id="signup-confirmPassword"
              type={showConfirm ? "text" : "password"}
              name="confirmPassword"
              value={formData.confirmPassword}
              onChange={handleChange}
              placeholder="Repeat your password"
              required
              className="cv-auth-input pl-3 pr-11 py-2"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((prev) => !prev)}
              aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[var(--auth-muted)] hover:text-[var(--auth-text)] cursor-pointer"
            >
              {showConfirm ? <LuEyeOff className="w-4 h-4" /> : <LuEye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="cv-auth-primary-btn mt-1"
        >
          <span>{loading ? "Creating account..." : "Create Account"}</span>
          <span className="cv-auth-primary-badge" aria-hidden="true">
            <LuArrowUpRight className="w-4 h-4" strokeWidth={2.4} />
          </span>
        </button>
      </form>

      <p className="mt-3.5 text-center text-xs text-[var(--auth-muted)]">
        Already have an account?{" "}
        <Link to={`/signin${location.search || ""}`} className="text-[var(--auth-cyan)] font-semibold hover:underline">
          Sign In
        </Link>
      </p>
    </>
  );
};

const SignUpPage = () => (
  <AuthShell>
    <SignUpForm />
  </AuthShell>
);

export default SignUpPage;
