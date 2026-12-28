import { useSyncExternalStore } from "react";

// Last good response per key in localStorage, shown instantly after a reload while the fresh one loads.
const PREFIX = "crm-cache:";

export function readCached<T>(
  key: string,
): { data: T; at: number } | undefined {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as { data: T; at: number }) : undefined;
  } catch {
    return undefined;
  }
}

export function writeCached<T>(key: string, data: T) {
  try {
    localStorage.setItem(
      PREFIX + key,
      JSON.stringify({ data, at: Date.now() }),
    );
  } catch {}
}

/** Whoever signs in here next is not shown the numbers of the one before. */
export function forgetCached() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  } catch {}
}

const noSubscription = () => () => {};

/** False during SSR and hydration, true afterwards — gate browser-only reads with it. */
export function useHydrated() {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}
