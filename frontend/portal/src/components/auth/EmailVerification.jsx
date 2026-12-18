import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { LuArrowUpRight } from "react-icons/lu";
import { auth } from "../../config/firebase";
import {
  getVerificationCooldownRemaining,
  logout,
  resendVerificationEmail,
} from "../../services/authService";
import AuthShell from "./AuthShell";

const PENDING_KEY = "connectvee_pending_verification";

const EmailVerification = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const pendingSaved = (() => {
    try {
      return JSON.parse(sessionStorage.getItem(PENDING_KEY) || "{}");
    } catch {
      return {};
    }
  })();

  const email = location.state?.email || auth.currentUser?.email || pendingSaved.email || "";
  const preservedSearch = location.search || pendingSaved.search || "";

  const [error, setError] = useState(location.state?.verificationError || "");
  const [success, setSuccess] = useState(
    location.state?.autoSent
      ? `Verification email sent to ${email}. Check your inbox and click the link.`
      : "",
  );
  const [resendCooldown, setResendCooldown] = useState(() =>
    Math.max(
      location.state?.cooldownSeconds || (location.state?.autoSent ? 60 : 0),
      getVerificationCooldownRemaining(email),
    ),
  );
  const [resending, setResending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [verifiedDone, setVerifiedDone] = useState(false);
  const pollRef = useRef(null);
  const redirectTimerRef = useRef(null);

  const persistVerified = useCallback((user) => {
    const existing = (() => {
      try {
        return JSON.parse(localStorage.getItem("connectvee_user") || "{}");
      } catch {
        return {};
      }
    })();
    const displayName = user.displayName || existing.displayName || "";
    const names = displayName.split(" ");
    const initials =
      existing.initials ||
      ((names[0]?.[0] || "") + (names.length > 1 ? names[names.length - 1][0] : "")).toUpperCase() ||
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
  }, []);

  const completeVerification = useCallback(async (user) => {
    clearInterval(pollRef.current);
    setVerifiedDone(true);
    setError("");
    setSuccess("Email verified! Redirecting to Sign In...");
    persistVerified(user);
    try {
      sessionStorage.removeItem(PENDING_KEY);
    } catch { /* ignore */ }
    await logout();
    redirectTimerRef.current = setTimeout(() => {
      navigate(`/signin${preservedSearch}`, {
        replace: true,
        state: {
          createdMessage: `Email verified for ${email}. Sign in to continue.`,
          email,
        },
      });
    }, 900);
  }, [email, navigate, persistVerified, preservedSearch]);

  useEffect(() => {
    if (!email) {
      navigate(`/signin${preservedSearch}`, { replace: true });
      return;
    }

    pollRef.current = setInterval(async () => {
      const user = auth.currentUser;
      if (!user) return;
      try {
        await user.reload();
        if (user.emailVerified) {
          await completeVerification(user);
        }
      } catch {
        // Ignore transient network poll error
      }
    }, 4000);

    return () => {
      clearInterval(pollRef.current);
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, [completeVerification, email, navigate, preservedSearch]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleResend = async () => {
    if (resendCooldown > 0 || resending || verifiedDone) return;
    setResending(true);
    setError("");
    setSuccess("");
    try {
      const result = await resendVerificationEmail(auth.currentUser);
      if (result.alreadyVerified && result.user?.emailVerified) {
        await completeVerification(result.user);
        return;
      }
      if (result.success) {
        setSuccess(result.message);
        setResendCooldown(result.cooldownSeconds || 60);
      } else {
        setError(result.message);
        if (result.cooldownSeconds) setResendCooldown(result.cooldownSeconds);
      }
    } finally {
      setResending(false);
    }
  };

  const handleCheckNow = async () => {
    setChecking(true);
    setError("");
    const user = auth.currentUser;
    if (!user) {
      setChecking(false);
      navigate(`/signin${preservedSearch}`, {
        replace: true,
        state: {
          createdMessage: "Sign in below once you've clicked the verification link in your inbox.",
          email,
        },
      });
      return;
    }
    try {
      await user.reload();
      if (user.emailVerified) {
        await completeVerification(user);
      } else {
        setError("Not verified yet. Open the verification link sent to your email inbox first.");
      }
    } catch (err) {
      setError(err?.message || "Could not refresh verification status.");
    } finally {
      setChecking(false);
    }
  };

  const handleGoToSignIn = async () => {
    clearInterval(pollRef.current);
    try {
      sessionStorage.removeItem(PENDING_KEY);
    } catch { /* ignore */ }
    await logout();
    navigate(`/signin${preservedSearch}`, {
      replace: true,
      state: { email },
    });
  };

  return (
    <AuthShell backLabel="Back to Sign In" backTo={`/signin${preservedSearch}`}>
      <div className="mb-6">
        <div className="cv-auth-mono text-[10px] tracking-[0.14em] uppercase text-[var(--auth-cyan)] mb-2">
          ACCOUNT VERIFICATION
        </div>
        <h1 className="cv-auth-display text-[32px] font-medium tracking-[-0.035em] leading-[1.08] text-[var(--auth-text)]">
          Verify Your Email
        </h1>
        <p className="text-[14px] text-[var(--auth-muted)] mt-1.5">
          Confirm <strong className="text-[var(--auth-text)]">{email}</strong> before accessing your ConnectVee account.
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

      <ol className="space-y-2.5 mb-5 text-xs text-[var(--auth-muted)] list-none p-0 m-0">
        <li className="p-3 rounded-2xl border border-[var(--auth-border)] bg-[var(--auth-surface-subtle)]">
          1. Open your inbox (and spam folder) for the ConnectVee verification email.
        </li>
        <li className="p-3 rounded-2xl border border-[var(--auth-border)] bg-[var(--auth-surface-subtle)]">
          2. Click the verification link in that message.
        </li>
        <li className="p-3 rounded-2xl border border-[var(--auth-border)] bg-[var(--auth-surface-subtle)]">
          3. Click below or wait a few seconds — you&apos;ll be redirected to Sign In once verified.
        </li>
      </ol>

      <button
        type="button"
        onClick={handleCheckNow}
        disabled={checking || verifiedDone}
        className="cv-auth-primary-btn"
      >
        <span>{checking ? "Checking..." : "I've verified — check status"}</span>
        <span className="cv-auth-primary-badge" aria-hidden="true">
          <LuArrowUpRight className="w-4 h-4" strokeWidth={2.4} />
        </span>
      </button>

      <div className="mt-4 flex flex-col items-center gap-2 text-xs text-[var(--auth-muted)]">
        <div>
          Didn&apos;t receive it?{" "}
          {resendCooldown > 0 ? (
            <span>Resend available in {resendCooldown}s</span>
          ) : (
            <button
              type="button"
              onClick={handleResend}
              disabled={resending || verifiedDone}
              className="text-[var(--auth-cyan)] font-semibold hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {resending ? "Sending..." : "Resend verification email"}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={handleGoToSignIn}
          className="text-[var(--auth-muted)] hover:text-[var(--auth-text)] underline cursor-pointer"
        >
          Already verified? Continue to Sign In
        </button>
      </div>
    </AuthShell>
  );
};

export default EmailVerification;
