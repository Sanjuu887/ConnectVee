import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_THEME,
  PAGE_THEME_ITEMS,
  PAGE_THEMES_KEY,
  formatMaskedUid,
  getPageKeyForPortalPath,
  readStoredPageThemes,
  resolveThemePreference,
} from "./themePreferences.js";

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test("default theme is dark for first-time users with no saved preferences", () => {
  assert.equal(DEFAULT_THEME, "dark");
  assert.equal(resolveThemePreference({ pageKey: "landing" }), "dark");
  assert.equal(resolveThemePreference({ pageKey: "dashboard" }), "dark");
  assert.equal(resolveThemePreference({ pageKey: "meeting" }), "dark");
});

test("preserves existing saved global theme and independent per-page overrides", () => {
  const pageThemes = { landing: "light", locker: "light", meeting: "dark" };
  // Landing override wins over global dark
  assert.equal(
    resolveThemePreference({ pageKey: "landing", pageThemes, globalTheme: "dark" }),
    "light",
  );
  // Meeting override stays dark even if global is light
  assert.equal(
    resolveThemePreference({ pageKey: "meeting", pageThemes, globalTheme: "light" }),
    "dark",
  );
  // Dashboard without override inherits saved global preference
  assert.equal(
    resolveThemePreference({ pageKey: "dashboard", pageThemes, globalTheme: "light" }),
    "light",
  );
  // Explicit URL query parameter takes precedence for cross-app handoff
  assert.equal(
    resolveThemePreference({ pageKey: "meeting", urlTheme: "light", pageThemes, globalTheme: "dark" }),
    "light",
  );
});

test("readStoredPageThemes validates keys and values cleanly", () => {
  const storage = memoryStorage({
    [PAGE_THEMES_KEY]: JSON.stringify({
      landing: "light",
      auth: "dark",
      unknown: "light",
      meeting: "purple",
    }),
  });
  assert.deepEqual(readStoredPageThemes(storage), { landing: "light", auth: "dark" });
  assert.deepEqual(readStoredPageThemes(memoryStorage({ [PAGE_THEMES_KEY]: "{bad-json" })), {});
  assert.equal(PAGE_THEME_ITEMS.length, 6);
});

test("getPageKeyForPortalPath maps all portal routes accurately", () => {
  assert.equal(getPageKeyForPortalPath("/"), "landing");
  assert.equal(getPageKeyForPortalPath("/signin"), "auth");
  assert.equal(getPageKeyForPortalPath("/signup"), "auth");
  assert.equal(getPageKeyForPortalPath("/verify-email"), "auth");
  assert.equal(getPageKeyForPortalPath("/forgot-password"), "auth");
  assert.equal(getPageKeyForPortalPath("/dashboard"), "dashboard");
});

test("formatMaskedUid keeps Firebase UID private by default", () => {
  assert.equal(formatMaskedUid(""), "");
  assert.equal(formatMaskedUid("short"), "••••••••");
  const masked = formatMaskedUid("abc1234567890xyz");
  assert.equal(masked, "abc1••••••••0xyz");
  assert(!masked.includes("56789"));
});
