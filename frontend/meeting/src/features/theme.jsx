import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

const THEME_KEY = "connectvee_theme";
const PAGE_THEMES_KEY = "connectvee_page_themes";
const DEFAULT_THEME = "dark";

const ThemeContext = createContext({
  theme: DEFAULT_THEME,
  isDark: true,
  setTheme: () => {},
  toggleTheme: () => {},
});

function normalizeTheme(value) {
  return value === "light" || value === "dark" ? value : null;
}

function getPageKeyForPath(pathname = "") {
  const path = String(pathname || "").toLowerCase();
  if (path.startsWith("/locker") || path.startsWith("/meeting/")) return "locker";
  return "meeting";
}

function getCurrentPageKey() {
  if (typeof window === "undefined") return "meeting";
  return getPageKeyForPath(window.location.pathname);
}

function readPageThemes() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PAGE_THEMES_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function persistPageTheme(pageKey, theme) {
  try {
    const current = readPageThemes();
    localStorage.setItem(PAGE_THEMES_KEY, JSON.stringify({ ...current, [pageKey]: theme }));
  } catch {
    // Ignore storage errors
  }
}

function clearUrlThemeParam() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("theme")) return;
    url.searchParams.delete("theme");
    const nextSearch = url.searchParams.toString();
    const nextUrl = url.pathname + (nextSearch ? `?${nextSearch}` : "") + url.hash;
    window.history.replaceState(window.history.state, "", nextUrl);
  } catch {
    // Ignore history errors
  }
}

export function getSavedTheme(pathnameOverride = null) {
  try {
    const search = typeof window !== "undefined" ? window.location.search : "";
    const params = new URLSearchParams(search);
    const fromUrl = normalizeTheme(params.get("theme"));
    const pageKey = pathnameOverride !== null ? getPageKeyForPath(pathnameOverride) : getCurrentPageKey();
    if (fromUrl) {
      persistPageTheme(pageKey, fromUrl);
      return fromUrl;
    }

    const pageThemes = readPageThemes();
    const pageTheme = normalizeTheme(pageThemes?.[pageKey]);
    if (pageTheme) return pageTheme;

    const saved = normalizeTheme(localStorage.getItem(THEME_KEY));
    if (saved) return saved;
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_THEME;
}

function applyThemeToDom(theme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("light", theme === "light");
}

applyThemeToDom(getSavedTheme());

export function ThemeProvider({ children }) {
  const location = useLocation();
  const [theme, setThemeState] = useState(() => getSavedTheme(location.pathname));
  const transitionTimerRef = useRef(0);
  const pageKeyRef = useRef(getPageKeyForPath(location.pathname));

  const startThemeTransition = useCallback(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;

    const root = document.documentElement;
    root.classList.add("cv-theme-transition");
    if (transitionTimerRef.current) {
      window.clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = window.setTimeout(() => {
      root.classList.remove("cv-theme-transition");
      transitionTimerRef.current = 0;
    }, 360);
  }, []);

  // Re-resolve independent page theme whenever route changes (e.g. /join -> /locker)
  useEffect(() => {
    const nextPageKey = getPageKeyForPath(location.pathname);
    pageKeyRef.current = nextPageKey;
    const params = new URLSearchParams(location.search);
    const fromUrl = normalizeTheme(params.get("theme"));
    if (fromUrl) {
      persistPageTheme(nextPageKey, fromUrl);
      setThemeState(fromUrl);
      return;
    }
    const pageThemes = readPageThemes();
    const pageTheme = normalizeTheme(pageThemes?.[nextPageKey]);
    const fallbackGlobal = (() => {
      try {
        return normalizeTheme(localStorage.getItem(THEME_KEY));
      } catch {
        return null;
      }
    })();
    const resolved = pageTheme || fallbackGlobal || DEFAULT_THEME;
    setThemeState((prev) => (prev === resolved ? prev : resolved));
  }, [location.pathname, location.search]);

  useLayoutEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  useLayoutEffect(() => {
    return () => {
      if (transitionTimerRef.current) {
        window.clearTimeout(transitionTimerRef.current);
      }
      document.documentElement.classList.remove("cv-theme-transition");
    };
  }, []);

  const setTheme = useCallback(
    (next) => {
      startThemeTransition();
      clearUrlThemeParam();
      setThemeState((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        const normalized = resolved === "light" ? "light" : "dark";
        persistPageTheme(pageKeyRef.current, normalized);
        return normalized;
      });
    },
    [startThemeTransition],
  );

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, [setTheme]);

  return (
    <ThemeContext.Provider
      value={{ theme, isDark: theme === "dark", setTheme, toggleTheme }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
