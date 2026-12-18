import React, { useState } from "react";
import { useNavigate, Link, useSearchParams, useLocation } from "react-router-dom";
import { FcGoogle } from "react-icons/fc";
import { LuArrowUpRight, LuEye, LuEyeOff } from "react-icons/lu";
import AuthShell from "./AuthShell";
import {
  getValidIdToken,
  signInWithEmail,
  signInWithGoogle,
  signInWithMicrosoft,
  validatePassword,
} from "../../services/authService";
import { buildMeetingLobbyRedirectUrl } from "../../utils/meetingRedirect";

export const SignInForm = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const createdMessage = location.state?.createdMessage || "";
  const passedErrorMessage = location.state?.errorMessage || "";
  const prefillEmail = location.state?.email || "";

  const redirectAfterLogin = async (userOverride = null) => {
    const activeUser = userOverride || null;
    if (activeUser && !activeUser.emailVerified) {
      try {
        sessionStorage.setItem(
          "connectvee_pending_verification",
          JSON.stringify({ email: activeUser.email, search: location.search || "" }),
        );
      } catch { /* ignore */ }
      navigate(`/verify-email${location.search || ""}`, {
        replace: true,
        state: { email: activeUser.email, autoSent: false },
      });
      return;
    }

    if (activeUser) {
      const freshToken = await getValidIdToken(activeUser, true).catch(() => null);
      if (!freshToken) {
        setError("Session could not be verified with ConnectVee authentication. Please sign in again.");
        return;
      }
    }

    const redirect = searchParams.get("redirect");
    if (redirect === "meeting" && searchParams.get("room")) {
      const meetingUrl = await buildMeetingLobbyRedirectUrl(searchParams, activeUser);
      if (meetingUrl) {
        window.location.assign(meetingUrl);
        return;
      }
    }
    if (redirect === "locker" && activeUser) {
      const base =
        import.meta.env.VITE_MEETING_APP_URL ||
        `${window.location.protocol}//${window.location.hostname}:5174`;
      const meetingDetailId = searchParams.get("meetingId");
      const targetPath =
        meetingDetailId && /^\d+$/.test(meetingDetailId)
          ? `/meeting/${encodeURIComponent(meetingDetailId)}`
          : "/locker";
      const freshToken = await getValidIdToken(activeUser, true).catch(() => null);
      const url = new URL(targetPath, base);
      const requestedTheme = searchParams.get("theme");
      if (requestedTheme) url.searchParams.set("theme", requestedTheme);
      if (activeUser.displayName) url.searchParams.set("uname", activeUser.displayName);
      if (activeUser.email) url.searchParams.set("uemail", activeUser.email);
      url.searchParams.set("uinitials", getInitials(activeUser.displayName || activeUser.email));
      if (freshToken) url.hash = new URLSearchParams({ locker_token: freshToken }).toString();
      window.location.assign(url.href);
      return;
    }
    navigate("/dashboard", { replace: true });
  };

  const [formData, setFormData] = useState({ email: prefillEmail, password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(passedErrorMessage);
  const [passwordErrors, setPasswordErrors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);

  const getInitials = (displayName) => {
    if (!displayName) return "U";
    const parts = displayName.trim().split(/\s+/);
    const first = parts[0]?.[0] || "";
    const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
    return (first + last).toUpperCase() || "U";
  };

  const persistUser = (user, provider, fallbackName) => {
    const displayName = user?.displayName || fallbackName || "";
    const nameParts = displayName.trim().split(/\s+/);
    localStorage.setItem(
      "connectvee_user",
      JSON.stringify({
        email: user?.email || formData.email,
        uid: user?.uid,
        displayName,
        firstName: nameParts[0] || "",
        lastName: nameParts.length > 1 ? nameParts.slice(1).join(" ") : "",
        initials: getInitials(displayName),
        photoURL: user?.photoURL || null,
        provider,
      }),
    );
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setError("");
    if (name === "password") setPasswordErrors([]);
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
      if (!result.emailVerified) {
        try {
          sessionStorage.setItem(
            "connectvee_pending_verification",
            JSON.stringify({ email: result.user?.email || formData.email, search: location.search || "" }),
          );
        } catch { /* ignore */ }
        navigate(`/verify-email${location.search || ""}`, {
          replace: true,
          state: { email: result.user?.email || formData.email, autoSent: false },
        });
        return;
      }
      persistUser(result.user, "email", formData.email);
      await redirectAfterLogin(result.user);
    } else {
      setError(result.message);
      setFailedAttempts((prev) => prev + 1);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError("");
    const result = await signInWithGoogle();
    setLoading(false);
    if (result.success) {
      persistUser(result.user, "google");
      await redirectAfterLogin(result.user);
    } else {
      setError(result.message);
    }
  };

  const handleMicrosoftSignIn = async () => {
    setLoading(true);
    setError("");
    const result = await signInWithMicrosoft();
    setLoading(false);
    if (result.success) {
      persistUser(result.user, "microsoft");
      await redirectAfterLogin(result.user);
    } else {
      setError(result.message);
    }
  };

  return (
    <>
      <div className="mb-4">
        <div className="cv-auth-mono text-[10px] tracking-[0.14em] uppercase text-[var(--auth-cyan)] mb-1">
          SIGN IN
        </div>
        <h1 className="cv-auth-display text-[28px] font-medium tracking-[-0.035em] leading-[1.08] text-[var(--auth-text)]">
          Welcome Back
        </h1>
        <p className="text-[13.5px] text-[var(--auth-muted)] mt-1">
          Sign in to continue your ConnectVee experience.
        </p>
      </div>

      {createdMessage && (
        <div
          role="status"
          className="mb-4 px-3.5 py-2.5 rounded-xl border border-[var(--cv-success)]/30 bg-[var(--cv-success-soft)] text-[var(--cv-success)] text-xs font-medium leading-relaxed"
        >
          {createdMessage}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 px-3.5 py-2.5 rounded-xl border border-[var(--cv-danger)]/30 bg-[var(--cv-danger-soft)] text-[var(--cv-danger)] text-xs font-medium"
        >
          {error}
        </div>
      )}

      {failedAttempts >= 3 && (
        <div className="mb-4 px-3.5 py-2.5 rounded-xl border border-[var(--cv-warning)]/30 bg-[var(--cv-warning-soft)] text-[var(--cv-warning)] text-xs">
          Trouble signing in? Use <Link to={`/forgot-password${location.search || ""}`} className="underline font-semibold">Forgot password</Link> to reset your credentials.
        </div>
      )}

      {passwordErrors.length > 0 && (
        <div className="mb-4 space-y-1.5">
          {passwordErrors.map((err, idx) => (
            <div
              key={idx}
              className="px-3.5 py-2 rounded-xl border border-[var(--cv-danger)]/30 bg-[var(--cv-danger-soft)] text-[var(--cv-danger)] text-xs"
            >
              {err}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 mb-4">
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="cv-auth-oauth-btn disabled:opacity-50"
        >
          <FcGoogle size={17} />
          <span>Google</span>
        </button>

        <button
          type="button"
          onClick={handleMicrosoftSignIn}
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

      <div className="flex items-center gap-3 my-4">
        <div className="flex-1 border-t border-[var(--auth-border)]" />
        <span className="cv-auth-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--auth-subtle)] whitespace-nowrap">
          or continue with email
        </span>
        <div className="flex-1 border-t border-[var(--auth-border)]" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label htmlFor="signin-email" className="block cv-auth-mono text-[10px] uppercase tracking-[0.06em] text-[var(--auth-muted)] mb-1">
            Email address
          </label>
          <input
            id="signin-email"
            type="email"
            name="email"
            value={formData.email}
            onChange={handleChange}
            placeholder="name@company.com"
            required
            className="cv-auth-input px-3.5 py-2"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="signin-password" className="block cv-auth-mono text-[10px] uppercase tracking-[0.06em] text-[var(--auth-muted)]">
              Password
            </label>
            <Link to={`/forgot-password${location.search || ""}`} className="text-xs font-medium text-[var(--auth-cyan)] hover:underline">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              id="signin-password"
              type={showPassword ? "text" : "password"}
              name="password"
              value={formData.password}
              onChange={handleChange}
              placeholder="Enter your password"
              required
              className="cv-auth-input pl-3.5 pr-11 py-2"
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
        </div>

        <button
          type="submit"
          disabled={loading}
          className="cv-auth-primary-btn"
        >
          <span>{loading ? "Signing in..." : "Sign In"}</span>
          <span className="cv-auth-primary-badge" aria-hidden="true">
            <LuArrowUpRight className="w-4 h-4" strokeWidth={2.4} />
          </span>
        </button>
      </form>

      <p className="mt-4 text-center text-xs text-[var(--auth-muted)]">
        Don&apos;t have an account?{" "}
        <Link to={`/signup${location.search || ""}`} className="text-[var(--auth-cyan)] font-semibold hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
};

const SignInPage = () => (
  <AuthShell>
    <SignInForm />
  </AuthShell>
);

export default SignInPage;
