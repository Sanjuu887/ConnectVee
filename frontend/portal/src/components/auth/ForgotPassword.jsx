import React, { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { LuArrowUpRight } from "react-icons/lu";
import { sendPasswordReset } from "../../services/authService";
import AuthShell from "./AuthShell";

const ForgotPassword = () => {
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleSendReset = async (e) => {
    e.preventDefault();
    if (cooldown > 0) return;
    setError("");
    setSuccess("");
    setLoading(true);
    const result = await sendPasswordReset(email);
    setLoading(false);
    if (result.success) {
      setSuccess("Password reset link sent. Check your email inbox.");
      setEmailSent(true);
      setCooldown(60);
    } else {
      setError(result.message);
      if (result.code === "auth/too-many-requests") setCooldown(120);
    }
  };

  const handleResendEmail = async () => {
    if (cooldown > 0) return;
    setError("");
    setSuccess("");
    setLoading(true);
    const result = await sendPasswordReset(email);
    setLoading(false);
    if (result.success) {
      setSuccess("Password reset email sent again.");
      setCooldown(60);
    } else {
      setError(result.message);
      if (result.code === "auth/too-many-requests") setCooldown(120);
    }
  };

  return (
    <AuthShell backLabel="Back to Sign In" backTo={`/signin${location.search || ""}`}>
      <div className="mb-7">
        <div className="cv-auth-mono text-[10px] tracking-[0.14em] uppercase text-[var(--auth-cyan)] mb-2">
          PASSWORD RECOVERY
        </div>
        <h1 className="cv-auth-display text-[32px] font-medium tracking-[-0.035em] leading-[1.08] text-[var(--auth-text)]">
          Reset Your Password
        </h1>
        <p className="text-[14px] text-[var(--auth-muted)] mt-1.5">
          Enter your registered email address to receive password reset instructions.
        </p>
      </div>

      {error && (
        <div role="alert" className="mb-4 px-3.5 py-2.5 rounded-xl border border-[var(--cv-danger)]/30 bg-[var(--cv-danger-soft)] text-[var(--cv-danger)] text-xs font-medium">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="mb-4 px-3.5 py-2.5 rounded-xl border border-[var(--cv-success)]/30 bg-[var(--cv-success-soft)] text-[var(--cv-success)] text-xs font-medium">
          {success}
        </div>
      )}

      {!emailSent ? (
        <form onSubmit={handleSendReset} className="space-y-4">
          <div>
            <label htmlFor="reset-email" className="block cv-auth-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--auth-muted)] mb-1.5">
              Email address
            </label>
            <input
              id="reset-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              required
              className="cv-auth-input px-3.5 py-2.5"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="cv-auth-primary-btn"
          >
            <span>{loading ? "Sending..." : "Send Reset Link"}</span>
            <span className="cv-auth-primary-badge" aria-hidden="true">
              <LuArrowUpRight className="w-4 h-4" strokeWidth={2.4} />
            </span>
          </button>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl border border-[var(--auth-border)] bg-[var(--auth-surface-subtle)] text-xs text-[var(--auth-muted)]">
            Reset link dispatched to <strong className="text-[var(--auth-text)]">{email}</strong>. The link expires in 1 hour.
          </div>
          <button
            type="button"
            onClick={handleResendEmail}
            disabled={loading}
            className="cv-auth-oauth-btn disabled:opacity-50"
          >
            {loading ? "Sending..." : "Resend Email"}
          </button>
          <button
            type="button"
            onClick={() => {
              setEmailSent(false);
              setEmail("");
              setSuccess("");
            }}
            className="w-full text-xs text-[var(--auth-muted)] hover:text-[var(--auth-text)] cursor-pointer"
          >
            Try a different email
          </button>
        </div>
      )}
    </AuthShell>
  );
};

export default ForgotPassword;
