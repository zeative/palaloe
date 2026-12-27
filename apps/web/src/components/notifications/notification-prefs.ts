"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * What this person wants to hear of, in this browser: each decides how loud their own
 * is, and the one at the counter is not the one at home.
 */

/** Something that happens, told in two ways that have nothing to do with each other. */
export type TTold = { banner: boolean; sound: boolean };
/** Whose chats: yours, those nobody has yet as well, or everyone's. */
export const WHOSE = ["mine", "open", "all"] as const;
export type TWhose = (typeof WHOSE)[number];

export type NotificationPrefs = {
  calls: TTold;
  /** The AI hands a chat over. */
  handovers: TTold;
  messages: TTold & { of: TWhose };
  /** One of yours is due. */
  tasks: TTold;
  /** Yours going out: only ever a sound. */
  own: { sound: boolean };
  /** 0 to 1. */
  volume: number;
};

const KEY = "palaloe.notifications";
const PREFS_CHANGED = "palaloe-notifications-change";
const PERMISSION_CHANGED = "palaloe-notification-permission-change";

const BOTH: TTold = { banner: true, sound: true };
export const DEFAULT_PREFS: NotificationPrefs = {
  calls: BOTH,
  handovers: BOTH,
  messages: { ...BOTH, of: "open" },
  tasks: BOTH,
  own: { sound: true },
  volume: 0.8,
};

/** One choice for all of it and one switch, as it was until 0.5. */
const KEY_BEFORE = "crm-notification-prefs";
export function fromBefore(raw: string): NotificationPrefs {
  const { chats, sounds = true } = JSON.parse(raw) as {
    chats?: "escalated" | "all" | "off";
    sounds?: boolean;
  };
  const told = (on: boolean): TTold => ({ banner: on, sound: on && sounds });
  return {
    ...DEFAULT_PREFS,
    calls: { banner: true, sound: sounds },
    handovers: told(chats !== "off"),
    messages: { ...told(chats === "all"), of: "all" },
    tasks: { banner: true, sound: sounds },
    own: { sound: sounds },
  };
}

/** What is stored, with what it has none of as it is to begin with. */
function complete(stored: Partial<NotificationPrefs>): NotificationPrefs {
  const messages = { ...DEFAULT_PREFS.messages, ...stored.messages };
  const { volume = DEFAULT_PREFS.volume } = stored;
  return {
    calls: { ...DEFAULT_PREFS.calls, ...stored.calls },
    handovers: { ...DEFAULT_PREFS.handovers, ...stored.handovers },
    messages: {
      ...messages,
      of: WHOSE.includes(messages.of) ? messages.of : "open",
    },
    tasks: { ...DEFAULT_PREFS.tasks, ...stored.tasks },
    own: { ...DEFAULT_PREFS.own, ...stored.own },
    volume: Math.min(1, Math.max(0, Number(volume) || 0)),
  };
}

let cachedRaw: string | null | undefined;
let cached: NotificationPrefs = DEFAULT_PREFS;

// Cached by the raw string, so useSyncExternalStore gets the same one back.
export function readNotificationPrefs(): NotificationPrefs {
  let raw: string | null = null;
  let before: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
    before = raw ? null : localStorage.getItem(KEY_BEFORE);
  } catch {}
  const now = raw ?? before;
  if (now === cachedRaw) return cached;
  cachedRaw = now;
  try {
    cached = raw
      ? complete(JSON.parse(raw) as Partial<NotificationPrefs>)
      : before
        ? fromBefore(before)
        : DEFAULT_PREFS;
  } catch {
    cached = DEFAULT_PREFS;
  }
  return cached;
}

function writeNotificationPrefs(next: NotificationPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  window.dispatchEvent(new Event(PREFS_CHANGED));
}

export function onPrefsChange(onChange: () => void) {
  window.addEventListener(PREFS_CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(PREFS_CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useNotificationPrefs() {
  const prefs = useSyncExternalStore(
    onPrefsChange,
    readNotificationPrefs,
    () => DEFAULT_PREFS,
  );
  const update = useCallback((patch: Partial<NotificationPrefs>) => {
    writeNotificationPrefs({ ...readNotificationPrefs(), ...patch });
  }, []);
  return [prefs, update] as const;
}

/** Nothing would be heard or seen. */
export const isSilent = ({
  calls,
  handovers,
  messages,
  tasks,
  volume,
}: NotificationPrefs) =>
  [calls, handovers, messages, tasks].every(
    ({ banner, sound }) => !banner && (!sound || volume === 0),
  );

export type PermissionState = NotificationPermission | "unsupported";

function readPermission(): PermissionState {
  return "Notification" in window ? Notification.permission : "unsupported";
}

function subscribePermission(onChange: () => void) {
  window.addEventListener(PERMISSION_CHANGED, onChange);
  window.addEventListener("focus", onChange);
  return () => {
    window.removeEventListener(PERMISSION_CHANGED, onChange);
    window.removeEventListener("focus", onChange);
  };
}

export function useNotificationPermission(): PermissionState {
  return useSyncExternalStore(
    subscribePermission,
    readPermission,
    () => "default",
  );
}

export async function requestNotificationPermission() {
  if (!("Notification" in window)) return;
  await Notification.requestPermission().catch(() => {});
  window.dispatchEvent(new Event(PERMISSION_CHANGED));
}
