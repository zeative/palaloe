"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import type { TListParams } from "@/utils/api";

const SEARCH_DELAY_MS = 300;

/** A filter map from the address bar; a hand-edited one that is not JSON is ignored. */
function readMap(value: string | null): Record<string, string> | undefined {
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : undefined;
  } catch {
    return undefined;
  }
}

const positive = (value: string | null, fallback: number) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
};

/**
 * A list's page, filters and search, kept in the address bar so a reload, a
 * shared link and the back button all show the same rows. Changing anything
 * but the page goes back to the first one.
 */
export function useListParams({
  rows: defaultRows,
  searchKeys,
}: {
  rows: number;
  /** The API searches one term across these fields. */
  searchKeys: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams();

  const params = useMemo<TListParams & { page: number; rows: number }>(
    () => ({
      page: positive(query.get("page"), 1),
      rows: positive(query.get("rows"), defaultRows),
      searchFilters: readMap(query.get("searchFilters")),
      filters: readMap(query.get("filters")),
      orderKey: query.get("orderKey") ?? undefined,
      orderRule: query.get("orderRule") === "asc" ? "asc" : undefined,
    }),
    [query, defaultRows],
  );

  const update = (changes: Partial<TListParams>) => {
    const next = new URLSearchParams(query.toString());
    if (!("page" in changes)) next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      const text =
        typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
      if (text && text !== "{}") next.set(key, text);
      else next.delete(key);
    }
    router.push(`${pathname}?${next}`, { scroll: false });
  };

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return {
    params,
    update,
    searchValue: params.searchFilters?.[searchKeys[0]] ?? "",
    setPage: (page: number) => update({ page }),
    setRows: (rows: number) => update({ rows }),
    /** Waits for a pause in the typing. */
    setSearch: (term: string) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(
        () =>
          update({
            searchFilters: term
              ? Object.fromEntries(searchKeys.map((key) => [key, term]))
              : undefined,
          }),
        SEARCH_DELAY_MS,
      );
    },
    setFilter: (key: string, value: string | undefined) => {
      const filters = { ...params.filters };
      if (value) filters[key] = value;
      else delete filters[key];
      update({ filters });
    },
  };
}
