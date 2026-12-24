"use client";

import { useMemo } from "react";
import { useTheme } from "@/components/theme";

/**
 * The design tokens charts draw with, as real colours: ECharts cannot read CSS
 * variables. Who a colour stands for never changes between charts. The three
 * series colours pass the contrast and colour-blindness checks in both themes
 * (DESIGN.md, "Charts").
 */
export function useChart() {
  const { resolved } = useTheme();
  return useMemo(() => {
    const styles =
      typeof document === "undefined"
        ? null
        : getComputedStyle(document.documentElement);
    const token = (name: string) => styles?.getPropertyValue(name).trim() ?? "";
    return {
      // Read again when the theme changes: the same names give other colours.
      theme: resolved,
      text: token("--muted-foreground"),
      grid: token("--border"),
      customers: token("--chart-customers"),
      ai: token("--chart-ai"),
      team: token("--chart-team"),
      positive: token("--success"),
      neutral: token("--subtle-foreground"),
      negative: token("--destructive"),
      tooltip: {
        backgroundColor: token("--popover"),
        borderColor: token("--border"),
        borderWidth: 1,
        borderRadius: 8,
        padding: [8, 12],
        textStyle: { color: token("--popover-foreground"), fontSize: 12 },
        extraCssText: "box-shadow: var(--shadow-elevated);",
      },
    };
  }, [resolved]);
}
