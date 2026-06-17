import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import Button from "../common/Button";
import Input from "../common/Input";
import Alert from "../common/Alert";
import { sendPasswordReset } from "../../services/authService";

const ForgotPassword = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);
  const [emailSent, setEmailSent] = useState(false);

  const handleSendReset = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    const result = await sendPasswordReset(email);
    setLoading(false);

    if (result.success) {
      setSuccess(
        "Password reset email sent! Check your inbox and click the link to reset your password.",
      );
      setEmailSent(true);
    } else {
      setError(result.message);
    }
  };

  const handleResendEmail = async () => {
    setError("");
    setSuccess("");
    setLoading(true);

    const result = await sendPasswordReset(email);
    setLoading(false);

    if (result.success) {
      setSuccess("Password reset email sent again!");
    } else {
      setError(result.message);
    }
  };

  return (
    <div className="min-h-screen bg-black flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-8 shadow-2xl">
          {/* Title */}
          <div className="text-center mb-8">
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
                  d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"
                />
              </svg>
            </div>
            <h1 className="text-3xl font-bold text-white mb-2">
              Reset Password
            </h1>
            <p className="text-white/60">
              {!emailSent
                ? "Enter your email to receive a password reset link"
                : "Check your email for the reset link"}
            </p>
          </div>

          {error && (
            <Alert message={error} type="error" onClose={() => setError("")} />
          )}
          {success && <Alert message={success} type="success" />}

          {!emailSent ? (
            <form onSubmit={handleSendReset} className="space-y-4">
              <Input
                label="Email Address"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email"
                required
              />

              <Button type="submit" variant="primary" disabled={loading}>
                {loading ? "Sending..." : "Send Reset Link"}
              </Button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="bg-white/5 border border-white/10 rounded-lg p-4 text-sm text-white/70">
                <p className="mb-2">We've sent a password reset link to:</p>
                <p className="text-white font-medium mb-3">{email}</p>
                <p className="text-xs text-white/50">
                  Click the link in the email to reset your password. The link
                  will expire in 1 hour.
                </p>
              </div>

              <Button
                type="button"
                variant="secondary"
                onClick={handleResendEmail}
                disabled={loading}
              >
                {loading ? "Sending..." : "Resend Email"}
              </Button>

              <button
                type="button"
                onClick={() => {
                  setEmailSent(false);
                  setEmail("");
                  setSuccess("");
                }}
                className="w-full text-white/60 hover:text-white text-sm transition-colors"
              >
                Try different email
              </button>
            </div>
          )}
        </div>

        {/* Back to Sign In */}
        <div className="mt-6 text-center">
          <button
            onClick={() => navigate("/signin")}
            className="text-white/60 hover:text-white text-sm transition-colors"
          >
            ← Back to Sign In
          </button>
        </div>
      </div>
    </div>
  );
};

export default ForgotPassword;
