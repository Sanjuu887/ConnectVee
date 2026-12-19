function normalizeUrl(raw) {
  return String(raw || "").trim().replace(/\/+$/, "");
}

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function resolveServiceUrl(envName, rawValue, devPort) {
  const configured = normalizeUrl(rawValue);
  if (configured) {
    if (!isValidHttpUrl(configured)) {
      console.error(
        `[NetworkConfig] Invalid ${envName} value (expected full http:// or https:// URL): ${configured}`,
      );
      return "";
    }
    return configured;
  }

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

export function buildServiceUrl(baseUrl, path, envName) {
  const normalizedBase = normalizeUrl(baseUrl);
  if (!normalizedBase || !isValidHttpUrl(normalizedBase)) {
    throw new Error(
      `${envName} is not configured. Set a full http(s) URL in your deployment environment and rebuild the Portal.`,
    );
  }
  const normalizedPath = String(path || "").startsWith("/")
    ? String(path || "")
    : `/${String(path || "")}`;
  return `${normalizedBase}${normalizedPath}`;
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

export function buildMeetingAppUrl(path = "") {
  return buildServiceUrl(MEETING_APP_URL, path, "VITE_MEETING_APP_URL");
}

export function buildBackendUrl(path = "") {
  return buildServiceUrl(BACKEND_URL, path, "VITE_BACKEND_URL");
}

export function buildAiBackendUrl(path = "") {
  return buildServiceUrl(AI_BACKEND_URL, path, "VITE_AI_BACKEND_URL");
}

export function isSecureTokenTarget(url) {
  return (
    url.protocol === "https:" ||
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  );
}
