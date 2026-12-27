"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "./icon";

const KEY = "palaloe.theme";
const CHANGED = "palaloe:theme";

/** Dark for whoever's system is, until they choose here. */
const script = `(function(){var p;try{p=localStorage.getItem("${KEY}")}catch(e){}var d=p?p==="dark":matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",d)})()`;

/** In the head: sets the class before anything is painted. */
export function ThemeScript() {
  // A fixed string with no user input.
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

export function ThemeToggle({ className }: { className?: string }) {
  const isDark = useSyncExternalStore(
    subscribe,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
  function toggle() {
    document.documentElement.classList.toggle("dark", !isDark);
    try {
      localStorage.setItem(KEY, isDark ? "light" : "dark");
    } catch {
      // Private mode: the choice lasts for this page only.
    }
    window.dispatchEvent(new Event(CHANGED));
  }
  const label = isDark ? "Switch to light" : "Switch to dark";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={className}
    >
      <Icon name={isDark ? "solar:sun-2-linear" : "solar:moon-linear"} />
    </button>
  );
}
