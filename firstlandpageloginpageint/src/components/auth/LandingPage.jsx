import React from "react";
import { useNavigate } from "react-router-dom";
import Button from "../common/Button";

const LandingPage = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-black flex items-center justify-center px-4">
      <div className="text-center space-y-8 animate-fade-in">
        {/* Logo/Title */}
        <div className="space-y-4">
          <h1 className="text-6xl md:text-8xl font-bold text-white tracking-tight">
            Welcome
          </h1>
          <p className="text-xl md:text-2xl text-white/60">
            Your authentication journey starts here
          </p>
        </div>

        {/* Buttons */}
        <div className="space-y-4 max-w-sm mx-auto">
          <Button onClick={() => navigate("/signin")} variant="primary">
            Get Started
          </Button>

          <Button onClick={() => navigate("/signin")} variant="secondary">
            Sign In
          </Button>
        </div>

        {/* Decorative element */}
        <div className="absolute inset-0 -z-10 overflow-hidden pointer-events-none">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-white/5 rounded-full blur-3xl animate-pulse"></div>
          <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-white/3 rounded-full blur-3xl animate-pulse delay-1000"></div>
        </div>
      </div>
    </div>
  );
};

export default LandingPage;
