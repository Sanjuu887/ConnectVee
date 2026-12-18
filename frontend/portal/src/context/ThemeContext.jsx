import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from "react";

const THEME_KEY = "connectvee_theme";
const ThemeContext = createContext({
  theme: "light",
  isDark: false,
  setTheme: () => {},
  toggleTheme: () => {},
});

export function getSavedTheme() {
  return readInitialTheme();
}

function readInitialTheme() {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("theme");
    if (fromUrl === "light" || fromUrl === "dark") {
      localStorage.setItem(THEME_KEY, fromUrl);
      return fromUrl;
    }
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Ignore storage errors
  }
  return "light";
}

function applyThemeToDom(theme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("light", theme === "light");
}

// Ensure Light Theme is applied before first paint when no saved preference exists
applyThemeToDom(readInitialTheme());

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readInitialTheme);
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
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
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
      setThemeState((prev) => (typeof next === "function" ? next(prev) : next));
    },
    [startThemeTransition],
  );

  const toggleTheme = useCallback(() => {
    startThemeTransition();
    setThemeState((prev) => (prev === "dark" ? "light" : "dark"));
  }, [startThemeTransition]);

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
