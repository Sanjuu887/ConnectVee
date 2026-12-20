import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  LuActivity,
  LuBug,
  LuChevronLeft,
  LuChevronRight,
  LuCircleAlert,
  LuGlobe,
  LuInfo,
  LuRefreshCw,
  LuSearch,
  LuTrendingUp,
  LuUserCheck,
  LuUserPlus,
  LuUsers,
  LuVideo,
  LuX,
} from "react-icons/lu";
import { adminFetch } from "../../utils/adminAuth";
import { formatDateOnly, formatTimeOnly } from "../../utils/dateTime";

const RANGE_OPTIONS = [
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "90d", label: "Last 90 days" },
  { key: "custom", label: "Custom" },
];

const SUB_TABS = [
  { key: "overview", label: "Overview", icon: LuTrendingUp },
  { key: "website", label: "Website Traffic", icon: LuGlobe },
  { key: "users", label: "User Growth & Activity", icon: LuUsers },
  { key: "meetings", label: "Meeting Analytics", icon: LuVideo },
  { key: "errors", label: "Error Monitoring", icon: LuBug },
];

const SEVERITY_TONES = {
  critical: {
    dark: "bg-rose-500/20 text-rose-300 border-rose-500/40",
    light: "bg-rose-500/12 text-rose-700 border-rose-500/35",
  },
  high: {
    dark: "bg-orange-500/15 text-orange-300 border-orange-500/35",
    light: "bg-orange-500/12 text-orange-700 border-orange-500/35",
  },
  medium: {
    dark: "bg-amber-500/15 text-amber-300 border-amber-500/35",
    light: "bg-amber-500/12 text-amber-700 border-amber-500/35",
  },
  low: {
    dark: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    light: "bg-sky-500/12 text-sky-700 border-sky-500/30",
  },
};

function formatTs(ts) {
  if (!ts) return "—";
  return `${formatDateOnly(ts)} · ${formatTimeOnly(ts)}`;
}

function fmtNum(val) {
  if (val === null || val === undefined) return "—";
  return Number(val).toLocaleString();
}

function TrendChart({ title, subtitle, data, series, isLight, emptyText = "No events recorded in this period." }) {
  const safeData = Array.isArray(data) ? data : [];
  const hasAnyValue = safeData.some((d) => series.some((s) => Number(d[s.key] || 0) > 0));
  const width = 640;
  const height = 180;
  const padL = 34;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxVal = Math.max(
    1,
    ...safeData.flatMap((d) => series.map((s) => Number(d[s.key] || 0))),
  );
  const stepX = safeData.length > 1 ? plotW / (safeData.length - 1) : 0;

  const toPoints = (key) =>
    safeData.map((d, i) => {
      const x = safeData.length > 1 ? padL + i * stepX : padL + plotW / 2;
      const y = padT + plotH - (Number(d[key] || 0) / maxVal) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

  const labelStep = Math.max(1, Math.ceil(safeData.length / 6));

  return (
    <div className="cv-dash-card rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          {subtitle && <p className="text-[11px] text-[var(--dash-muted)] mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5 text-[var(--dash-muted)]">
              <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      {!hasAnyValue || safeData.length === 0 ? (
        <div className="h-[160px] flex items-center justify-center rounded-xl border border-dashed border-[var(--dash-border)] text-xs text-[var(--dash-muted)]">
          {emptyText}
        </div>
      ) : (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible" role="img" aria-label={title}>
          {[0, 0.5, 1].map((frac) => {
            const y = padT + plotH * (1 - frac);
            const labelVal = Math.round(maxVal * frac);
            return (
              <g key={frac}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke={isLight ? "rgba(10,15,20,0.08)" : "rgba(255,255,255,0.08)"}
                  strokeDasharray={frac === 0 ? undefined : "3 3"}
                />
                <text
                  x={padL - 6}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="9"
                  fill={isLight ? "#64707e" : "#94a3b8"}
                >
                  {labelVal}
                </text>
              </g>
            );
          })}

          {series.map((s) => {
            const pts = toPoints(s.key);
            if (safeData.length === 1) {
              const [cx, cy] = pts[0].split(",");
              return <circle key={s.key} cx={cx} cy={cy} r="4.5" fill={s.color} />;
            }
            return (
              <polyline
                key={s.key}
                fill="none"
                stroke={s.color}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={pts.join(" ")}
              />
            );
          })}

          {safeData.map((d, i) => {
            if (i % labelStep !== 0 && i !== safeData.length - 1) return null;
            const x = safeData.length > 1 ? padL + i * stepX : padL + plotW / 2;
            const shortDate = typeof d.date === "string" && d.date.length >= 10 ? d.date.slice(5) : d.date;
            return (
              <text
                key={`${d.date}-${i}`}
                x={x}
                y={height - 6}
                textAnchor="middle"
                fontSize="9"
                fill={isLight ? "#64707e" : "#94a3b8"}
              >
                {shortDate}
              </text>
            );
          })}
        </svg>
      )}
    </div>
  );
}

function MetricCard({ label, value, sub, icon: Icon, tone }) {
  return (
    <div className="cv-dash-card rounded-2xl p-4 space-y-1.5">
      <div className="flex items-center justify-between text-[var(--dash-muted)] gap-2">
        <span className="cv-dash-mono text-[10px] uppercase tracking-[0.08em] truncate">{label}</span>
        {Icon && <Icon className="w-4 h-4 shrink-0 opacity-75" />}
      </div>
      <div className={`cv-dash-display text-2xl sm:text-3xl font-semibold ${tone || "text-[var(--dash-ink)]"}`}>
        {value}
      </div>
      {sub && <p className="text-[11px] text-[var(--dash-muted)]">{sub}</p>}
    </div>
  );
}

function EmptyNotice({ title, description }) {
  return (
    <div className="p-8 text-center space-y-1.5">
      <LuInfo className="w-6 h-6 mx-auto text-[var(--dash-muted)] opacity-60" />
      <p className="text-sm font-medium">{title}</p>
      <p className="text-xs text-[var(--dash-muted)] max-w-md mx-auto">{description}</p>
    </div>
  );
}

export default function AdminAnalyticsPanel({ isLight }) {
  const navigate = useNavigate();
  const [rangeKey, setRangeKey] = useState("7d");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [subTab, setSubTab] = useState("overview");

  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Error monitoring table state
  const [errorData, setErrorData] = useState(null);
  const [errorLoading, setErrorLoading] = useState(false);
  const [severityFilter, setSeverityFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [appFilter, setAppFilter] = useState("all");
  const [errorSearch, setErrorSearch] = useState("");
  const [debouncedErrorSearch, setDebouncedErrorSearch] = useState("");
  const [errorPage, setErrorPage] = useState(1);
  const [selectedError, setSelectedError] = useState(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedErrorSearch(errorSearch.trim());
      setErrorPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [errorSearch]);

  const buildRangeParams = useCallback(() => {
    const params = new URLSearchParams({ range: rangeKey });
    if (rangeKey === "custom" && customStart && customEnd) {
      params.set("start", customStart);
      params.set("end", customEnd);
    }
    return params;
  }, [rangeKey, customStart, customEnd]);

  const loadOverview = useCallback(async () => {
    if (rangeKey === "custom" && (!customStart || !customEnd)) return;
    setLoading(true);
    setError("");
    try {
      const res = await adminFetch(`/admin/analytics/overview?${buildRangeParams().toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || `Failed to load analytics (${res.status}).`);
      setOverview(data);
    } catch (err) {
      if (err?.status === 401) {
        navigate("/admin/login", { replace: true });
        return;
      }
      setError(err?.message || "Unable to load analytics overview.");
    } finally {
      setLoading(false);
    }
  }, [buildRangeParams, rangeKey, customStart, customEnd, navigate]);

  const loadErrors = useCallback(async () => {
    if (rangeKey === "custom" && (!customStart || !customEnd)) return;
    setErrorLoading(true);
    try {
      const params = buildRangeParams();
      params.set("page", String(errorPage));
      params.set("page_size", "15");
      if (severityFilter !== "all") params.set("severity", severityFilter);
      if (categoryFilter !== "all") params.set("category", categoryFilter);
      if (appFilter !== "all") params.set("app", appFilter);
      if (debouncedErrorSearch) params.set("q", debouncedErrorSearch);

      const res = await adminFetch(`/admin/analytics/errors?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || `Failed to load errors (${res.status}).`);
      setErrorData(data);
    } catch (err) {
      if (err?.status === 401) {
        navigate("/admin/login", { replace: true });
        return;
      }
      setError(err?.message || "Unable to load error logs.");
    } finally {
      setErrorLoading(false);
    }
  }, [
    buildRangeParams,
    rangeKey,
    customStart,
    customEnd,
    errorPage,
    severityFilter,
    categoryFilter,
    appFilter,
    debouncedErrorSearch,
    navigate,
  ]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (subTab === "errors") {
      void loadErrors();
    }
  }, [subTab, loadErrors]);

  const website = overview?.website || {};
  const users = overview?.users || {};
  const firebase = users.firebase || {};
  const meetings = overview?.meetings || {};
  const errSummary = overview?.errors || {};
  const trends = overview?.trends || [];

  const totalMeetingsDisplay =
    meetings.persisted_meetings_total > 0 || meetings.meetings_created > 0
      ? Math.max(Number(meetings.persisted_meetings_total || 0), Number(meetings.meetings_created || 0))
      : 0;

  return (
    <div className="space-y-5">
      {/* Header & Date Filter Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="cv-dash-display text-2xl sm:text-3xl font-semibold tracking-tight">
            Analytics &amp; Monitoring
          </h1>
          <p className="text-xs sm:text-sm text-[var(--dash-muted)] mt-1">
            First-party privacy-minimal metrics, Firebase registration totals, platform activity, and sanitized error logs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadOverview();
            if (subTab === "errors") void loadErrors();
          }}
          disabled={loading || errorLoading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[var(--dash-border-strong)] bg-[var(--dash-surface)] hover:bg-[var(--dash-surface-hover)] text-xs font-medium cursor-pointer disabled:opacity-50"
        >
          <LuRefreshCw className={`w-3.5 h-3.5 ${loading || errorLoading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Honest Tracking Start Notice */}
      {overview?.tracking_started_at && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs ${
            isLight
              ? "border-sky-500/25 bg-sky-500/10 text-sky-900"
              : "border-sky-500/25 bg-sky-500/10 text-sky-300"
          }`}
        >
          <LuInfo className="w-4 h-4 shrink-0" />
          <span>
            <strong>First-party tracking started:</strong> {formatTs(overview.tracking_started_at)}. Historical visitor
            and signup events before this date are unavailable (not zero activity). Admin traffic and detected bots are excluded.
          </span>
        </div>
      )}

      {/* Date Range Filter Controls */}
      <div className="cv-dash-card rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => {
                setRangeKey(opt.key);
                setErrorPage(1);
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                rangeKey === opt.key
                  ? "bg-[var(--dash-btn-bg)] text-[var(--dash-btn-text)]"
                  : "border border-[var(--dash-border)] text-[var(--dash-muted)] hover:bg-[var(--dash-surface-hover)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {rangeKey === "custom" && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              aria-label="Start date"
              className="cv-dash-input h-8 px-2.5 text-xs"
            />
            <span className="text-[var(--dash-muted)]">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              aria-label="End date"
              className="cv-dash-input h-8 px-2.5 text-xs"
            />
          </div>
        )}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--dash-border)] pb-3">
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSubTab(tab.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-[var(--dash-accent-soft)] text-[var(--dash-accent)] border border-[var(--dash-border-strong)]"
                  : "text-[var(--dash-muted)] hover:bg-[var(--dash-surface-hover)] border border-transparent"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-400">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="px-3 py-1 rounded-full border border-rose-500/30 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !overview ? (
        <div className="cv-dash-card rounded-2xl p-10 text-center text-xs text-[var(--dash-muted)]">
          Loading analytics &amp; monitoring metrics...
        </div>
      ) : (
        <>
          {/* OVERVIEW */}
          {subTab === "overview" && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <MetricCard label="Total Visitors" value={fmtNum(website.unique_visitors ?? 0)} sub={`${fmtNum(website.total_page_views ?? 0)} page views`} icon={LuGlobe} />
                <MetricCard
                  label="Registered Users"
                  value={firebase.available ? fmtNum(firebase.total_registered_users) : "N/A"}
                  sub={firebase.available ? "Firebase Auth source" : "Firebase creds unset"}
                  icon={LuUsers}
                />
                <MetricCard label="Active Users" value={fmtNum(users.active_in_range ?? 0)} sub={`DAU ${fmtNum(users.dau ?? 0)} · MAU ${fmtNum(users.mau ?? 0)}`} icon={LuUserCheck} />
                <MetricCard label="Total Meetings" value={fmtNum(totalMeetingsDisplay)} sub={`${fmtNum(meetings.meetings_created ?? 0)} tracked in range`} icon={LuVideo} />
                <MetricCard label="Failed Signups" value={fmtNum(users.signup_failed ?? 0)} sub={`${fmtNum(users.signup_success ?? 0)} succeeded`} icon={LuUserPlus} tone={users.signup_failed > 0 ? (isLight ? "text-amber-700" : "text-amber-400") : undefined} />
                <MetricCard label="Total Errors" value={fmtNum(errSummary.total ?? 0)} sub={`${fmtNum(errSummary.by_severity?.critical ?? 0)} critical`} icon={LuCircleAlert} tone={errSummary.total > 0 ? (isLight ? "text-rose-700" : "text-rose-400") : undefined} />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <TrendChart
                  title="Visitor Trends"
                  subtitle="Unique anonymous visitors and page views per UTC day"
                  data={trends}
                  isLight={isLight}
                  series={[
                    { key: "visitors", label: "Unique Visitors", color: "#0284c7" },
                    { key: "page_views", label: "Page Views", color: "#38bdf8" },
                  ]}
                />
                <TrendChart
                  title="Signup Trends"
                  subtitle="Successful and failed registration attempts"
                  data={trends}
                  isLight={isLight}
                  series={[
                    { key: "signups", label: "Successful", color: "#10b981" },
                    { key: "failed_signups", label: "Failed", color: "#f59e0b" },
                  ]}
                />
                <TrendChart
                  title="Active User Trends"
                  subtitle="Distinct authenticated users active per UTC day"
                  data={trends}
                  isLight={isLight}
                  series={[{ key: "active_users", label: "Active Users", color: "#6366f1" }]}
                />
                <TrendChart
                  title="Meeting Activity"
                  subtitle="Meetings created and successful joins"
                  data={trends}
                  isLight={isLight}
                  series={[
                    { key: "meetings_created", label: "Created", color: "#0ea5e9" },
                    { key: "meeting_joins", label: "Joins", color: "#14b8a6" },
                  ]}
                />
              </div>

              <TrendChart
                title="Error Trends"
                subtitle="Sanitized frontend and backend error events per UTC day"
                data={trends}
                isLight={isLight}
                series={[{ key: "errors", label: "Errors", color: "#ef4444" }]}
                emptyText="No errors recorded in this period."
              />
            </div>
          )}

          {/* WEBSITE TRAFFIC */}
          {subTab === "website" && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <MetricCard label="Unique Visitors" value={fmtNum(website.unique_visitors ?? 0)} icon={LuGlobe} />
                <MetricCard label="Page Views" value={fmtNum(website.total_page_views ?? 0)} icon={LuActivity} />
                <MetricCard label="New vs Returning" value={`${fmtNum(website.new_visitors ?? 0)} / ${fmtNum(website.returning_visitors ?? 0)}`} sub="Anonymous visitor split" icon={LuUsers} />
                <MetricCard label="Signup Conversion" value={`${Number(website.visitor_to_signup_rate ?? 0).toFixed(1)}%`} sub="Visitor-to-signup rate" icon={LuTrendingUp} />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <MetricCard label="Daily Visitors" value={fmtNum(website.daily_visitors ?? 0)} sub="Today (UTC)" />
                <MetricCard label="Weekly Visitors" value={fmtNum(website.weekly_visitors ?? 0)} sub="Last 7 days" />
                <MetricCard label="Monthly Visitors" value={fmtNum(website.monthly_visitors ?? 0)} sub="Last 30 days" />
              </div>

              <TrendChart
                title="Traffic Over Time"
                subtitle={`Bots excluded in range: ${fmtNum(website.bot_events_excluded ?? 0)}`}
                data={trends}
                isLight={isLight}
                series={[
                  { key: "visitors", label: "Unique Visitors", color: "#0284c7" },
                  { key: "page_views", label: "Page Views", color: "#38bdf8" },
                ]}
              />

              <div className="cv-dash-card rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--dash-border)] text-xs font-semibold">
                  Most Visited Pages
                </div>
                {!website.top_pages?.length ? (
                  <EmptyNotice
                    title="No page views recorded yet"
                    description="Page views from Portal and Meeting apps appear here once visitors browse after tracking started."
                  />
                ) : (
                  <div className="divide-y divide-[var(--dash-border)]">
                    {website.top_pages.map((p) => (
                      <div key={`${p.app}-${p.path}`} className="px-4 py-2.5 flex items-center justify-between text-xs gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="cv-dash-mono text-[10px] uppercase px-2 py-0.5 rounded-full border border-[var(--dash-border)] text-[var(--dash-muted)]">
                            {p.app}
                          </span>
                          <span className="cv-dash-mono truncate">{p.path}</span>
                        </div>
                        <span className="font-semibold shrink-0">{fmtNum(p.views)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* USER GROWTH & ACTIVITY */}
          {subTab === "users" && (
            <div className="space-y-5">
              {!firebase.available && (
                <div className={`rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs flex items-start gap-2.5 ${isLight ? "text-amber-800" : "text-amber-300"}`}>
                  <LuInfo className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>Registered user totals unavailable:</strong> {firebase.reason || "Firebase Admin SDK is not configured."}{" "}
                    First-party signup/login event counts from tracking start remain shown below.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <MetricCard label="Total Registered" value={firebase.available ? fmtNum(firebase.total_registered_users) : "Unavailable"} sub="Firebase Auth records" icon={LuUsers} />
                <MetricCard label="New Today" value={firebase.available ? fmtNum(firebase.new_today) : "—"} sub="Firebase UTC day" icon={LuUserPlus} />
                <MetricCard label="New This Week" value={firebase.available ? fmtNum(firebase.new_this_week) : "—"} sub="Last 7 days" icon={LuUserPlus} />
                <MetricCard label="New This Month" value={firebase.available ? fmtNum(firebase.new_this_month) : "—"} sub="Last 30 days" icon={LuUserPlus} />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <MetricCard label="DAU" value={fmtNum(users.dau ?? 0)} sub="Active today (UTC)" icon={LuUserCheck} />
                <MetricCard label="WAU" value={fmtNum(users.wau ?? 0)} sub="Active last 7 days" icon={LuUserCheck} />
                <MetricCard label="MAU" value={fmtNum(users.mau ?? 0)} sub="Active last 30 days" icon={LuUserCheck} />
                <MetricCard label="Returning Users" value={fmtNum(users.returning_users ?? 0)} sub="Seen prior to range" icon={LuActivity} />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <MetricCard label="Successful Signups" value={fmtNum(users.signup_success ?? 0)} sub="Tracked events" />
                <MetricCard label="Failed Signups" value={fmtNum(users.signup_failed ?? 0)} sub="Observable failures" />
                <MetricCard label="Successful Logins" value={fmtNum(users.login_success ?? 0)} sub="Tracked events" />
                <MetricCard label="Failed Logins" value={fmtNum(users.login_failed ?? 0)} sub="Observable failures" />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <TrendChart
                  title="Registration Events"
                  subtitle="Observable signup successes vs failures"
                  data={trends}
                  isLight={isLight}
                  series={[
                    { key: "signups", label: "Succeeded", color: "#10b981" },
                    { key: "failed_signups", label: "Failed", color: "#f59e0b" },
                  ]}
                />
                <TrendChart
                  title="Active Users"
                  subtitle="Distinct verified accounts active per day"
                  data={trends}
                  isLight={isLight}
                  series={[{ key: "active_users", label: "Active Users", color: "#6366f1" }]}
                />
              </div>
            </div>
          )}

          {/* MEETING ANALYTICS */}
          {subTab === "meetings" && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <MetricCard label="Meetings Created" value={fmtNum(meetings.meetings_created ?? 0)} sub={`${fmtNum(meetings.persisted_meetings_total ?? 0)} persisted total`} icon={LuVideo} />
                <MetricCard label="Successful Joins" value={fmtNum(meetings.successful_joins ?? 0)} icon={LuUserCheck} />
                <MetricCard label="Failed Joins" value={fmtNum(meetings.failed_joins ?? 0)} icon={LuCircleAlert} />
                <MetricCard label="Connection Failures" value={fmtNum(meetings.connection_failures ?? 0)} icon={LuActivity} />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <MetricCard label="AI Assistant Uses" value={fmtNum(meetings.assistant_usage ?? 0)} sub="Translate & summarize" />
                <MetricCard label="Collaboration Uses" value={fmtNum(meetings.collaboration_usage ?? 0)} sub="Shared room sessions" />
                <MetricCard label="Recordings Created" value={fmtNum(meetings.recordings_created ?? 0)} sub="No media content stored" />
                <MetricCard label="Recording Playbacks" value={fmtNum(meetings.recording_playbacks ?? 0)} sub="Video stream requests" />
              </div>

              <div className="cv-dash-card rounded-2xl p-4 sm:p-5 space-y-2">
                <h3 className="text-sm font-semibold">Normal vs Inclusive Mode Usage</h3>
                <p className="text-xs text-[var(--dash-muted)]">
                  Mode usage tracking is observational only and does not modify meeting mode behavior.
                  {meetings.normal_mode_usage === 0 && meetings.inclusive_mode_usage === 0 && (
                    <span> No mode-selection telemetry recorded yet in this period.</span>
                  )}
                </p>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="rounded-xl border border-[var(--dash-border)] p-3">
                    <div className="cv-dash-mono text-[10px] uppercase text-[var(--dash-muted)]">Normal Mode</div>
                    <div className="cv-dash-display text-xl font-semibold mt-1">{fmtNum(meetings.normal_mode_usage ?? 0)}</div>
                  </div>
                  <div className="rounded-xl border border-[var(--dash-border)] p-3">
                    <div className="cv-dash-mono text-[10px] uppercase text-[var(--dash-muted)]">Inclusive Mode</div>
                    <div className="cv-dash-display text-xl font-semibold mt-1">{fmtNum(meetings.inclusive_mode_usage ?? 0)}</div>
                  </div>
                </div>
              </div>

              <TrendChart
                title="Meeting Activity Over Time"
                subtitle="Daily meetings created and successful joins"
                data={trends}
                isLight={isLight}
                series={[
                  { key: "meetings_created", label: "Created", color: "#0ea5e9" },
                  { key: "meeting_joins", label: "Joins", color: "#14b8a6" },
                ]}
              />
            </div>
          )}

          {/* ERROR MONITORING */}
          {subTab === "errors" && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <MetricCard label="Total Errors" value={fmtNum(errSummary.total ?? 0)} icon={LuBug} />
                <MetricCard label="Critical" value={fmtNum(errSummary.by_severity?.critical ?? 0)} tone={isLight ? "text-rose-700" : "text-rose-400"} />
                <MetricCard label="High" value={fmtNum(errSummary.by_severity?.high ?? 0)} tone={isLight ? "text-orange-700" : "text-orange-400"} />
                <MetricCard label="Medium" value={fmtNum(errSummary.by_severity?.medium ?? 0)} tone={isLight ? "text-amber-700" : "text-amber-400"} />
                <MetricCard label="Low" value={fmtNum(errSummary.by_severity?.low ?? 0)} tone={isLight ? "text-sky-700" : "text-sky-400"} />
              </div>

              <TrendChart
                title="Error Trend"
                subtitle="Sanitized frontend & backend errors per UTC day"
                data={errorData?.trends || trends}
                isLight={isLight}
                series={[{ key: "errors", label: "Errors", color: "#ef4444" }]}
                emptyText="No errors recorded in this period."
              />

              {/* Most Frequently Occurring Errors */}
              {errorData?.top_errors?.length > 0 && (
                <div className="cv-dash-card rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-[var(--dash-border)] text-xs font-semibold">
                    Most Frequently Occurring Errors
                  </div>
                  <div className="divide-y divide-[var(--dash-border)]">
                    {errorData.top_errors.map((grp) => {
                      const tone = SEVERITY_TONES[grp.severity] || SEVERITY_TONES.low;
                      return (
                        <div key={grp.fingerprint} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`cv-dash-mono text-[10px] uppercase px-2 py-0.5 rounded-full border ${isLight ? tone.light : tone.dark}`}>
                                {grp.severity}
                              </span>
                              <span className="cv-dash-mono text-[10px] uppercase px-2 py-0.5 rounded-full border border-[var(--dash-border)] text-[var(--dash-muted)]">
                                {grp.app} · {grp.category}
                              </span>
                              {grp.endpoint && <span className="cv-dash-mono text-[11px] text-[var(--dash-muted)]">{grp.endpoint}</span>}
                            </div>
                            <p className="truncate">{grp.message}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-semibold">{fmtNum(grp.count)}×</div>
                            <div className="text-[10px] text-[var(--dash-muted)]">{formatTs(grp.last_seen)}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Error Filters */}
              <div className="cv-dash-card rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
                <div className="relative lg:col-span-5">
                  <LuSearch className="w-4 h-4 text-[var(--dash-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={errorSearch}
                    onChange={(e) => setErrorSearch(e.target.value)}
                    placeholder="Search message, endpoint, correlation ID..."
                    className="cv-dash-input h-10 pl-9 pr-3 text-xs"
                  />
                </div>
                <div className="lg:col-span-2">
                  <select
                    value={severityFilter}
                    onChange={(e) => { setSeverityFilter(e.target.value); setErrorPage(1); }}
                    aria-label="Filter by severity"
                    className="cv-dash-input h-10 px-3 text-xs"
                  >
                    <option value="all">All severities</option>
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <div className="lg:col-span-3">
                  <select
                    value={categoryFilter}
                    onChange={(e) => { setCategoryFilter(e.target.value); setErrorPage(1); }}
                    aria-label="Filter by category"
                    className="cv-dash-input h-10 px-3 text-xs"
                  >
                    <option value="all">All categories</option>
                    <option value="js_exception">JS Exception</option>
                    <option value="unhandled_rejection">Unhandled Rejection</option>
                    <option value="api_failure">API Failure</option>
                    <option value="auth_failure">Auth Failure</option>
                    <option value="meeting_ui">Meeting UI</option>
                    <option value="http_4xx">HTTP 4xx</option>
                    <option value="http_5xx">HTTP 5xx</option>
                    <option value="api_exception">API Exception</option>
                    <option value="db_failure">DB Failure</option>
                    <option value="recording_failure">Recording Failure</option>
                  </select>
                </div>
                <div className="lg:col-span-2">
                  <select
                    value={appFilter}
                    onChange={(e) => { setAppFilter(e.target.value); setErrorPage(1); }}
                    aria-label="Filter by app"
                    className="cv-dash-input h-10 px-3 text-xs"
                  >
                    <option value="all">All apps</option>
                    <option value="portal">Portal</option>
                    <option value="meeting">Meeting</option>
                    <option value="collaboration">Collaboration</option>
                    <option value="assistant">AI Assistant</option>
                    <option value="backend">Backend</option>
                  </select>
                </div>
              </div>

              {/* Recent Errors List + Detail */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className={`${selectedError ? "lg:col-span-7" : "lg:col-span-12"} cv-dash-card rounded-2xl overflow-hidden`}>
                  <div className="px-4 py-3 border-b border-[var(--dash-border)] flex items-center justify-between text-xs text-[var(--dash-muted)]">
                    <span className="cv-dash-mono uppercase tracking-[0.08em]">
                      Recent Errors ({fmtNum(errorData?.total ?? 0)})
                    </span>
                    <span>
                      Page {errorPage} of {errorData?.total_pages ?? 1}
                    </span>
                  </div>

                  {errorLoading ? (
                    <div className="p-8 text-center text-xs text-[var(--dash-muted)]">Loading error logs...</div>
                  ) : !errorData?.items?.length ? (
                    <EmptyNotice
                      title="No errors match your filters"
                      description="Sanitized runtime and API errors will appear here automatically."
                    />
                  ) : (
                    <div className="divide-y divide-[var(--dash-border)]">
                      {errorData.items.map((item) => {
                        const tone = SEVERITY_TONES[item.severity] || SEVERITY_TONES.low;
                        const active = selectedError?.id === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedError(item)}
                            className={`w-full text-left p-4 transition-colors cursor-pointer ${
                              active ? "bg-[var(--dash-accent-soft)]" : "hover:bg-[var(--dash-surface-hover)]"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`cv-dash-mono text-[10px] uppercase px-2 py-0.5 rounded-full border ${isLight ? tone.light : tone.dark}`}>
                                  {item.severity}
                                </span>
                                <span className="cv-dash-mono text-[10px] uppercase px-2 py-0.5 rounded-full border border-[var(--dash-border)] text-[var(--dash-muted)]">
                                  {item.app}
                                </span>
                                <span className="cv-dash-mono text-[10px] text-[var(--dash-muted)]">
                                  {item.category}{item.http_status ? ` · ${item.http_status}` : ""}
                                </span>
                              </div>
                              <span className="text-[11px] text-[var(--dash-subtle)]">{formatTs(item.created_at)}</span>
                            </div>
                            <p className="text-xs line-clamp-2">{item.message}</p>
                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--dash-subtle)] cv-dash-mono">
                              <span className="truncate">{item.endpoint || "/"}</span>
                              {item.correlation_id && <span>{item.correlation_id}</span>}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="px-4 py-3 border-t border-[var(--dash-border)] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setErrorPage((p) => Math.max(1, p - 1))}
                      disabled={errorPage <= 1 || errorLoading}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[var(--dash-border-strong)] text-xs font-medium cursor-pointer disabled:opacity-40"
                    >
                      <LuChevronLeft className="w-3.5 h-3.5" /> Previous
                    </button>
                    <button
                      type="button"
                      onClick={() => setErrorPage((p) => Math.min(errorData?.total_pages ?? 1, p + 1))}
                      disabled={errorPage >= (errorData?.total_pages ?? 1) || errorLoading}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[var(--dash-border-strong)] text-xs font-medium cursor-pointer disabled:opacity-40"
                    >
                      Next <LuChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {selectedError && (
                  <div className="lg:col-span-5 cv-dash-card rounded-2xl p-5 space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="cv-dash-mono text-[10px] uppercase tracking-[0.08em] text-[var(--dash-muted)]">
                          Error Detail
                        </span>
                        <h3 className="text-sm font-semibold mt-0.5">{selectedError.category}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedError(null)}
                        aria-label="Close error detail"
                        className="w-8 h-8 rounded-full border border-[var(--dash-border)] flex items-center justify-center cursor-pointer"
                      >
                        <LuX className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed rounded-xl border border-[var(--dash-border)] bg-[var(--dash-surface-subtle)] p-3 break-words">
                      {selectedError.message}
                    </p>
                    <dl className="grid grid-cols-2 gap-3 text-xs">
                      {[
                        ["Severity", selectedError.severity],
                        ["Service", selectedError.app],
                        ["Status Code", selectedError.http_status ?? "—"],
                        ["Environment", selectedError.environment],
                        ["Feature", selectedError.feature || "—"],
                        ["Endpoint", selectedError.endpoint || "—"],
                        ["Correlation ID", selectedError.correlation_id || "—"],
                        ["Timestamp (UTC)", formatTs(selectedError.created_at)],
                        ["Fingerprint", selectedError.fingerprint],
                        ["Error ID", selectedError.id],
                      ].map(([label, val]) => (
                        <div key={label} className="space-y-0.5 min-w-0">
                          <dt className="cv-dash-mono text-[10px] uppercase text-[var(--dash-muted)]">{label}</dt>
                          <dd className="cv-dash-mono text-[11px] break-all">{String(val)}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
