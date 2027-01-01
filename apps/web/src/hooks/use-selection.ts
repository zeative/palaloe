import { useEffect, useRef, useState } from "react";

/**
 * Several rows of a list, chosen to do one thing with. `ids` are those on screen, in
 * their order: holding Shift takes everything between two of them. What goes off screen
 * stays chosen only where `keeps` says so, as on another page of the same list.
 */
export function useSelection(ids: string[], { keeps = false } = {}) {
  const [all, setAll] = useState<readonly string[]>([]);
  const [isAsked, setIsAsked] = useState(false);
  /** Also those on pages nobody opened. */
  const [isEveryone, setIsEveryone] = useState(false);
  const last = useRef<string | null>(null);
  const chosen = isEveryone
    ? ids
    : keeps
      ? all
      : all.filter((id) => ids.includes(id));
  const isOn = isAsked || chosen.length > 0;

  const clear = () => {
    setAll([]);
    setIsAsked(false);
    setIsEveryone(false);
    last.current = null;
  };
  const toggle = (id: string, isRange = false) => {
    const from = last.current === null ? -1 : ids.indexOf(last.current);
    const to = ids.indexOf(id);
    last.current = id;
    setIsEveryone(false);
    if (isRange && from >= 0 && to >= 0) {
      const between = ids.slice(Math.min(from, to), Math.max(from, to) + 1);
      return setAll([...new Set([...chosen, ...between])]);
    }
    const next = chosen.includes(id)
      ? chosen.filter((one) => one !== id)
      : [...chosen, id];
    setAll(next);
    // With the last one gone there is nothing left to do with them.
    if (next.length === 0) setIsAsked(false);
  };

  useEffect(() => {
    if (!isOn) return;
    const onKey = (event: KeyboardEvent) => {
      // Escape closes what is open over the list first.
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        document.querySelector("[role=dialog],[role=menu],[role=alertdialog]")
      )
        return;
      setAll([]);
      setIsAsked(false);
      setIsEveryone(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOn]);

  return {
    /** Rows are there to be chosen, rather than opened. */
    isOn,
    chosen,
    has: (id: string) => chosen.includes(id),
    hasAll: ids.length > 0 && ids.every((id) => chosen.includes(id)),
    /** With none chosen yet, where there is no pointer to hover with. */
    start: () => setIsAsked(true),
    toggle,
    takeAll: () => setAll([...new Set([...chosen, ...ids])]),
    isEveryone,
    takeEveryone: () => setIsEveryone(true),
    clear,
  };
}
export type TSelection = ReturnType<typeof useSelection>;

/** Whether a click on a row is to choose it: on its mark, or with a key held. */
export const isPicking = (event: React.MouseEvent | React.KeyboardEvent) =>
  event.metaKey ||
  event.ctrlKey ||
  event.shiftKey ||
  ("button" in event &&
    (event.target as HTMLElement).closest("[data-pick]") !== null &&
    window.matchMedia("(hover: hover)").matches);
