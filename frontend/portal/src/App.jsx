import { useCallback, useEffect, useState } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import ConnectVeeLoader from "./components/common/ConnectVeeLoader";
import { buildMeetingLobbyRedirectUrl } from "./utils/meetingRedirect";
import { getValidIdToken } from "./services/authService";
import { getSavedTheme } from "./context/ThemeContext";

// Landing page
import LandingPage from "./components/landing/LandingPage";
import SplashScreen from "./components/landing/SplashScreen";

// Auth components
import AuthFlipPage from "./components/auth/AuthFlipPage";
import EmailVerification from "./components/auth/EmailVerification";
import ForgotPassword from "./components/auth/ForgotPassword";
import Dashboard from "./components/auth/Dashboard";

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
      const base =
        import.meta.env.VITE_MEETING_APP_URL ||
        `${window.location.protocol}//${window.location.hostname}:5174`;
      const meetingDetailId = searchParams.get("meetingId");
      const targetPath =
        meetingDetailId && /^\d+$/.test(meetingDetailId)
          ? `/meeting/${encodeURIComponent(meetingDetailId)}`
          : "/locker";
      const displayName =
        userProfile
          ? `${userProfile.firstName || ""} ${userProfile.lastName || ""}`.trim()
          : currentUser?.displayName || "";
      const initials =
        userProfile?.initials ||
        (displayName ? displayName.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() : "U");
      getValidIdToken(currentUser, true)
        .then((token) => {
          if (!active) return;
          const url = new URL(targetPath, base);
          url.searchParams.set("theme", searchParams.get("theme") || getSavedTheme());
          if (displayName) url.searchParams.set("uname", displayName);
          if (currentUser?.email) url.searchParams.set("uemail", currentUser.email);
          if (initials) url.searchParams.set("uinitials", initials);
          if (token) url.hash = new URLSearchParams({ locker_token: token }).toString();
          window.location.assign(url.href);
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

const PORTAL_TITLES = {
  "/": "ConnectVee",
  "/signin": "ConnectVee · Sign In",
  "/signup": "ConnectVee · Sign Up",
  "/verify-email": "ConnectVee · Verify Email",
  "/forgot-password": "ConnectVee · Reset Password",
  "/dashboard": "ConnectVee · Dashboard",
};

function RouteTitleManager() {
  const location = useLocation();

  useEffect(() => {
    const title = PORTAL_TITLES[location.pathname];
    if (title) {
      document.title = title;
    }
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

            {/* Catch all - redirect to landing page */}
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </div>
      </AuthProvider>
    </Router>
  );
}

export default App;
