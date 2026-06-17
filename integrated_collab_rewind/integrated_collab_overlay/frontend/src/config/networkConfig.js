// networkConfig.js — Centralized network URL configuration for LAN deployment.
//
// HOW IT WORKS:
// On a LAN (e.g. 5 laptops on the same WiFi), one laptop runs the backends.
// Other laptops open the frontend using the host's IP (e.g. http://192.168.1.10:5174).
// This module auto-detects the host IP from `window.location.hostname` so every
// fetch / WebSocket call targets the correct machine — no hardcoded "localhost".
//
// OVERRIDE via Vite env vars (.env or .env.local):
//   VITE_BACKEND_HOST=192.168.1.42    ← force a specific backend host
//   VITE_BACKEND_PORT=8000
//   VITE_REWIND_PORT=9000
//   VITE_AI_BACKEND_PORT=3001
//   VITE_COLLAB_PORT=3000
//   VITE_LOGIN_APP_URL=http://192.168.1.42:5173

// ─── Host and protocol ──────────────────────────────────────────────────────
const CURRENT_HOST = window.location.hostname || "localhost";
const CURRENT_PORT = window.location.port || "5174";
const WS_PROTOCOL = window.location.protocol === "https:" ? "wss" : "ws";
const HTTP_PROTOCOL = window.location.protocol === "https:" ? "https" : "http";

// ─── Proxy-based service URLs ───────────────────────────────────────────────
// Always hit backend services through the current Vite dev server origin.
// This guarantees localhost and IP tabs talk to the SAME signaling/backend.
export const BACKEND_URL = "/api";
export const BACKEND_WS_URL = `${WS_PROTOCOL}://${CURRENT_HOST}:${CURRENT_PORT}/ws-backend`;
export const REWIND_SERVER_URL = `${WS_PROTOCOL}://${CURRENT_HOST}:${CURRENT_PORT}/rewind-ws`;
export const AI_BACKEND_URL = "/ai-api";

// Keep app-to-app links host-relative for LAN usage.
export const COLLAB_APP_URL = `${HTTP_PROTOCOL}://${CURRENT_HOST}:3000`;
export const LOGIN_APP_URL =
  import.meta.env.VITE_LOGIN_APP_URL ||
  `${HTTP_PROTOCOL}://${CURRENT_HOST}:5173`;

// ─── Debug logging ──────────────────────────────────────────────────────────
console.log("[NetworkConfig] Detected hostname:", window.location.hostname);
console.log("[NetworkConfig] BACKEND_URL:", BACKEND_URL);
console.log("[NetworkConfig] BACKEND_WS_URL:", BACKEND_WS_URL);
console.log("[NetworkConfig] REWIND_SERVER_URL:", REWIND_SERVER_URL);
console.log("[NetworkConfig] AI_BACKEND_URL:", AI_BACKEND_URL);
console.log("[NetworkConfig] COLLAB_APP_URL:", COLLAB_APP_URL);
console.log("[NetworkConfig] LOGIN_APP_URL:", LOGIN_APP_URL);
