import { type TouchEvent, useRef } from "react";

/** How far it goes along, and how far is far enough. */
const REACH = 72;
const ENOUGH = 48;

/**
 * A swipe to the right with a finger, as on a message to answer it. The thing
 * itself goes along (it needs `touch-pan-y`), and springs back when let go.
 */
export function useSwipe<T extends HTMLElement>(onSwipe?: () => void) {
  const from = useRef<{ x: number; y: number } | null>(null);
  const by = useRef(0);
  if (!onSwipe) return {};

  const end = ({ currentTarget: { style }, type }: TouchEvent<T>) => {
    if (type === "touchend" && by.current >= ENOUGH) onSwipe();
    from.current = null;
    by.current = 0;
    style.transition = "translate 200ms cubic-bezier(0.16, 1, 0.3, 1)";
    style.translate = "";
  };
  return {
    onTouchStart: ({ touches }: TouchEvent<T>) => {
      from.current = { x: touches[0].clientX, y: touches[0].clientY };
    },
    onTouchMove: ({ touches, currentTarget: { style } }: TouchEvent<T>) => {
      if (!from.current) return;
      const x = touches[0].clientX - from.current.x;
      const y = Math.abs(touches[0].clientY - from.current.y);
      if (by.current === 0 && (x < 10 || y > x)) {
        // Up and down is the chat going by.
        if (y > 10) from.current = null;
        return;
      }
      by.current = Math.min(REACH, Math.max(0, x));
      style.transition = "none";
      style.translate = `${by.current}px 0`;
    },
    onTouchEnd: end,
    onTouchCancel: end,
  };
}
