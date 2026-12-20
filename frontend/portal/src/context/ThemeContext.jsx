import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from "react";
import {
  DEFAULT_THEME,
  GLOBAL_THEME_KEY,
  PAGE_THEMES_KEY,
  getPageKeyForPortalPath,
  normalizeTheme,
  readStoredPageThemes,
  resolveThemePreference,
} from "../utils/themePreferences";

const ThemeContext = createContext({
  theme: DEFAULT_THEME,
  globalTheme: DEFAULT_THEME,
  pageThemes: {},
  activePageKey: "landing",
  isDark: true,
  setTheme: () => {},
  toggleTheme: () => {},
  setPageTheme: () => {},
  resetPageThemes: () => {},
  syncRouteTheme: () => {},
  getThemeForPage: () => DEFAULT_THEME,
});

function readGlobalTheme() {
  try {
    const saved = normalizeTheme(localStorage.getItem(GLOBAL_THEME_KEY));
    if (saved) return saved;
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_THEME;
}

function readUrlTheme() {
  try {
    const params = new URLSearchParams(window.location.search);
    return normalizeTheme(params.get("theme"));
  } catch {
    return null;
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

export function getSavedTheme(pageKey = "") {
  const storage = typeof localStorage !== "undefined" ? localStorage : null;
  const key = pageKey || (typeof window !== "undefined" ? getPageKeyForPortalPath(window.location.pathname) : "landing");
  return resolveThemePreference({
    pageKey: key,
    urlTheme: typeof window !== "undefined" ? readUrlTheme() : null,
    pageThemes: readStoredPageThemes(storage),
    globalTheme: readGlobalTheme(),
    defaultTheme: DEFAULT_THEME,
  });
}

function applyThemeToDom(theme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("light", theme === "light");
}

// Apply resolved theme immediately before React mounts (Dark default for new users)
applyThemeToDom(getSavedTheme());

export function ThemeProvider({ children }) {
  const [globalTheme, setGlobalThemeState] = useState(readGlobalTheme);
  const [pageThemes, setPageThemesState] = useState(() =>
    typeof localStorage !== "undefined" ? readStoredPageThemes(localStorage) : {},
  );
  const [activePageKey, setActivePageKey] = useState(() =>
    typeof window !== "undefined" ? getPageKeyForPortalPath(window.location.pathname) : "landing",
  );
  const transitionTimerRef = useRef(0);

  const theme = resolveThemePreference({
    pageKey: activePageKey,
    urlTheme: readUrlTheme(),
    pageThemes,
    globalTheme,
    defaultTheme: DEFAULT_THEME,
  });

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

  const persistGlobalTheme = useCallback((nextTheme) => {
    try {
      localStorage.setItem(GLOBAL_THEME_KEY, nextTheme);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const persistPageThemes = useCallback((nextMap) => {
    try {
      localStorage.setItem(PAGE_THEMES_KEY, JSON.stringify(nextMap));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setTheme = useCallback(
    (next) => {
      startThemeTransition();
      clearUrlThemeParam();
      setGlobalThemeState((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        const normalized = normalizeTheme(resolved) || DEFAULT_THEME;
        persistGlobalTheme(normalized);
        return normalized;
      });
    },
    [startThemeTransition, persistGlobalTheme],
  );

  const toggleTheme = useCallback(() => {
    startThemeTransition();
    clearUrlThemeParam();
    const nextTheme = theme === "dark" ? "light" : "dark";
    if (pageThemes[activePageKey]) {
      setPageThemesState((prev) => {
        const updated = { ...prev, [activePageKey]: nextTheme };
        persistPageThemes(updated);
        return updated;
      });
    } else {
      setGlobalThemeState(nextTheme);
      persistGlobalTheme(nextTheme);
    }
  }, [startThemeTransition, theme, pageThemes, activePageKey, persistPageThemes, persistGlobalTheme]);

  const setPageTheme = useCallback(
    (pageKey, nextValue) => {
      startThemeTransition();
      clearUrlThemeParam();
      setPageThemesState((prev) => {
        const updated = { ...prev };
        const normalized = normalizeTheme(nextValue);
        if (normalized) {
          updated[pageKey] = normalized;
        } else {
          delete updated[pageKey];
        }
        persistPageThemes(updated);
        return updated;
      });
    },
    [startThemeTransition, persistPageThemes],
  );

  const resetPageThemes = useCallback(() => {
    startThemeTransition();
    clearUrlThemeParam();
    setPageThemesState({});
    persistPageThemes({});
  }, [startThemeTransition, persistPageThemes]);

  const syncRouteTheme = useCallback((pathname) => {
    const nextKey = getPageKeyForPortalPath(pathname);
    setActivePageKey((prev) => (prev === nextKey ? prev : nextKey));
  }, []);

  const getThemeForPage = useCallback(
    (pageKey) =>
      resolveThemePreference({
        pageKey,
        pageThemes,
        globalTheme,
        defaultTheme: DEFAULT_THEME,
      }),
    [pageThemes, globalTheme],
  );

  return (
    <ThemeContext.Provider
      value={{
        theme,
        globalTheme,
        pageThemes,
        activePageKey,
        isDark: theme === "dark",
        setTheme,
        toggleTheme,
        setPageTheme,
        resetPageThemes,
        syncRouteTheme,
        getThemeForPage,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
