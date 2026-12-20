import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from "react";

const THEME_KEY = "connectvee_theme";
const PAGE_THEMES_KEY = "connectvee_page_themes";
const DEFAULT_THEME = "dark";

const ThemeContext = createContext({
  theme: DEFAULT_THEME,
  isDark: true,
  setTheme: () => {},
  toggleTheme: () => {},
});

function getCurrentPageKey() {
  if (typeof window === "undefined") return "meeting";
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith("/locker") || path.startsWith("/meeting/")) return "locker";
  return "meeting";
}

export function getSavedTheme() {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("theme");
    if (fromUrl === "light" || fromUrl === "dark") {
      return fromUrl;
    }
    const pageKey = getCurrentPageKey();
    const pageThemes = JSON.parse(localStorage.getItem(PAGE_THEMES_KEY) || "{}");
    const pageTheme = pageThemes?.[pageKey];
    if (pageTheme === "light" || pageTheme === "dark") return pageTheme;

    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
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
  const [theme, setThemeState] = useState(getSavedTheme);
  const transitionTimerRef = useRef(0);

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
      setThemeState((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        const normalized = resolved === "light" ? "light" : "dark";
        try {
          const pageKey = getCurrentPageKey();
          const pageThemes = JSON.parse(localStorage.getItem(PAGE_THEMES_KEY) || "{}");
          localStorage.setItem(PAGE_THEMES_KEY, JSON.stringify({ ...pageThemes, [pageKey]: normalized }));
        } catch {
          // Ignore storage errors
        }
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
