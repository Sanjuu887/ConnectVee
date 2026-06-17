import { useEffect } from "react";
import { LOGIN_APP_URL } from "../config/networkConfig";

/**
 * StartScreen redirects to the landing page of the login app.
 */
export default function StartScreen() {
  useEffect(() => {
    window.location.href = LOGIN_APP_URL;
  }, []);

  return (
    <div className="h-screen w-full flex items-center justify-center bg-dark-900">
      <div className="text-white/40 text-sm">
        Redirecting to landing page...
      </div>
    </div>
  );
}
