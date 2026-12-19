import { useEffect, useState } from "react";
import { BACKEND_URL } from "../../config/networkConfig";
import { lockerFetch } from "./session";

export default function ShareControls({ meetingId }) {
  const url = `${BACKEND_URL}/meeting/${meetingId}/shares`;
  const [recipients, setRecipients] = useState([]);
  const [recipient, setRecipient] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    lockerFetch(url, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load sharing permissions.");
        setRecipients((await response.json()).recipients);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [url]);

  async function updateShare(method, uid) {
    setBusy(true);
    setError("");
    try {
      const response = await lockerFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipient_uid: uid }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.detail === "string" ? result.detail : "Invalid recipient.");
      if (method === "POST") {
        setRecipients((previous) => [...new Set([...previous, result.recipient_uid])]);
        setRecipient("");
      } else {
        setRecipients((previous) => previous.filter((item) => item !== uid));
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="p-4 sm:p-5 rounded-2xl bg-[var(--cv-surface)] border border-[var(--cv-border)] space-y-3"
      style={{ boxShadow: "var(--cv-shadow-sm)" }}
      aria-label="Meeting sharing"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="cv-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--cv-text-muted)]">
          Share Recording &amp; Notes
        </div>
        <span className="cv-mono text-[10px] px-2.5 py-0.5 rounded-full bg-[var(--cv-surface-muted)] border border-[var(--cv-border)] text-[var(--cv-text-muted)]">
          Read-only access
        </span>
      </div>
      <form className="flex flex-col sm:flex-row gap-2.5" onSubmit={(event) => {
        event.preventDefault();
        void updateShare("POST", recipient.trim());
      }}>
        <input aria-label="Recipient account UID" placeholder="Enter recipient account UID..."
          className="flex-1 min-w-0 rounded-xl border border-[var(--cv-border-strong)] bg-[var(--cv-input-bg)] px-3.5 py-2.5 text-sm text-[var(--cv-text)] placeholder:text-[var(--cv-text-subtle)] focus:outline-none focus:border-[var(--cv-accent)] transition-colors"
          value={recipient} onChange={(event) => setRecipient(event.target.value)} maxLength={128} />
        <button className="rounded-full bg-[var(--cv-accent)] hover:bg-[var(--cv-accent-hover)] text-white px-5 py-2.5 text-xs font-semibold disabled:opacity-40 cursor-pointer transition-colors shrink-0" disabled={busy || !recipient.trim()}>
          Grant view access
        </button>
      </form>
      {recipients.length > 0 && (
        <div className="space-y-2 pt-1">
          {recipients.map((uid) => (
            <div key={uid} className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-[var(--cv-surface-muted)] border border-[var(--cv-border)] text-sm">
              <span className="font-mono text-xs truncate text-[var(--cv-text)]">{uid}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void updateShare("DELETE", uid)}
                className="text-xs font-semibold text-red-500 hover:text-red-400 px-2.5 py-1 rounded-full hover:bg-red-500/10 cursor-pointer transition-colors shrink-0"
              >
                Revoke access
              </button>
            </div>
          ))}
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
    </section>
  );
}
