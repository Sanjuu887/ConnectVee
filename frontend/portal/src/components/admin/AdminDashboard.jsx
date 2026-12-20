import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  LuChartLine,
  LuCircleCheck,
  LuChevronLeft,
  LuChevronRight,
  LuClock,
  LuInbox,
  LuLogOut,
  LuMessageSquare,
  LuMoon,
  LuRefreshCw,
  LuSearch,
  LuShieldAlert,
  LuShieldCheck,
  LuSun,
  LuTriangleAlert,
  LuX,
} from "react-icons/lu";
import { useTheme } from "../../context/ThemeContext";
import { adminFetch, logoutAdmin } from "../../utils/adminAuth";
import { formatDateOnly, formatTimeOnly } from "../../utils/dateTime";
import { ConnectVeeEmblem } from "../landing/CinematicNavbar";
import AdminAnalyticsPanel from "./AdminAnalyticsPanel";
import "../../styles/dashboard.css";

const STATUS_OPTIONS = [
  {
    value: "new",
    label: "New",
    darkTone: "bg-sky-500/15 text-sky-400 border-sky-500/30",
    lightTone: "bg-sky-500/12 text-sky-700 border-sky-500/30",
  },
  {
    value: "pending",
    label: "Pending",
    darkTone: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    lightTone: "bg-amber-500/12 text-amber-700 border-amber-500/35",
  },
  {
    value: "in_progress",
    label: "In Progress",
    darkTone: "bg-indigo-500/15 text-indigo-400 border-indigo-500/30",
    lightTone: "bg-indigo-500/12 text-indigo-700 border-indigo-500/30",
  },
  {
    value: "resolved",
    label: "Resolved",
    darkTone: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    lightTone: "bg-emerald-500/12 text-emerald-700 border-emerald-500/30",
  },
];

const CATEGORY_OPTIONS = [
  { value: "all", label: "All categories" },
  { value: "general", label: "General" },
  { value: "bug", label: "Bug Report" },
  { value: "feature", label: "Feature Request" },
  { value: "account", label: "Account" },
  { value: "security", label: "Security" },
  { value: "other", label: "Other" },
];

function statusMeta(status) {
  return STATUS_OPTIONS.find((s) => s.value === status) || STATUS_OPTIONS[0];
}

function formatTimestamp(ts) {
  if (!ts) return "—";
  return `${formatDateOnly(ts)} · ${formatTimeOnly(ts)}`;
}

export default function AdminDashboard({ admin }) {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === "light";

  const [activeSection, setActiveSection] = useState("feedback"); // "feedback" | "analytics"
  const [stats, setStats] = useState(null);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [statusDraft, setStatusDraft] = useState("new");
  const [savingStatus, setSavingStatus] = useState(false);
  const [noteInput, setNoteInput] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [replyInput, setReplyInput] = useState("");
  const [savingReply, setSavingReply] = useState(false);
  const [actionNotice, setActionNotice] = useState("");

  useEffect(() => {
    document.title = "ConnectVee · Admin Dashboard";
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setSelectedId(null);
        setDetail(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedId]);

  // Debounce search input to minimize backend DB queries
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadStats = useCallback(async () => {
    try {
      const res = await adminFetch("/admin/feedback/stats");
      if (!res.ok) return;
      const data = await res.json();
      setStats(data);
    } catch (err) {
      if (err?.status === 401) {
        navigate("/admin/login", { replace: true });
      }
    }
  }, [navigate]);

  const loadFeedback = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: String(page),
        page_size: "10",
        sort: sortBy,
      });
      if (debouncedQuery) params.set("q", debouncedQuery);
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (categoryFilter !== "all") params.set("category", categoryFilter);

      const res = await adminFetch(`/admin/feedback?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Failed to load feedback (${res.status}).`);
      }
      setItems(Array.isArray(data.items) ? data.items : []);
      setTotalItems(Number(data.total) || 0);
      setTotalPages(Math.max(1, Number(data.total_pages) || 1));
    } catch (err) {
      if (err?.status === 401) {
        navigate("/admin/login", { replace: true });
        return;
      }
      setError(err?.message || "Unable to load feedback inbox.");
    } finally {
      setLoading(false);
    }
  }, [page, sortBy, debouncedQuery, statusFilter, categoryFilter, navigate]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    void loadFeedback();
  }, [loadFeedback]);

  const openDetail = useCallback(
    async (feedbackId) => {
      setSelectedId(feedbackId);
      setDetail(null);
      setDetailError("");
      setActionNotice("");
      setDetailLoading(true);
      try {
        const res = await adminFetch(`/admin/feedback/${encodeURIComponent(feedbackId)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || `Failed to load feedback detail (${res.status}).`);
        }
        setDetail(data);
        setStatusDraft(data.status || "new");
      } catch (err) {
        if (err?.status === 401) {
          navigate("/admin/login", { replace: true });
          return;
        }
        setDetailError(err?.message || "Could not load feedback detail.");
      } finally {
        setDetailLoading(false);
      }
    },
    [navigate],
  );

  const handleUpdateStatus = async () => {
    if (!detail) return;
    setSavingStatus(true);
    setDetailError("");
    setActionNotice("");
    try {
      const res = await adminFetch(`/admin/feedback/${encodeURIComponent(detail.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: statusDraft }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not update feedback status.");
      setDetail((prev) => (prev ? { ...prev, status: data.status } : prev));
      setItems((prev) => prev.map((it) => (it.id === detail.id ? { ...it, status: data.status } : it)));
      setActionNotice("Status updated.");
      void loadStats();
    } catch (err) {
      if (err?.status === 401) {
        navigate("/admin/login", { replace: true });
        return;
      }
      setDetailError(err?.message || "Could not update status.");
    } finally {
      setSavingStatus(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!detail || !noteInput.trim()) return;
    setSavingNote(true);
    setDetailError("");
    setActionNotice("");
    try {
      const res = await adminFetch(`/admin/feedback/${encodeURIComponent(detail.id)}/notes`, {
        method: "POST",
        body: JSON.stringify({ content: noteInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not add internal note.");
      setDetail((prev) => (prev ? { ...prev, notes: [...(prev.notes || []), data.note] } : prev));
      setItems((prev) =>
        prev.map((it) => (it.id === detail.id ? { ...it, notes_count: (it.notes_count || 0) + 1 } : it)),
      );
      setNoteInput("");
      setActionNotice("Internal note saved.");
    } catch (err) {
      if (err?.status === 401) {
        navigate("/admin/login", { replace: true });
        return;
      }
      setDetailError(err?.message || "Could not add note.");
    } finally {
      setSavingNote(false);
    }
  };

  const handleAddReply = async (e) => {
    e.preventDefault();
    if (!detail || !replyInput.trim()) return;
    setSavingReply(true);
    setDetailError("");
    setActionNotice("");
    try {
      const res = await adminFetch(`/admin/feedback/${encodeURIComponent(detail.id)}/replies`, {
        method: "POST",
        body: JSON.stringify({ message: replyInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not record reply.");
      setDetail((prev) => (prev ? { ...prev, replies: [...(prev.replies || []), data.reply] } : prev));
      setItems((prev) =>
        prev.map((it) => (it.id === detail.id ? { ...it, replies_count: (it.replies_count || 0) + 1 } : it)),
      );
      setReplyInput("");
      setActionNotice("Reply recorded in database.");
    } catch (err) {
      if (err?.status === 401) {
        navigate("/admin/login", { replace: true });
        return;
      }
      setDetailError(err?.message || "Could not record reply.");
    } finally {
      setSavingReply(false);
    }
  };

  const handleSignOut = async () => {
    await logoutAdmin();
    navigate("/", { replace: true });
  };

  const statCards = [
    { label: "Total Feedback", value: stats?.total ?? "—", icon: LuInbox, tone: "text-[var(--dash-ink)]" },
    { label: "New", value: stats?.new ?? "—", icon: LuShieldAlert, tone: isLight ? "text-sky-700" : "text-sky-400" },
    { label: "Pending", value: stats?.pending ?? "—", icon: LuClock, tone: isLight ? "text-amber-700" : "text-amber-400" },
    { label: "In Progress", value: stats?.in_progress ?? "—", icon: LuRefreshCw, tone: isLight ? "text-indigo-700" : "text-indigo-400" },
    { label: "Resolved", value: stats?.resolved ?? "—", icon: LuCircleCheck, tone: isLight ? "text-emerald-700" : "text-emerald-400" },
  ];

  return (
    <div
      data-dash-theme={theme}
      className="cv-dash-shell min-h-screen flex flex-col"
      style={{ background: "var(--dash-bg)", color: "var(--dash-ink)" }}
    >
      {/* Top Bar */}
      <header
        className="sticky top-0 z-30 h-16 border-b border-[var(--dash-border)] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 backdrop-blur-xl"
        style={{ background: "var(--dash-header)" }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate("/admin")}
            className="bg-transparent border-0 p-0 cursor-pointer flex items-center shrink-0"
            aria-label="ConnectVee Admin Home"
          >
            <ConnectVeeEmblem darkSurface={!isLight} size={28} />
          </button>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full cv-dash-mono text-[10px] uppercase tracking-[0.1em] border border-[var(--dash-border-strong)] bg-[var(--dash-accent-soft)] text-[var(--dash-accent)]">
            <LuShieldCheck className="w-3 h-3" />
            Admin Console
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {admin?.email && (
            <span className="hidden md:inline text-xs text-[var(--dash-muted)] truncate max-w-[220px]">
              {admin.email}
            </span>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${isLight ? "dark" : "light"} theme`}
            className="w-9 h-9 rounded-full border border-[var(--dash-border)] bg-[var(--dash-surface)] hover:bg-[var(--dash-surface-hover)] flex items-center justify-center cursor-pointer"
          >
            {isLight ? <LuMoon className="w-4 h-4" /> : <LuSun className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] hover:bg-[var(--dash-surface-hover)] text-xs font-medium cursor-pointer"
          >
            <LuLogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Admin Navigation */}
        <nav aria-label="Admin sections" className="flex flex-wrap items-center gap-2 border-b border-[var(--dash-border)] pb-3">
          <button
            type="button"
            onClick={() => setActiveSection("feedback")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
              activeSection === "feedback"
                ? "bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)]"
                : "border border-[var(--dash-border)] text-[var(--dash-muted)] hover:bg-[var(--dash-surface-hover)]"
            }`}
          >
            <LuInbox className="w-3.5 h-3.5" />
            <span>Feedback Management</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSection("analytics")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
              activeSection === "analytics"
                ? "bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)]"
                : "border border-[var(--dash-border)] text-[var(--dash-muted)] hover:bg-[var(--dash-surface-hover)]"
            }`}
          >
            <LuChartLine className="w-3.5 h-3.5" />
            <span>Analytics &amp; Monitoring</span>
          </button>
        </nav>

        {activeSection === "analytics" ? (
          <AdminAnalyticsPanel isLight={isLight} />
        ) : (
        <>
        {/* Heading + Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="cv-dash-display text-2xl sm:text-3xl font-semibold tracking-tight">
              Feedback Management
            </h1>
            <p className="text-xs sm:text-sm text-[var(--dash-muted)] mt-1">
              Review, triage, annotate, and track user feedback securely.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void loadStats();
              void loadFeedback();
            }}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] hover:bg-[var(--dash-surface-hover)] text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            <LuRefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Honest Storage Durability Notice */}
        {stats?.storage && !stats.storage.persistent && (
          <div
            role="status"
            className={`rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex items-start gap-2.5 text-xs ${isLight ? "text-amber-800" : "text-amber-300"}`}
          >
            <LuTriangleAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Free-tier storage notice:</strong> {stats.storage.note} Configure{" "}
              <code className="cv-dash-mono">DATABASE_URL</code> (Neon PostgreSQL) for durable persistence across redeploys.
            </span>
          </div>
        )}
        {stats?.storage?.engine === "postgresql" && (
          <div
            role="status"
            className={`rounded-2xl border px-4 py-2.5 flex items-start gap-2 text-xs ${
              stats.storage.recordings_persistent
                ? `border-emerald-500/25 bg-emerald-500/10 ${isLight ? "text-emerald-800" : "text-emerald-300"}`
                : `border-sky-500/25 bg-sky-500/10 ${isLight ? "text-sky-900" : "text-sky-300"}`
            }`}
          >
            <LuCircleCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>PostgreSQL durable storage active</strong> — feedback, admin accounts, sessions, notification reads,
              scheduled meetings, meeting history, transcripts, summaries, shares, and Locker states survive restarts.
              {stats.storage.recordings_persistent
                ? " Recording videos are durable in object storage."
                : " Video blobs still use local uploads/ until R2/S3 env vars are set."}
              {" "}Live rooms run in single-worker memory mode.
            </span>
          </div>
        )}

        {/* Overview Stat Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className="cv-dash-card rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between text-[var(--dash-muted)]">
                  <span className="cv-dash-mono text-[10px] uppercase tracking-[0.08em]">
                    {card.label}
                  </span>
                  <Icon className="w-4 h-4 opacity-75" />
                </div>
                <div className={`cv-dash-display text-2xl sm:text-3xl font-semibold ${card.tone}`}>
                  {card.value}
                </div>
              </div>
            );
          })}
        </div>

        {/* Filters & Controls */}
        <div className="cv-dash-card rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="relative lg:col-span-5">
            <LuSearch className="w-4 h-4 text-[var(--dash-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, email, message, or ID..."
              className="cv-dash-input h-10 pl-9 pr-3 text-xs"
            />
          </div>
          <div className="lg:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by status"
              className="cv-dash-input h-10 px-3 text-xs"
            >
              <option value="all">All statuses</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by category"
              className="cv-dash-input h-10 px-3 text-xs"
            >
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              aria-label="Sort feedback"
              className="cv-dash-input h-10 px-3 text-xs"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="status">By status</option>
            </select>
          </div>
        </div>

        {/* Main Content Grid: Inbox + Detail View */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Inbox List */}
          <div className={`${selectedId ? "lg:col-span-7" : "lg:col-span-12"} cv-dash-card rounded-2xl overflow-hidden`}>
            <div className="px-4 py-3 border-b border-[var(--dash-border)] flex items-center justify-between text-xs text-[var(--dash-muted)]">
              <span className="cv-dash-mono uppercase tracking-[0.08em]">
                Inbox ({totalItems})
              </span>
              <span>
                Page {page} of {totalPages}
              </span>
            </div>

            {error && (
              <div className="p-5 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-400 bg-rose-500/5 border-b border-[var(--dash-border)]">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => void loadFeedback()}
                  className="px-3 py-1.5 rounded-full border border-rose-500/30 hover:bg-rose-500/10 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {loading ? (
              <div className="p-8 text-center text-xs text-[var(--dash-muted)]">
                Loading feedback inbox...
              </div>
            ) : items.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <LuInbox className="w-8 h-8 mx-auto text-[var(--dash-muted)] opacity-50" />
                <p className="text-sm font-medium">No feedback matches your filters</p>
                <p className="text-xs text-[var(--dash-muted)]">
                  New submissions from the ConnectVee feedback dialog will appear here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--dash-border)]">
                {items.map((item) => {
                  const meta = statusMeta(item.status);
                  const active = selectedId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void openDetail(item.id)}
                      className={`w-full text-left p-4 transition-colors cursor-pointer ${
                        active
                          ? "bg-[var(--dash-accent-soft)]"
                          : "hover:bg-[var(--dash-surface-hover)]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-semibold truncate">{item.name}</span>
                          <span className="text-xs text-[var(--dash-muted)] truncate hidden sm:inline">
                            {item.email}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="cv-dash-mono text-[10px] uppercase px-2 py-0.5 rounded-full border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] text-[var(--dash-muted)]">
                            {item.category}
                          </span>
                          <span className={`cv-dash-mono text-[10px] uppercase px-2 py-0.5 rounded-full border ${isLight ? meta.lightTone : meta.darkTone}`}>
                            {meta.label}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-[var(--dash-muted)] line-clamp-2 leading-relaxed">
                        {item.message}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--dash-subtle)]">
                        <span className="cv-dash-mono">{item.id}</span>
                        <div className="flex items-center gap-3">
                          {(item.notes_count > 0 || item.replies_count > 0) && (
                            <span className="inline-flex items-center gap-1">
                              <LuMessageSquare className="w-3 h-3" />
                              {item.notes_count + item.replies_count}
                            </span>
                          )}
                          <span>{formatTimestamp(item.created_at)}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Pagination */}
            <div className="px-4 py-3 border-t border-[var(--dash-border)] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || loading}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[var(--dash-border-strong)] text-xs font-medium cursor-pointer disabled:opacity-40"
              >
                <LuChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <span className="text-xs text-[var(--dash-muted)]">
                Showing {items.length} of {totalItems}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || loading}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[var(--dash-border-strong)] text-xs font-medium cursor-pointer disabled:opacity-40"
              >
                Next
                <LuChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Feedback Detail Panel */}
          {selectedId && (
            <div className="lg:col-span-5 cv-dash-card rounded-2xl p-5 space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-[var(--dash-border)] pb-3">
                <div className="min-w-0">
                  <div className="cv-dash-mono text-[10px] uppercase tracking-[0.1em] text-[var(--dash-accent)]">
                    Feedback Detail
                  </div>
                  <h2 className="cv-dash-display text-lg font-semibold truncate mt-0.5">
                    {detail?.name || selectedId}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(null);
                    setDetail(null);
                  }}
                  aria-label="Close detail view"
                  className="p-1.5 rounded-full border border-[var(--dash-border)] text-[var(--dash-muted)] hover:text-[var(--dash-ink)] cursor-pointer shrink-0"
                >
                  <LuX className="w-4 h-4" />
                </button>
              </div>

              {detailLoading ? (
                <p className="py-6 text-center text-xs text-[var(--dash-muted)]">Loading detail...</p>
              ) : detailError && !detail ? (
                <div className="text-xs text-rose-400 space-y-2">
                  <p>{detailError}</p>
                  <button
                    type="button"
                    onClick={() => void openDetail(selectedId)}
                    className="px-3 py-1.5 rounded-full border border-rose-500/30 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : detail ? (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)]">
                    <div>
                      <span className="text-[var(--dash-subtle)] block">Email</span>
                      <span className="font-medium break-all">{detail.email}</span>
                    </div>
                    <div>
                      <span className="text-[var(--dash-subtle)] block">Category</span>
                      <span className="font-medium capitalize">{detail.category}</span>
                    </div>
                    <div>
                      <span className="text-[var(--dash-subtle)] block">Submitted</span>
                      <span className="font-medium">{formatTimestamp(detail.created_at)}</span>
                    </div>
                    <div>
                      <span className="text-[var(--dash-subtle)] block">ID</span>
                      <span className="cv-dash-mono text-[11px]">{detail.id}</span>
                    </div>
                    {detail.user_uid && (
                      <div className="col-span-2">
                        <span className="text-[var(--dash-subtle)] block">Account UID</span>
                        <span className="cv-dash-mono text-[11px] break-all">{detail.user_uid}</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <span className="cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)]">
                      Message
                    </span>
                    <p className="p-3.5 rounded-xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] whitespace-pre-wrap leading-relaxed">
                      {detail.message}
                    </p>
                  </div>

                  {/* Status Update */}
                  <div className="space-y-1.5">
                    <span className="cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)]">
                      Status
                    </span>
                    <div className="flex items-center gap-2">
                      <select
                        value={statusDraft}
                        onChange={(e) => setStatusDraft(e.target.value)}
                        className="cv-dash-input h-9 px-3 text-xs flex-1"
                      >
                        {STATUS_OPTIONS.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleUpdateStatus}
                        disabled={savingStatus || statusDraft === detail.status}
                        className="cv-dash-primary-btn h-9 px-4 shrink-0"
                      >
                        {savingStatus ? "Saving..." : "Update"}
                      </button>
                    </div>
                  </div>

                  {detailError && <p className="text-rose-400">{detailError}</p>}
                  {actionNotice && <p className="text-emerald-400">{actionNotice}</p>}

                  {/* Internal Notes */}
                  <div className="space-y-2 pt-2 border-t border-[var(--dash-border)]">
                    <span className="cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)]">
                      Internal Notes ({detail.notes?.length || 0})
                    </span>
                    {(detail.notes || []).map((n) => (
                      <div key={n.id} className="p-2.5 rounded-xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] space-y-1">
                        <p className="whitespace-pre-wrap">{n.content}</p>
                        <div className="text-[10px] text-[var(--dash-subtle)]">
                          {n.admin_email} · {formatTimestamp(n.created_at)}
                        </div>
                      </div>
                    ))}
                    <form onSubmit={handleAddNote} className="space-y-2">
                      <textarea
                        rows={2}
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder="Add private internal note..."
                        className="cv-dash-input p-2.5 text-xs resize-none"
                      />
                      <button
                        type="submit"
                        disabled={savingNote || !noteInput.trim()}
                        className="px-3.5 py-1.5 rounded-full border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] hover:bg-[var(--dash-surface-hover)] text-xs font-medium cursor-pointer disabled:opacity-45"
                      >
                        {savingNote ? "Saving..." : "Add Note"}
                      </button>
                    </form>
                  </div>

                  {/* Replies */}
                  <div className="space-y-2 pt-2 border-t border-[var(--dash-border)]">
                    <span className="cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)]">
                      Recorded Replies ({detail.replies?.length || 0})
                    </span>
                    {(detail.replies || []).map((r) => (
                      <div key={r.id} className="p-2.5 rounded-xl border border-[var(--dash-border)] bg-[var(--dash-accent-soft)] space-y-1">
                        <p className="whitespace-pre-wrap">{r.message}</p>
                        <div className="text-[10px] text-[var(--dash-muted)]">
                          {r.admin_email} · {formatTimestamp(r.created_at)} · {r.delivery_status}
                        </div>
                      </div>
                    ))}
                    <form onSubmit={handleAddReply} className="space-y-2">
                      <textarea
                        rows={2}
                        value={replyInput}
                        onChange={(e) => setReplyInput(e.target.value)}
                        placeholder="Draft/record response (saved in database; email sending not triggered here)..."
                        className="cv-dash-input p-2.5 text-xs resize-none"
                      />
                      <button
                        type="submit"
                        disabled={savingReply || !replyInput.trim()}
                        className="cv-dash-primary-btn h-8 px-4"
                      >
                        {savingReply ? "Saving..." : "Save Reply"}
                      </button>
                    </form>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
        </>
        )}
      </main>
    </div>
  );
}
