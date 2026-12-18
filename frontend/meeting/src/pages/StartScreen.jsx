import { useEffect } from "react";
import { LOGIN_APP_URL } from "../config/networkConfig";
import ConnectVeeLoader from "../components/ConnectVeeLoader";

/**
 * StartScreen redirects to the landing page of the login app.
 */
export default function StartScreen() {
  useEffect(() => {
    document.title = "ConnectVee";
    window.location.href = LOGIN_APP_URL;
  }, []);

  return (
    <ConnectVeeLoader
      fullscreen
      size="lg"
      message="Opening ConnectVee..."
    />
  );
}
