/**
 * Numbers and dates outside the inbox, one way everywhere. Dates are in
 * Jakarta time (WIB, UTC+7), which the shop works on; the inbox uses the
 * reader's own (components/inbox/format.ts). How they are written is the
 * language's (i18n), but a clock is "21:27" in every one.
 */

import { datesIn, inWords, numbersIn, t } from "@/i18n";

const numbers = inWords(() => new Intl.NumberFormat(numbersIn()));

/** 1204 → "1,204", or "1.204" where they write it so. */
export const nf = { format: (n: number) => numbers().format(n) };

export function percent(part: number, whole: number) {
  return whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0;
}

const ZONE = { timeZone: "Asia/Jakarta" } as const;

function parse(iso: string | null | undefined) {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

const yearOf = (date: Date) =>
  date.toLocaleDateString("en-GB", { ...ZONE, year: "numeric" });

/** "24 Dec", and the year only when it is another one. */
export function formatDate(iso: string | null | undefined) {
  const date = parse(iso);
  if (!date) return "";
  return date.toLocaleDateString(datesIn(), {
    ...ZONE,
    day: "numeric",
    month: "short",
    ...(yearOf(date) === yearOf(new Date()) ? {} : { year: "numeric" }),
  });
}

/** "21:27" */
export function formatClock(iso: string | null | undefined) {
  return (
    parse(iso)?.toLocaleTimeString("en-GB", {
      ...ZONE,
      hour: "2-digit",
      minute: "2-digit",
    }) ?? ""
  );
}

/** "24 Dec, 21:27" */
export function formatDateTime(iso: string | null | undefined) {
  return parse(iso) ? `${formatDate(iso)}, ${formatClock(iso)}` : "";
}

/** The whole of it, for a tooltip: "Thu 24 Dec 2026, 21:27 WIB" */
export function formatExact(iso: string | null | undefined) {
  const date = parse(iso);
  if (!date) return "";
  const day = date.toLocaleDateString(datesIn(), {
    ...ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `${day}, ${formatClock(iso)} WIB`;
}

/** "now", "12m ago", "3h ago", "2d ago", then the date. */
export function formatAgo(iso: string | null | undefined, now = Date.now()) {
  const date = parse(iso);
  if (!date) return "";
  const minutes = Math.floor((now - date.getTime()) / 60_000);
  if (minutes < 1) return t("now");
  if (minutes < 60) return t("{n}m ago", { n: minutes });
  if (minutes < 24 * 60) return t("{n}h ago", { n: Math.floor(minutes / 60) });
  if (minutes < 7 * 24 * 60)
    return t("{n}d ago", { n: Math.floor(minutes / 1440) });
  return formatDate(iso);
}

/** "Rp 4,500,000", "$12.50": cents only where there are any. */
export const money = (amount: number, currency: string) =>
  new Intl.NumberFormat(numbersIn(), {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 0,
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);

/** What goes before an amount: "Rp", "$". */
export const symbolOf = (currency: string) =>
  new Intl.NumberFormat(numbersIn(), {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
  })
    .formatToParts(0)
    .find(({ type }) => type === "currency")?.value ?? currency;

/** Which day, over what happened on it: "Today", "Yesterday", "Thu 24 December". */
export function formatDayName(iso: string) {
  const date = parse(iso);
  if (!date) return "";
  const key = (day: Date) => day.toLocaleDateString("en-CA", ZONE);
  const now = Date.now();
  if (key(date) === key(new Date(now))) return t("Today");
  if (key(date) === key(new Date(now - 24 * 60 * 60_000)))
    return t("Yesterday");
  return date.toLocaleDateString(datesIn(), {
    ...ZONE,
    weekday: "short",
    day: "numeric",
    month: "long",
    ...(yearOf(date) === yearOf(new Date()) ? {} : { year: "numeric" }),
  });
}
