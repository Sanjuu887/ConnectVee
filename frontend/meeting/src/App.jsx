import { Component, lazy, Suspense, useEffect } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import ConnectVeeLoader from "./components/ConnectVeeLoader";
import {
  installMeetingErrorMonitoring,
  trackMeetingError,
  trackMeetingPageView,
} from "./utils/analytics";

const StartScreen = lazy(() => import("./pages/StartScreen"));
const MeetingUI = lazy(() => import("./components/MeetingUI"));
const MeetingLobby = lazy(() => import("./pages/MeetingLobby"));
const MeetingLockerPage = lazy(() => import("./pages/MeetingLockerPage"));
const MeetingDetailPage = lazy(() => import("./pages/MeetingDetailPage"));

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || "An unexpected error occurred while rendering this page.",
    };
  }

  componentDidCatch(error, info) {
    console.error("[ConnectVee ErrorBoundary]", error, info);
    trackMeetingError({
      category: "meeting_ui",
      message: error?.message || "Meeting UI crash",
      feature: "error_boundary",
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="min-h-screen w-full flex items-center justify-center p-6"
          style={{ background: "var(--cv-bg)", color: "var(--cv-text)" }}
        >
          <div
            className="max-w-md w-full rounded-2xl border p-6 text-center space-y-4"
            style={{ background: "var(--cv-surface)", borderColor: "var(--cv-border-strong)" }}
          >
            <h1 className="cv-display text-xl font-semibold">Something went wrong</h1>
            <p className="text-sm" style={{ color: "var(--cv-text-muted)" }}>
              {this.state.message}
            </p>
            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
                style={{ background: "var(--cv-accent)", color: "var(--cv-accent-contrast)" }}
              >
                Reload Page
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: "" })}
                className="px-4 py-2 rounded-xl text-sm font-medium border cursor-pointer"
                style={{ borderColor: "var(--cv-border-strong)", color: "var(--cv-text)" }}
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function MeetingAnalyticsTracker() {
  const location = useLocation();
  useEffect(() => {
    installMeetingErrorMonitoring();
  }, []);
  useEffect(() => {
    trackMeetingPageView(location.pathname);
  }, [location.pathname]);
  return null;
}

export default function App() {
  return (
    <AppErrorBoundary>
      <MeetingAnalyticsTracker />
      <Suspense
        fallback={
          <ConnectVeeLoader
            fullscreen
            size="lg"
            message="Preparing your ConnectVee workspace..."
          />
        }
      >
        <Routes>
          <Route path="/" element={<StartScreen />} />
          <Route path="/meeting" element={<MeetingUI />} />
          <Route path="/meeting/:id" element={<MeetingDetailPage />} />
          <Route path="/lobby/:roomId" element={<MeetingLobby />} />
          <Route path="/join/:roomId" element={<MeetingUI />} />
          <Route path="/locker" element={<MeetingLockerPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppErrorBoundary>
  );
}
