import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LuArrowLeft, LuEye, LuEyeOff, LuLock, LuMoon, LuShieldCheck, LuSun } from "react-icons/lu";
import { buildBackendUrl } from "../../config/networkConfig";
import { useTheme } from "../../context/ThemeContext";
import { saveAdminSession, verifyAdminSession, hasStoredAdminSession } from "../../utils/adminAuth";
import { ConnectVeeEmblem } from "../landing/CinematicNavbar";
import "../../styles/dashboard.css";

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === "light";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(() => hasStoredAdminSession());
  const [error, setError] = useState("");

  useEffect(() => {
    if (!hasStoredAdminSession()) {
      setChecking(false);
      return;
    }
    let active = true;
    verifyAdminSession()
      .then((admin) => {
        if (!active) return;
        if (admin) {
          navigate("/admin", { replace: true });
        } else {
          setChecking(false);
        }
      })
      .catch(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setError("Please enter your admin email and password.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(buildBackendUrl("/admin/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail, password }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.detail || `Admin sign-in failed (${res.status}).`);
        return;
      }
      saveAdminSession(data);
      navigate("/admin", { replace: true });
    } catch (err) {
      setError(
        err?.name === "TimeoutError"
          ? "The backend took too long to respond (possible cold start). Please retry."
          : "Could not reach the ConnectVee backend. Verify the server is running and try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  if (checking) {
    return (
      <div
        data-dash-theme={theme}
        className="cv-dash-shell min-h-screen flex items-center justify-center p-6"
        style={{ background: "var(--dash-bg)", color: "var(--dash-ink)" }}
      >
        <p className="text-sm text-[var(--dash-muted)]">Verifying admin session...</p>
      </div>
    );
  }

  return (
    <div
      data-dash-theme={theme}
      className="cv-dash-shell min-h-screen flex flex-col justify-between p-4 sm:p-8"
      style={{ background: "var(--dash-bg)", color: "var(--dash-ink)" }}
    >
      <header className="w-full max-w-5xl mx-auto flex items-center justify-between gap-3">
        <Link to="/" className="no-underline" aria-label="ConnectVee Home">
          <ConnectVeeEmblem darkSurface={!isLight} size={30} />
        </Link>
        <div className="flex items-center gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] text-xs font-medium text-[var(--dash-muted)] hover:text-[var(--dash-ink)] no-underline"
          >
            <LuArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${isLight ? "dark" : "light"} theme`}
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] text-[var(--dash-ink)] cursor-pointer"
          >
            {isLight ? <LuMoon className="w-4 h-4" /> : <LuSun className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center py-8">
        <div className="cv-dash-card w-full max-w-md rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2 text-center">
            <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-[var(--dash-accent-soft)] text-[var(--dash-accent)] border border-[var(--dash-border-strong)]">
              <LuShieldCheck className="w-6 h-6" />
            </div>
            <div className="cv-dash-mono text-[10px] uppercase tracking-[0.14em] text-[var(--dash-accent)]">
              Restricted Access
            </div>
            <h1 className="cv-dash-display text-2xl font-semibold">Admin Sign In</h1>
            <p className="text-xs text-[var(--dash-muted)] leading-relaxed">
              Sign in with your provisioned administrator account. Regular user accounts cannot access the Admin Dashboard.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-login-email"
                className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1.5"
              >
                Admin Email
              </label>
              <input
                id="admin-login-email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError("");
                }}
                required
                placeholder="admin@connectvee.app"
                className="cv-dash-input h-11 px-3.5"
              />
            </div>

            <div>
              <label
                htmlFor="admin-login-password"
                className="block cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError("");
                  }}
                  required
                  placeholder="Enter admin password"
                  className="cv-dash-input h-11 pl-3.5 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--dash-muted)] hover:text-[var(--dash-ink)] cursor-pointer"
                >
                  {showPassword ? <LuEyeOff className="w-4 h-4" /> : <LuEye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="cv-dash-primary-btn w-full h-11"
            >
              <LuLock className="w-3.5 h-3.5" />
              <span>{loading ? "Signing In..." : "Sign In to Admin"}</span>
            </button>
          </form>
        </div>
      </main>

      <footer className="text-center text-[11px] text-[var(--dash-muted)]">
        Admin accounts are provisioned securely by server operators.
      </footer>
    </div>
  );
}
