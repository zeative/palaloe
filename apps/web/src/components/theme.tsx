"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * Light, dark or the operating system's choice, kept in localStorage and
 * applied as the `dark` class on <html>. `ThemeScript` runs before the first
 * paint so a dark page never flashes white. Whoever has not chosen sees what
 * the owner did (Appearance), which the server puts on <html data-theme>.
 */
export type TThemePreference = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "palaloe.theme";
const SERVER_THEME: TThemePreference = "light";
const CHANGE_EVENT = "palaloe:theme";

const script = `(function(){try{var p=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})||document.documentElement.dataset.theme;var d=p==="dark"||(p==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})()`;

/** Put in <head>: sets the class before React hydrates. */
export function ThemeScript() {
  // A fixed string with no user input.
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

const isPreference = (value: unknown): value is TThemePreference =>
  value === "light" || value === "dark" || value === "system";

function ownersChoice(): TThemePreference {
  const { theme } = document.documentElement.dataset;
  return isPreference(theme) ? theme : SERVER_THEME;
}

function readPreference(): TThemePreference {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return isPreference(value) ? value : ownersChoice();
  } catch {
    return ownersChoice();
  }
}

function prefersDark() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function apply(preference: TThemePreference) {
  const dark =
    preference === "dark" || (preference === "system" && prefersDark());
  document.documentElement.classList.toggle("dark", dark);
}

function subscribe(onChange: () => void) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onSystem = () => {
    if (readPreference() === "system") apply("system");
    onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  media.addEventListener("change", onSystem);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
    media.removeEventListener("change", onSystem);
  };
}

/** The stored preference and the theme actually showing. */
export function useTheme() {
  const preference = useSyncExternalStore(
    subscribe,
    readPreference,
    () => SERVER_THEME,
  );
  const resolved = useSyncExternalStore(
    subscribe,
    () =>
      document.documentElement.classList.contains("dark") ? "dark" : "light",
    () => "light" as const,
  );

  // Another tab changed the preference: follow it. As it is stored, because
  // the first render still has the server's.
  useEffect(() => apply(readPreference()), [preference]);

  const setTheme = useCallback((next: TThemePreference) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Private mode: the choice lasts for this page only.
    }
    apply(next);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return { preference, resolved, setTheme };
}
