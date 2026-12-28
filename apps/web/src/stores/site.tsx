"use client";

import type { TAppearance } from "@palaloe/contracts";
import { createContext, useContext, useMemo, useState } from "react";
import { APP_NAME } from "@/constants/brand";
import { appearanceCss } from "@/utils/palette";

type TSite = {
  /** As saved. */
  appearance: TAppearance;
  /** As it shows now: what is being tried out, or else what is saved. */
  shown: TAppearance;
  name: string;
  stars: number | null;
  setAppearance: (next: TAppearance) => void;
  /** Dresses the whole app in it until it is saved or let go (null). */
  tryOut: (draft: TAppearance | null) => void;
};

const SiteContext = createContext<TSite | null>(null);

/** What this install is called and looks like, before and after signing in. */
export function useSite(): TSite {
  const site = useContext(SiteContext);
  if (!site) throw new Error("useSite needs SiteProvider above it");
  return site;
}

export function SiteProvider({
  appearance: initial,
  stars,
  children,
}: {
  appearance: TAppearance;
  stars: number | null;
  children: React.ReactNode;
}) {
  const [appearance, setAppearance] = useState(initial);
  const [draft, tryOut] = useState<TAppearance | null>(null);
  const shown = draft ?? appearance;
  const site = useMemo(
    () => ({
      appearance,
      shown,
      name: shown.name ?? APP_NAME,
      stars,
      setAppearance,
      tryOut,
    }),
    [appearance, shown, stars],
  );
  const { accent, tone, tint, corners } = shown;
  const css = useMemo(
    () => appearanceCss({ accent, tone, tint, corners }),
    [accent, tone, tint, corners],
  );
  return (
    <SiteContext.Provider value={site}>
      {/* Ahead of everything it colours. Hexes from palette.ts, nothing typed. */}
      {css ? <style dangerouslySetInnerHTML={{ __html: css }} /> : null}
      {children}
    </SiteContext.Provider>
  );
}
