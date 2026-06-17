import { useState, useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Trash2,
  Calendar,
  FileText,
  LayoutGrid,
  Video,
  LogOut,
} from "lucide-react";
import { BACKEND_URL, LOGIN_APP_URL } from "../config/networkConfig";

export default function MeetingLockerPage() {
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const profileRef = useRef(null);

  // Read user info from URL params (cross-origin from auth app) then persist locally
  const user = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const uname = params.get("uname");
    const uemail = params.get("uemail");
    const uinitials = params.get("uinitials");

    if (uname || uemail || uinitials) {
      const userData = {
        displayName: uname || "",
        email: uemail || "",
        initials: uinitials || "",
      };
      // Persist so subsequent reads (TopBar, etc.) find it
      localStorage.setItem("connectvee_user", JSON.stringify(userData));
      return userData;
    }

    // Fallback: try localStorage (same origin)
    try {
      return JSON.parse(localStorage.getItem("connectvee_user") || "{}");
    } catch {
      return {};
    }
  }, []);

  const initials = useMemo(() => {
    if (user.initials) return user.initials;
    const name = user.displayName || "";
    const parts = name.trim().split(/\s+/);
    const f = parts[0]?.[0] || "";
    const l = parts.length > 1 ? parts[parts.length - 1][0] : "";
    return (f + l).toUpperCase() || "U";
  }, [user]);

  // Close profile dropdown on outside click
  useEffect(() => {
    const handler = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setShowProfileMenu(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleLogout = () => {
    localStorage.removeItem("connectvee_user");
    window.location.href = LOGIN_APP_URL; // landing page
  };

  useEffect(() => {
    fetchMeetings();
  }, []);

  const fetchMeetings = async () => {
    try {
      setLoading(true);
      const res = await fetch(`${BACKEND_URL}/meetings`);
      if (!res.ok) throw new Error("Failed to load meetings");
      const data = await res.json();
      const meetingsArray = data.meetings || data || [];
      const sorted = meetingsArray.sort(
        (a, b) => new Date(b.created_at) - new Date(a.created_at),
      );
      setMeetings(sorted);
    } catch (err) {
      console.error(err);
      setError("Failed to load meetings");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (e, id) => {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm("Delete this meeting permanently?")) return;
    try {
      const res = await fetch(`${BACKEND_URL}/delete-meeting/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setMeetings((prev) => prev.filter((m) => m.meeting_id !== id));
      }
    } catch (err) {
      alert("Failed to delete meeting");
    }
  };

  const filtered = meetings.filter((m) =>
    m.meeting_name?.toLowerCase().includes(search.toLowerCase()),
  );

  const formatDate = (dateStr) => {
    if (!dateStr) return "";
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="min-h-screen w-full bg-dark-900 font-[Inter] overflow-y-auto text-white p-8">
      <div className="max-w-4xl mx-auto">
        <header className="flex items-center justify-between mb-10">
          <div className="flex items-center gap-4">
            <a
              href={`${LOGIN_APP_URL}/dashboard`}
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/4 hover:bg-white/10 transition-all text-white/60 hover:text-white"
              title="Back to Dashboard"
            >
              <ArrowLeft size={20} />
            </a>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">
                Meeting Locker
              </h1>
              <p className="text-white/40 text-sm">
                Secure storage for your recorded sessions.
              </p>
            </div>
          </div>

          {/* Right side: Brand + Profile Avatar */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-white/4 border border-white/5 rounded-lg px-3 py-2">
              <LayoutGrid size={16} className="text-emerald-400" />
              <span className="text-sm font-semibold text-white/90">
                ConnectVee
              </span>
            </div>

            {/* Profile Avatar with dropdown */}
            <div ref={profileRef} className="relative">
              <button
                onClick={() => setShowProfileMenu(!showProfileMenu)}
                className="w-9 h-9 rounded-full bg-linear-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-[11px] font-bold tracking-wide text-white cursor-pointer hover:ring-2 hover:ring-white/15 transition-all shadow-lg shadow-purple-500/20"
              >
                {initials}
              </button>

              {showProfileMenu && (
                <div className="absolute right-0 top-full mt-2 w-60 bg-[#1a1a2e]/95 backdrop-blur-xl border border-white/10 rounded-xl shadow-2xl shadow-black/60 p-3 z-50">
                  {/* User info */}
                  <div className="flex items-center gap-3 px-2 py-2 mb-1">
                    <div className="w-9 h-9 rounded-full bg-linear-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-[11px] font-bold text-white shrink-0">
                      {initials}
                    </div>
                    <div className="overflow-hidden">
                      <div className="text-white text-sm font-semibold truncate">
                        {user.displayName || "User"}
                      </div>
                      <div className="text-white/40 text-xs truncate">
                        {user.email || ""}
                      </div>
                    </div>
                  </div>
                  <div className="h-px bg-white/8 my-1" />

                  {/* Back to Dashboard */}
                  <a
                    href={`${LOGIN_APP_URL}/dashboard`}
                    className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-white/60 hover:text-white hover:bg-white/6 transition-all text-sm"
                  >
                    <ArrowLeft size={15} />
                    Back to Home
                  </a>

                  {/* Logout */}
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-red-400/80 hover:text-red-400 hover:bg-red-500/10 transition-all text-sm cursor-pointer"
                  >
                    <LogOut size={15} />
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="mb-8">
          <input
            type="text"
            placeholder="Search saved meetings..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-white/3 border border-white/8 rounded-xl px-5 py-3 text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500/50 transition-all"
          />
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-4 rounded-xl mb-6 text-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="text-center py-20 text-white/40 text-sm">
            Loading meetings...
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20 bg-white/2 border border-white/5 rounded-2xl">
            <FileText size={48} className="mx-auto text-white/20 mb-4" />
            <p className="text-white/50">
              {search
                ? "No meetings found matching your search."
                : "Your locker is empty. Start a meeting to record one."}
            </p>
          </div>
        ) : (
          <div className="grid gap-4">
            {filtered.map((m) => (
              <Link
                key={m.meeting_id}
                to={`/meeting/${m.meeting_id}`}
                className="group flex items-center justify-between p-5 rounded-xl bg-white/3 border border-white/5 hover:bg-white/6 hover:border-white/10 transition-all cursor-pointer"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-lg bg-emerald-500/10 flex items-center justify-center border border-emerald-500/20 text-emerald-400">
                    <Video size={24} />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-white/90 mb-1">
                      {m.meeting_name}
                    </h3>
                    <div className="flex items-center gap-2 text-xs text-white/40">
                      <Calendar size={12} />
                      {formatDate(m.created_at)}
                    </div>
                  </div>
                </div>
                <button
                  onClick={(e) => handleDelete(e, m.meeting_id)}
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-red-400/50 hover:text-red-400 hover:bg-red-500/10 transition-all opacity-0 group-hover:opacity-100 cursor-pointer"
                >
                  <Trash2 size={18} />
                </button>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
