export const DEFAULT_DEV_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5174",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

export const ALLOWED_CORS_METHODS = [
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
];

export const ALLOWED_CORS_HEADERS = [
  "Authorization",
  "Content-Type",
  "Accept",
  "Origin",
  "X-Requested-With",
];

export function isProductionEnv(env = process.env) {
  return (
    Boolean(env.RENDER) ||
    String(env.NODE_ENV || "").trim().toLowerCase() === "production" ||
    String(env.ENVIRONMENT || "").trim().toLowerCase() === "production"
  );
}

export function normalizeOrigin(raw) {
  const cleaned = String(raw || "").trim().replace(/^["']|["']$/g, "").trim();
  if (!cleaned || cleaned === "*") return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolveCorsConfig({
  env = process.env,
  lanIp = "",
  logger = console,
} = {}) {
  const production = isProductionEnv(env);
  const raw = String(env.CORS_ORIGINS || "").trim().replace(/^["']|["']$/g, "");
  const entries = raw ? raw.split(",").map((entry) => entry.trim()).filter(Boolean) : [];
  const hasWildcard = entries.some((entry) => entry === "*");

  const explicitOrigins = [];
  const seen = new Set();
  for (const entry of entries) {
    if (entry === "*") continue;
    const normalized = normalizeOrigin(entry);
    if (!normalized) {
      logger.warn?.(`[ai-backend] Ignoring invalid CORS_ORIGINS entry: ${entry}`);
      continue;
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      explicitOrigins.push(normalized);
    }
  }

  if (explicitOrigins.length > 0) {
    if (hasWildcard) {
      logger.error?.(
        "[ai-backend] Wildcard '*' in CORS_ORIGINS is ignored when credentials are enabled.",
      );
    }
    return {
      allowedOrigins: explicitOrigins,
      credentials: true,
      isProduction: production,
    };
  }

  if (production) {
    logger.error?.(
      "[ai-backend] CORS_ORIGINS is missing or wildcard '*' in production. " +
        "Set explicit comma-separated origins (e.g. https://connectvee-portal.vercel.app,https://connectvee-meeting.vercel.app).",
    );
    return {
      allowedOrigins: [],
      credentials: false,
      isProduction: true,
    };
  }

  const devOrigins = [...DEFAULT_DEV_ORIGINS];
  const devSeen = new Set(devOrigins);
  if (lanIp && lanIp !== "localhost" && lanIp !== "127.0.0.1") {
    for (const candidate of [
      `http://${lanIp}:5173`,
      `http://${lanIp}:5174`,
      `https://${lanIp}:5173`,
      `https://${lanIp}:5174`,
    ]) {
      if (!devSeen.has(candidate)) {
        devSeen.add(candidate);
        devOrigins.push(candidate);
      }
    }
  }

  if (hasWildcard) {
    logger.warn?.(
      "[ai-backend] Ignoring wildcard '*' in CORS_ORIGINS; using explicit local dev origins with credentials.",
    );
  }

  return {
    allowedOrigins: devOrigins,
    credentials: true,
    isProduction: false,
  };
}

export function createCorsOptionsDelegate(config) {
  const allowedSet = new Set(config.allowedOrigins);
  return (req, callback) => {
    const requestOrigin = normalizeOrigin(req.headers?.origin);
    if (!requestOrigin || !allowedSet.has(requestOrigin)) {
      // Omit ACAO, ACAC, and preflight allow headers on disallowed or non-CORS requests.
      callback(null, { origin: false, optionsSuccessStatus: 204 });
      return;
    }
    callback(null, {
      origin: requestOrigin,
      credentials: config.credentials,
      methods: ALLOWED_CORS_METHODS,
      allowedHeaders: ALLOWED_CORS_HEADERS,
      optionsSuccessStatus: 204,
    });
  };
}
