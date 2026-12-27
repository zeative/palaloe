import { useCallback, useEffect, useRef, useState } from "react";

/** Further from the end than this counts as reading back. */
const AWAY = 120;

/**
 * Keeps a chat on its newest message. New messages, images that finish loading
 * and a growing composer all change the height; the end stays in view through
 * each of them, until the reader scrolls up.
 */
export function useFollowEnd() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const lastTop = useRef(0);
  const [away, setAway] = useState(false);

  useEffect(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    const observer = new ResizeObserver(() => {
      if (following.current) scroller.scrollTop = scroller.scrollHeight;
    });
    observer.observe(scroller);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const isAway = el.scrollHeight - el.scrollTop - el.clientHeight > AWAY;
    // A picture that loads puts the end further away too, but nobody scrolled.
    const movedUp = el.scrollTop < lastTop.current;
    lastTop.current = el.scrollTop;
    if (isAway && !movedUp && following.current) return;
    following.current = !isAway;
    setAway(isAway);
  }, []);

  const jumpToEnd = useCallback(() => {
    following.current = true;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  return { scrollRef, contentRef, onScroll, away, jumpToEnd };
}
