"use client";

import type { TUser } from "@palaloe/contracts";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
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

const CHECK_EVERY_MS = 5 * 60_000;

/**
 * Notices a session that ended elsewhere while a tab sits open: signed out on
 * another device, password changed, removed from the team.
 */
function useSessionWatch() {
  useEffect(() => {
    let lastCheck = Date.now();
    const check = async () => {
      if (document.hidden || Date.now() - lastCheck < 30_000) return;
      lastCheck = Date.now();
      const response = await fetch("/api/session").catch(() => null);
      if (response?.status === 401) goToLogin();
    };
    const timer = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
}

export function AuthProvider({
  user: initial,
  children,
}: {
  user: TUser;
  children: React.ReactNode;
}) {
  const [user, setUser] = useState(initial);
  useSessionWatch();
  const auth = useMemo(() => ({ user, setUser }), [user]);
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}
