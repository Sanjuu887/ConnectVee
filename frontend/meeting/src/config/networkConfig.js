// Centralized service URLs for local dev (Vite proxy) and Vercel production (env vars).
function normalizeUrl(raw) {
  return String(raw || "").trim().replace(/\/+$/, "");
}

function deriveWsUrlFromHttp(httpUrl) {
  if (!httpUrl) return "";
  try {
    const parsed = new URL(httpUrl);
    if (parsed.protocol === "https:") parsed.protocol = "wss:";
    else if (parsed.protocol === "http:") parsed.protocol = "ws:";
    else return "";
    return parsed.href.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

function resolveHttpOrAppUrl(envName, rawValue, devFallback) {
  const configured = normalizeUrl(rawValue);
  if (configured) return configured;

  if (import.meta.env.DEV) {
    return devFallback;
  }

  console.error(
    `[NetworkConfig] Missing required environment variable: ${envName}`,
  );
  return "";
}

const CURRENT_HOST = window.location.hostname || "localhost";
const PORT_SUFFIX = window.location.port ? `:${window.location.port}` : "";
const WS_PROTOCOL = window.location.protocol === "https:" ? "wss" : "ws";
const HTTP_PROTOCOL = window.location.protocol === "https:" ? "https" : "http";

export const BACKEND_URL = resolveHttpOrAppUrl(
  "VITE_BACKEND_URL",
  import.meta.env.VITE_BACKEND_URL,
  import.meta.env.DEV ? "/api" : "",
);

const explicitWsUrl = normalizeUrl(import.meta.env.VITE_BACKEND_WS_URL);
export const BACKEND_WS_URL =
  explicitWsUrl ||
  (BACKEND_URL.startsWith("http://") || BACKEND_URL.startsWith("https://")
    ? deriveWsUrlFromHttp(BACKEND_URL)
    : import.meta.env.DEV
      ? `${WS_PROTOCOL}://${CURRENT_HOST}${PORT_SUFFIX}/ws-backend`
      : "");

if (!BACKEND_WS_URL && !import.meta.env.DEV) {
  console.error(
    "[NetworkConfig] Missing required environment variable: VITE_BACKEND_WS_URL",
  );
}

export const AI_BACKEND_URL = resolveHttpOrAppUrl(
  "VITE_AI_BACKEND_URL",
  import.meta.env.VITE_AI_BACKEND_URL,
  import.meta.env.DEV ? "/ai-api" : "",
);

export const COLLAB_APP_URL = resolveHttpOrAppUrl(
  "VITE_COLLAB_APP_URL",
  import.meta.env.VITE_COLLAB_APP_URL,
  import.meta.env.DEV ? `${HTTP_PROTOCOL}://${CURRENT_HOST}:3000` : "",
);

export const LOGIN_APP_URL = resolveHttpOrAppUrl(
  "VITE_LOGIN_APP_URL",
  import.meta.env.VITE_LOGIN_APP_URL,
  import.meta.env.DEV ? `${HTTP_PROTOCOL}://${CURRENT_HOST}:5173` : "",
);

if (import.meta.env.DEV) {
  console.log("[NetworkConfig] BACKEND_URL:", BACKEND_URL);
  console.log("[NetworkConfig] BACKEND_WS_URL:", BACKEND_WS_URL);
  console.log("[NetworkConfig] AI_BACKEND_URL:", AI_BACKEND_URL);
  console.log("[NetworkConfig] COLLAB_APP_URL:", COLLAB_APP_URL);
  console.log("[NetworkConfig] LOGIN_APP_URL:", LOGIN_APP_URL);
}
