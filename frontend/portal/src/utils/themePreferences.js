// Shared theme preference helpers for ConnectVee (pure, testable, no React).

export const DEFAULT_THEME = "dark";
export const GLOBAL_THEME_KEY = "connectvee_theme";
export const PAGE_THEMES_KEY = "connectvee_page_themes";

export const PAGE_THEME_ITEMS = [
  { key: "landing", label: "Landing Page", description: "Public overview and intro experience." },
  { key: "auth", label: "Sign In / Sign Up", description: "Authentication, verification, and reset pages." },
  { key: "dashboard", label: "Dashboard", description: "Workspace overview, schedule, and settings." },
  { key: "meeting", label: "Meeting Room", description: "Pre-join lobby and live WebRTC meeting stage." },
  { key: "locker", label: "Smart Meeting Locker", description: "Saved recordings, transcripts, and detail view." },
  { key: "collaboration", label: "Collaboration", description: "Shared documents, slides, and whiteboard workspace." },
];

const VALID_PAGE_KEYS = new Set(PAGE_THEME_ITEMS.map((item) => item.key));

export function normalizeTheme(value) {
  return value === "light" || value === "dark" ? value : null;
}

export function getPageKeyForPortalPath(pathname = "/") {
  const path = String(pathname || "/").toLowerCase();
  if (path === "/" || path === "") return "landing";
  if (
    path.startsWith("/signin") ||
    path.startsWith("/signup") ||
    path.startsWith("/verify-email") ||
    path.startsWith("/forgot-password")
  ) {
    return "auth";
  }
  if (path.startsWith("/dashboard") || path.startsWith("/admin")) return "dashboard";
  return "landing";
}

export function readStoredPageThemes(storage) {
  if (!storage) return {};
  try {
    const raw = storage.getItem(PAGE_THEMES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const cleaned = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (VALID_PAGE_KEYS.has(k) && normalizeTheme(v)) {
        cleaned[k] = v;
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

export function resolveThemePreference({
  pageKey = "",
  urlTheme = "",
  pageThemes = {},
  globalTheme = "",
  defaultTheme = DEFAULT_THEME,
} = {}) {
  const fromUrl = normalizeTheme(urlTheme);
  if (fromUrl) return fromUrl;

  if (pageKey && VALID_PAGE_KEYS.has(pageKey)) {
    const fromPage = normalizeTheme(pageThemes?.[pageKey]);
    if (fromPage) return fromPage;
  }

  const fromGlobal = normalizeTheme(globalTheme);
  if (fromGlobal) return fromGlobal;

  return normalizeTheme(defaultTheme) || DEFAULT_THEME;
}

export function formatMaskedUid(uid = "") {
  const raw = String(uid || "").trim();
  if (!raw) return "";
  if (raw.length <= 8) return "••••••••";
  return `${raw.slice(0, 4)}••••••••${raw.slice(-4)}`;
}
