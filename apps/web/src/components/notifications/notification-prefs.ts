"use client";

import { useCallback, useSyncExternalStore } from "react";

// Per-admin, per-browser preferences: each person decides how loud their own CRM is.
export type ChatAlerts = "escalated" | "all" | "off";
export type NotificationPrefs = { chats: ChatAlerts; sounds: boolean };

const KEY = "crm-notification-prefs";
const PREFS_CHANGED = "crm-notification-prefs-change";
const PERMISSION_CHANGED = "crm-notification-permission-change";

export const DEFAULT_PREFS: NotificationPrefs = {
  chats: "escalated",
  sounds: true,
};

let cachedRaw: string | null | undefined;
let cached: NotificationPrefs = DEFAULT_PREFS;

// Cached by the raw string so useSyncExternalStore gets a stable snapshot.
export function readNotificationPrefs(): NotificationPrefs {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try {
    const parsed = raw ? JSON.parse(raw) : {};
    cached = {
      chats: ["escalated", "all", "off"].includes(parsed.chats)
        ? parsed.chats
        : DEFAULT_PREFS.chats,
      sounds:
        typeof parsed.sounds === "boolean"
          ? parsed.sounds
          : DEFAULT_PREFS.sounds,
    };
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

function subscribePrefs(onChange: () => void) {
  window.addEventListener(PREFS_CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(PREFS_CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useNotificationPrefs() {
  const prefs = useSyncExternalStore(
    subscribePrefs,
    readNotificationPrefs,
    () => DEFAULT_PREFS,
  );
  const update = useCallback((patch: Partial<NotificationPrefs>) => {
    writeNotificationPrefs({ ...readNotificationPrefs(), ...patch });
  }, []);
  return [prefs, update] as const;
}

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
