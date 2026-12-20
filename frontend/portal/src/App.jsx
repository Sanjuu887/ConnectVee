import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  Link,
  useLocation,
} from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { useTheme } from "./context/ThemeContext";
import ConnectVeeLoader from "./components/common/ConnectVeeLoader";
import { buildLockerRedirectUrl, buildMeetingLobbyRedirectUrl } from "./utils/meetingRedirect";

// Landing page
import LandingPage from "./components/landing/LandingPage";
import SplashScreen from "./components/landing/SplashScreen";

// Auth components
import AuthFlipPage from "./components/auth/AuthFlipPage";
import EmailVerification from "./components/auth/EmailVerification";
import ForgotPassword from "./components/auth/ForgotPassword";
import Dashboard from "./components/auth/Dashboard";
import AdminLoginPage from "./components/admin/AdminLoginPage";
import AdminDashboard from "./components/admin/AdminDashboard";
import { verifyAdminSession, hasStoredAdminSession } from "./utils/adminAuth";
import { installGlobalErrorMonitoring, trackPageView } from "./utils/analytics";

// Protected Route Component — requires both authenticated and email-verified session
const ProtectedRoute = ({ children }) => {
  const { currentUser, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <ConnectVeeLoader
        fullscreen
        size="lg"
        message="Verifying session..."
        submessage="Confirming your ConnectVee authentication state"
      />
    );
  }
  if (!currentUser) {
    return <Navigate to={`/signin${location.search || ""}`} replace />;
  }
  if (!currentUser.emailVerified) {
    return (
      <Navigate
        to={`/verify-email${location.search || ""}`}
        replace
        state={{ email: currentUser.email, autoSent: false }}
      />
    );
  }
  return children;
};

// Public Route Component (redirect only when user is authenticated AND email-verified)
const PublicRoute = ({ children }) => {
  const { currentUser, userProfile, loading } = useAuth();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const redirect = searchParams.get("redirect");
  const isVerified = Boolean(currentUser?.emailVerified);
  const isMeetingRedirect = Boolean(isVerified && redirect === "meeting" && searchParams.get("room"));
  const isLockerRedirect = Boolean(isVerified && redirect === "locker");
  const [redirectError, setRedirectError] = useState("");

  useEffect(() => {
    if (!isMeetingRedirect && !isLockerRedirect) return;
    let active = true;
    if (isMeetingRedirect) {
      buildMeetingLobbyRedirectUrl(new URLSearchParams(location.search), currentUser, userProfile)
        .then((url) => {
          if (!active || !url) return;
          window.location.assign(url);
        })
        .catch(() => {
          if (active) setRedirectError("Could not authorize your meeting redirect. Please try again.");
        });
    } else if (isLockerRedirect) {
      buildLockerRedirectUrl(new URLSearchParams(location.search), currentUser, userProfile)
        .then((url) => {
          if (!active) return;
          if (!url) {
            setRedirectError("Meeting app URL is not configured.");
            return;
          }
          window.location.assign(url);
        })
        .catch(() => {
          if (active) setRedirectError("Could not authorize your Smart Locker session. Please sign in again.");
        });
    }
    return () => { active = false; };
  }, [isMeetingRedirect, isLockerRedirect, location.search, currentUser, userProfile]);

  if (loading) {
    return (
      <ConnectVeeLoader
        fullscreen
        size="lg"
        message="Checking authentication..."
        submessage="Preparing ConnectVee"
      />
    );
  }

  if (isVerified) {
    if (isMeetingRedirect || isLockerRedirect) {
      if (redirectError) {
        return (
          <div className="min-h-screen flex items-center justify-center p-6 text-center text-sm text-red-500">
            {redirectError}
          </div>
        );
      }
      return (
        <ConnectVeeLoader
          fullscreen
          size="lg"
          message={isMeetingRedirect ? "Preparing Pre-Join Lobby..." : "Opening Smart Meeting Locker..."}
          submessage="Verifying your identity and destination"
        />
      );
    }

    // Verified authenticated user — redirect to dashboard
    return <Navigate to="/dashboard" replace />;
  }

  return children;
};

let shouldShowInitialSplash =
  typeof window !== "undefined" && window.location.pathname === "/";

// Landing Page
function LandingRoute() {
  const [introStage, setIntroStage] = useState(() =>
    shouldShowInitialSplash ? "holding" : "done",
  );

  const handleSplashExitStart = useCallback(() => {
    setIntroStage("exiting");
  }, []);

  const handleSplashComplete = useCallback(() => {
    shouldShowInitialSplash = false;
    setIntroStage("done");
  }, []);

  return (
    <>
      <LandingPage introStage={introStage} />
      {introStage !== "done" && (
        <SplashScreen
          onStartExit={handleSplashExitStart}
          onComplete={handleSplashComplete}
        />
      )}
    </>
  );
}

const AdminRoute = () => {
  const [status, setStatus] = useState(() =>
    hasStoredAdminSession() ? "checking" : "unauth",
  );
  const [admin, setAdmin] = useState(null);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!hasStoredAdminSession()) {
      setStatus("unauth");
      setAdmin(null);
      return;
    }
    let active = true;
    setStatus("checking");
    setError("");
    verifyAdminSession()
      .then((verified) => {
        if (!active) return;
        if (verified) {
          setAdmin(verified);
          setStatus("ok");
        } else {
          setAdmin(null);
          setStatus("unauth");
        }
      })
      .catch(() => {
        if (!active) return;
        setError("Could not reach the backend to verify your admin session. Please retry.");
        setStatus("error");
      });
    return () => {
      active = false;
    };
  }, [retryCount]);

  if (status === "checking") {
    return (
      <ConnectVeeLoader
        fullscreen
        size="lg"
        message="Verifying admin session..."
        submessage="Confirming administrator credentials with the server"
      />
    );
  }
  if (status === "error") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center gap-4 bg-[var(--cv-bg)] text-[var(--cv-text)]">
        <p className="text-sm text-rose-400 max-w-md">{error}</p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setRetryCount((c) => c + 1)}
            className="px-4 py-2 rounded-full bg-sky-500 text-slate-950 text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
          <Link
            to="/admin/login"
            replace
            className="px-4 py-2 rounded-full border border-white/20 text-xs font-medium no-underline"
          >
            Go to Admin Sign In
          </Link>
        </div>
      </div>
    );
  }
  if (status !== "ok" || !admin) {
    return <Navigate to="/admin/login" replace />;
  }
  return <AdminDashboard admin={admin} />;
};

const PORTAL_TITLES = {
  "/": "ConnectVee",
  "/signin": "ConnectVee · Sign In",
  "/signup": "ConnectVee · Sign Up",
  "/verify-email": "ConnectVee · Verify Email",
  "/forgot-password": "ConnectVee · Reset Password",
  "/dashboard": "ConnectVee · Dashboard",
  "/admin/login": "ConnectVee · Admin Sign In",
  "/admin": "ConnectVee · Admin Dashboard",
};

function RouteTitleManager() {
  const location = useLocation();
  const { syncRouteTheme } = useTheme();

  useLayoutEffect(() => {
    syncRouteTheme(location.pathname);
  }, [location.pathname, syncRouteTheme]);

  useEffect(() => {
    installGlobalErrorMonitoring("portal");
  }, []);

  useEffect(() => {
    const title = PORTAL_TITLES[location.pathname];
    if (title) {
      document.title = title;
    }
    trackPageView(location.pathname, "portal");
  }, [location.pathname]);

  return null;
}

function App() {
  return (
    <Router>
      <RouteTitleManager />
      <AuthProvider>
        <div className="App">
          <Routes>
            {/* Landing Page */}
            <Route path="/" element={<LandingRoute />} />

            {/* Auth Routes (shared AuthShell + 3D card flip between Sign In and Sign Up) */}
            <Route
              element={
                <PublicRoute>
                  <AuthFlipPage />
                </PublicRoute>
              }
            >
              <Route path="/signin" element={null} />
              <Route path="/signup" element={null} />
            </Route>
            <Route path="/verify-email" element={<EmailVerification />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />

            {/* Protected Routes */}
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            />

            {/* Admin Console Routes (separate server-verified admin session) */}
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/admin" element={<AdminRoute />} />

            {/* Catch all - redirect to landing page */}
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </div>
      </AuthProvider>
    </Router>
  );
}

export default App;
