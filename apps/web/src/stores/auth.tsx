"use client";

import {
  type TFeature,
  type TLevel,
  type TResponse,
  type TUser,
  can,
} from "@palaloe/contracts";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { goToLogin } from "@/utils/api";

type TAuth = {
  user: TUser;
  /** After an edit to your own profile, so every screen shows the new name. */
  setUser: (user: TUser) => void;
};

const AuthContext = createContext<TAuth | null>(null);

/** The signed-in person. Only for screens behind a sign-in. */
export function useAuth(): TAuth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth needs AuthProvider above it");
  return auth;
}

/**
 * What this person's role lets them see and change. It decides what is drawn;
 * the API asks again on every request.
 */
export function useMay() {
  const { access } = useAuth().user;
  return useCallback(
    (feature: TFeature, level: TLevel = "view") => can(access, feature, level),
    [access],
  );
}

const CanEdit = createContext(true);
/** Whether what is on the page may be changed; around it, see app-shell. */
export const useCanEdit = () => useContext(CanEdit);
export const CanEditProvider = CanEdit.Provider;

const CHECK_EVERY_MS = 5 * 60_000;

/**
 * Notices what changed elsewhere while a tab sits open: signed out on another
 * device, removed from the team, or given another role.
 */
function useSessionWatch(onUser: (user: TUser) => void) {
  useEffect(() => {
    let lastCheck = Date.now();
    const check = async () => {
      if (document.hidden || Date.now() - lastCheck < 30_000) return;
      lastCheck = Date.now();
      const response = await fetch("/api/session").catch(() => null);
      if (response?.status === 401) goToLogin();
      if (!response?.ok) return;
      const body = (await response.json().catch(() => null)) as TResponse<{
        user: TUser;
      }> | null;
      if (body?.content) onUser(body.content.user);
    };
    const timer = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [onUser]);
}

export function AuthProvider({
  user: initial,
  children,
}: {
  user: TUser;
  children: React.ReactNode;
}) {
  const [user, setUser] = useState(initial);
  const onUser = useCallback(
    (next: TUser) =>
      setUser((now) =>
        JSON.stringify(now) === JSON.stringify(next) ? now : next,
      ),
    [],
  );
  useSessionWatch(onUser);
  const auth = useMemo(() => ({ user, setUser }), [user]);
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}
