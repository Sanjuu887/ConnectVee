import { useState } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";

// Landing page components
import Navbar from "./components/Navbar";
import Hero from "./components/Hero";
import DrawSection from "./components/DrawSection";
import AccessibilityButton from "./components/AccessibilityButton";
import VideoTransition from "./components/VideoTransition";
import Features from "./components/Features";
import Feedback from "./components/Feedback";
import Footer from "./components/Footer";

// Auth components
import SignInPage from "./components/auth/SignInPage";
import SignUpPage from "./components/auth/SignUpPage";
import EmailVerification from "./components/auth/EmailVerification";
import ForgotPassword from "./components/auth/ForgotPassword";
import Dashboard from "./components/auth/Dashboard";

// Protected Route Component
const ProtectedRoute = ({ children }) => {
  const { currentUser } = useAuth();
  return currentUser ? children : <Navigate to="/signin" />;
};

// Public Route Component (redirect if already logged in)
const PublicRoute = ({ children }) => {
  const { currentUser, userProfile } = useAuth();
  const location = useLocation();

  if (currentUser) {
    const searchParams = new URLSearchParams(location.search);
    const redirect = searchParams.get("redirect");

    if (redirect === "meeting") {
      const room = searchParams.get("room") || "";
      const name = searchParams.get("name") || "Participant";
      const meetingUrl = `http://${window.location.hostname}:5174/lobby/${room}?name=${encodeURIComponent(name)}`;
      window.location.href = meetingUrl;
      return null;
    }

    // User is already authenticated — redirect to dashboard
    return <Navigate to="/dashboard" />;
  }

  return children;
};

// Landing Page Component (keeps original layout exactly as-is)
function LandingPage() {
  const [signLanguageMode, setSignLanguageMode] = useState(false);
  const [drawCameraOn, setDrawCameraOn] = useState(false);

  const handleAccessibilityToggle = () => {
    const newMode = !signLanguageMode;
    setSignLanguageMode(newMode);
    setDrawCameraOn(newMode);
  };

  return (
    <div className="min-h-screen">
      <Navbar onToggleSignMode={handleAccessibilityToggle} />
      <Hero signLanguageMode={signLanguageMode} />
      <DrawSection
        cameraOn={drawCameraOn}
        onToggleCamera={() => setDrawCameraOn((prev) => !prev)}
      />
      <VideoTransition />
      <Features />
      <Feedback />
      <Footer />
    </div>
  );
}

function App() {
  return (
    <Router>
      <AuthProvider>
        <div className="App">
          <Routes>
            {/* Landing Page */}
            <Route path="/" element={<LandingPage />} />

            {/* Auth Routes */}
            <Route
              path="/signin"
              element={
                <PublicRoute>
                  <SignInPage />
                </PublicRoute>
              }
            />
            <Route
              path="/signup"
              element={
                <PublicRoute>
                  <SignUpPage />
                </PublicRoute>
              }
            />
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

            {/* Catch all - redirect to landing */}
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </div>
      </AuthProvider>
    </Router>
  );
}

export default App;
