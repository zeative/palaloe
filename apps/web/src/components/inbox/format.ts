// Dates in the inbox, always in the agent's own time zone.

const clock = (d: Date) =>
  d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

function parse(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Whole days between the date and today: 0 today, 1 yesterday. */
function daysAgo(d: Date) {
  const midnight = (x: Date) =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  return Math.round((midnight(new Date()) - midnight(d)) / 86_400_000);
}

/** "10:43" */
export function formatTime(iso: string) {
  const d = parse(iso);
  return d ? clock(d) : "";
}

/** Which stretch of the list a chat is in: "Today", "Yesterday"… */
export function formatPeriod(iso: string) {
  const d = parse(iso);
  const days = d ? daysAgo(d) : Infinity;
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return days < 7 ? "This week" : "Earlier";
}

/** The time column of the list, under its stretch: "10:43", "Mon", "3 Nov". */
export function formatListTime(iso: string) {
  const d = parse(iso);
  if (!d) return "";
  const days = daysAgo(d);
  if (days <= 1) return clock(d);
  if (days < 7) return d.toLocaleDateString("en-GB", { weekday: "short" });
  const thisYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(thisYear ? {} : { year: "2-digit" }),
  });
}

/** How long a customer has been waiting: "now", "12m", "3h", "2d". */
export function formatWait(iso: string) {
  const d = parse(iso);
  if (!d) return "";
  const minutes = Math.floor((Date.now() - d.getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

/** The divider between days: "Today", "Yesterday", "Monday 3 November". */
export function formatDay(iso: string) {
  const d = parse(iso);
  if (!d) return "";
  const days = daysAgo(d);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  const thisYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(thisYear ? {} : { year: "numeric" }),
  });
}

export const compactCount = (n: number) =>
  n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n);
