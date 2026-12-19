function normalizeUrl(raw) {
  return String(raw || "").trim().replace(/\/+$/, "");
}

function resolveServiceUrl(envName, rawValue, devPort) {
  const configured = normalizeUrl(rawValue);
  if (configured) return configured;

  if (import.meta.env.DEV) {
    const protocol =
      window.location.protocol === "https:" ? "https:" : "http:";
    const hostname = window.location.hostname || "localhost";
    return `${protocol}//${hostname}:${devPort}`;
  }

  console.error(
    `[NetworkConfig] Missing required environment variable: ${envName}`,
  );
  return "";
}

export const MEETING_APP_URL = resolveServiceUrl(
  "VITE_MEETING_APP_URL",
  import.meta.env.VITE_MEETING_APP_URL,
  5174,
);

export const BACKEND_URL = resolveServiceUrl(
  "VITE_BACKEND_URL",
  import.meta.env.VITE_BACKEND_URL,
  8000,
);

export const AI_BACKEND_URL = resolveServiceUrl(
  "VITE_AI_BACKEND_URL",
  import.meta.env.VITE_AI_BACKEND_URL,
  3001,
);

export function isSecureTokenTarget(url) {
  return (
    url.protocol === "https:" ||
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  );
}
