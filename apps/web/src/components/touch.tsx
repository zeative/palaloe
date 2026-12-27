"use client";

import { useEffect } from "react";

/** How far down, or how fast, before letting go closes it. */
const FAR = 110;
const FAST = 0.55;
const PHONE = "(max-width: 767px)";

/** Whether something under the finger still has to scroll up first. */
function isScrolled(from: Element | null, sheet: Element) {
  for (let el = from; el; el = el.parentElement) {
    if (el.scrollTop > 0) return true;
    if (el === sheet) return false;
  }
  return false;
}

/** Closes what is on top, the way each of them already closes: with Escape. */
const closeTop = () =>
  document.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    }),
  );

/** What came up from the bottom (data-rises, globals.css) is pulled down again. */
function usePullToClose() {
  useEffect(() => {
    let sheet: HTMLElement | null = null;
    let from: Element | null = null;
    let isPulling = false;
    let startX = 0;
    let startY = 0;
    let startedAt = 0;
    let down = 0;

    const onStart = (event: TouchEvent) => {
      sheet = null;
      isPulling = false;
      down = 0;
      const target = event.target as Element;
      if (event.touches.length > 1 || !matchMedia(PHONE).matches) return;
      // These have a use for the same movement.
      if (target.closest("input, textarea, [role=slider], [data-reorder]"))
        return;
      sheet = target.closest<HTMLElement>("[data-rises][data-state=open]");
      from = target;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
      startedAt = event.timeStamp;
    };

    const onMove = (event: TouchEvent) => {
      if (!sheet) return;
      const x = event.touches[0].clientX - startX;
      const y = event.touches[0].clientY - startY;
      if (!isPulling) {
        if (Math.abs(x) < 6 && Math.abs(y) < 6) return;
        if (y <= 0 || Math.abs(x) > y || isScrolled(from, sheet)) {
          sheet = null;
          return;
        }
        isPulling = true;
        sheet.style.transition = "none";
      }
      event.preventDefault();
      down = Math.max(0, y);
      sheet.style.translate = `0 ${down}px`;
    };

    const onEnd = (event: TouchEvent) => {
      const pulled = sheet;
      sheet = null;
      if (!pulled || !isPulling) return;
      const speed = down / Math.max(1, event.timeStamp - startedAt);
      if (event.type === "touchend" && (down > FAR || speed > FAST)) closeTop();
      // It may stay, with something in it to lose: back up it goes then.
      setTimeout(() => {
        if (pulled.dataset.state !== "open") return;
        pulled.style.transition =
          "translate 220ms cubic-bezier(0.16, 1, 0.3, 1)";
        pulled.style.translate = "";
      }, 0);
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onEnd);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, []);
}

/** Android's back button closes what is open before it leaves the page. */
function useBackToClose() {
  useEffect(() => {
    const { CloseWatcher } = window as { CloseWatcher?: TCloseWatcher };
    if (!CloseWatcher || !matchMedia("(pointer: coarse)").matches) return;
    let watcher: InstanceType<TCloseWatcher> | null = null;
    const watch = () => {
      const isOpen = !!document.querySelector("[data-rises][data-state=open]");
      if (isOpen === !!watcher) return;
      watcher?.destroy();
      watcher = null;
      if (!isOpen) return;
      watcher = new CloseWatcher();
      watcher.onclose = () => {
        watcher = null;
        closeTop();
        // One under it, or this one still, wants the next press.
        setTimeout(watch, 0);
      };
    };
    // They all open into the body, and leave it when they are gone.
    const seen = new MutationObserver(watch);
    seen.observe(document.body, { childList: true });
    return () => {
      seen.disconnect();
      watcher?.destroy();
    };
  }, []);
}

/**
 * An iPhone lays its keyboard over the page. The chat fits into what is left
 * (--view-height), and what is at the bottom stands on it (--keyboard).
 * Android makes the window smaller by itself (interactiveWidget, layout.tsx).
 */
function useKeyboardRoom() {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const { style } = document.documentElement;
    const fit = () => {
      const under = window.innerHeight - view.height;
      if (under > 120 && view.scale === 1) {
        style.setProperty("--view-height", `${view.height}px`);
        style.setProperty("--view-top", `${view.offsetTop}px`);
        style.setProperty("--keyboard", `${under - view.offsetTop}px`);
      } else {
        for (const name of ["--view-height", "--view-top", "--keyboard"])
          style.removeProperty(name);
      }
    };
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
    };
  }, []);
}

/** iPhones zoom whatever the viewport says; this is what they do listen to. */
function useNoZoom() {
  useEffect(() => {
    const stop = (event: Event) => event.preventDefault();
    document.addEventListener("gesturestart", stop);
    return () => document.removeEventListener("gesturestart", stop);
  }, []);
}

/** What a phone expects of an app and a page does not do by itself. */
export function Touch() {
  usePullToClose();
  useBackToClose();
  useKeyboardRoom();
  useNoZoom();
  return null;
}

/** Not in TypeScript's own list yet. */
type TCloseWatcher = new () => {
  onclose: (() => void) | null;
  destroy: () => void;
};
