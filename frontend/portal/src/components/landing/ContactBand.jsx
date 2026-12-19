import { useEffect, useState } from "react";
import { LuX } from "react-icons/lu";

import { buildAiBackendUrl } from "../../config/networkConfig";

export default function ContactBand({ open, onClose }) {
  const [formData, setFormData] = useState({ name: "", email: "", message: "" });
  const [status, setStatus] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus("sending");
    setErrorMsg("");
    try {
      const res = await fetch(buildAiBackendUrl("/api/feedback"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(
          "Feedback service returned an unexpected response. Verify VITE_AI_BACKEND_URL points to the AI Assistant service.",
        );
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to send message right now.");
      }
      setStatus("success");
      setFormData({ name: "", email: "", message: "" });
    } catch (err) {
      setStatus("error");
      setErrorMsg(err.message || "Could not reach the feedback endpoint.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cv-contact-dialog-title"
      className="fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-[#04070b]/80 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="relative w-full max-w-lg rounded-[26px] border border-white/15 bg-[#080d14] text-white p-6 sm:p-8 shadow-[0_32px_80px_rgba(0,0,0,0.85)]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close contact dialog"
          className="absolute top-5 right-5 w-9 h-9 rounded-full border border-white/15 bg-white/5 hover:bg-white/12 flex items-center justify-center text-white/80 cursor-pointer transition-colors"
        >
          <LuX className="w-4 h-4" />
        </button>

        <div className="space-y-2 mb-6 pr-8">
          <div className="cv-mono text-[10.5px] tracking-[0.14em] uppercase text-[#38bdf8]">
            CONTACT &amp; FEEDBACK
          </div>
          <h2 id="cv-contact-dialog-title" className="cv-display text-2xl sm:text-3xl font-medium">
            Get in Touch With ConnectVee.
          </h2>
          <p className="text-xs sm:text-sm text-[#94a3b8]">
            Send product questions or deployment feedback directly to the team.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="cv-contact-name"
                className="block cv-mono text-[10px] uppercase tracking-[0.08em] text-[#94a3b8] mb-1.5"
              >
                Name
              </label>
              <input
                id="cv-contact-name"
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                required
                placeholder="Your name"
                className="w-full px-3.5 py-2.5 rounded-xl border border-white/12 bg-[#04070b] text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#38bdf8]"
              />
            </div>
            <div>
              <label
                htmlFor="cv-contact-email"
                className="block cv-mono text-[10px] uppercase tracking-[0.08em] text-[#94a3b8] mb-1.5"
              >
                Email
              </label>
              <input
                id="cv-contact-email"
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                required
                placeholder="name@company.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-white/12 bg-[#04070b] text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#38bdf8]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="cv-contact-message"
              className="block cv-mono text-[10px] uppercase tracking-[0.08em] text-[#94a3b8] mb-1.5"
            >
              Message
            </label>
            <textarea
              id="cv-contact-message"
              name="message"
              rows={4}
              value={formData.message}
              onChange={handleChange}
              required
              placeholder="Share a question or team workflow..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-white/12 bg-[#04070b] text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#38bdf8] resize-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="submit"
              disabled={status === "sending"}
              className="px-6 py-2.5 rounded-full bg-[#38bdf8] hover:bg-[#7dd3fc] text-[#04070b] cv-mono text-[11px] font-semibold uppercase tracking-[0.06em] transition-colors cursor-pointer disabled:opacity-50"
            >
              {status === "sending" ? "SENDING..." : "SEND MESSAGE"}
            </button>

            {status === "success" && (
              <p role="status" className="text-xs font-medium text-emerald-400">
                Message received cleanly. Thank you.
              </p>
            )}
            {status === "error" && (
              <p role="alert" className="text-xs font-medium text-rose-400">
                {errorMsg}
              </p>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
