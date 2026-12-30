"use client";

import type { TCrmOverview, TCrmVolumePoint } from "@palaloe/contracts";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { datesIn, inWords, t } from "@/i18n";
import { nf, formatClock } from "@/utils/format";

/** How it is drawn, in pixels. */
const HEIGHT = 312;
const FOOT = 24;
/** From the middle to the first bar on either side. */
const GAP = 3;
const LEAST_SLOT = 7;
const MOST_BAR = 14;

export const WHO = inWords(
  () =>
    [
      {
        key: "incoming",
        name: t("Customers"),
        color: "var(--chart-customers)",
      },
      { key: "ai", name: "AI", color: "var(--chart-ai)" },
      { key: "agent", name: t("Team"), color: "var(--chart-team)" },
    ] as const,
);

const TIME_ZONE = "Asia/Jakarta";
const say = (options: Intl.DateTimeFormatOptions) => {
  const format = inWords(
    () =>
      new Intl.DateTimeFormat(datesIn(), { timeZone: TIME_ZONE, ...options }),
  );
  return (at: string | number) => format().format(new Date(at));
};
const dayName = say({ weekday: "short", day: "numeric", month: "short" });
const dayMonth = say({ day: "numeric", month: "short" });
const weekday = say({ weekday: "short" });
const clock = (at: string | number) => formatClock(new Date(at).toISOString());

const STEP_HOURS = { hour: 1, quarter: 6, day: 24 } as const;

/** Points put together until each has room to be seen. */
function gather(points: TCrmVolumePoint[], by: number): TCrmVolumePoint[] {
  if (by <= 1) return points;
  const out: TCrmVolumePoint[] = [];
  for (let i = 0; i < points.length; i += by) {
    const part = points.slice(i, i + by);
    const sum = (key: "incoming" | "ai" | "agent") =>
      part.reduce((all, point) => all + point[key], 0);
    out.push({
      at: part[0]!.at,
      incoming: sum("incoming"),
      ai: sum("ai"),
      agent: sum("agent"),
    });
  }
  return out;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry?.contentRect.width ?? 0),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** The labels under it, as many as have room. */
function marks(points: TCrmVolumePoint[], hours: number, slot: number) {
  const perDay = Math.max(1, Math.round(24 / hours));
  const days = points.length / perDay;
  if (days <= 1)
    return points.flatMap((point, i) =>
      i % Math.max(1, Math.round(6 / hours)) === 0
        ? [{ i, text: clock(point.at) }]
        : [],
    );
  const room = days <= 7 ? 40 : 64;
  const every = Math.max(1, Math.ceil(room / (slot * perDay)));
  const out: { i: number; text: string }[] = [];
  // From today backwards, so today is always one of them.
  for (let day = Math.ceil(days) - 1; day >= 0; day -= every) {
    const i = day * perDay;
    const point = points[i];
    if (!point) continue;
    const isToday = day === Math.ceil(days) - 1;
    out.push({
      i,
      text: isToday
        ? t("Today")
        : days <= 7
          ? weekday(point.at)
          : dayMonth(point.at),
    });
  }
  return out;
}

/**
 * The conversation as a wave: what customers wrote stands above the line, what
 * was answered hangs below it, by the AI first and then by people. A quiet
 * hour is a dot, so an empty week still looks like a week.
 */
export function Wave({ data }: { data: Pick<TCrmOverview, "trend" | "step"> }) {
  const [box, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);

  const drawn = useMemo(() => {
    if (!width || data.trend.length === 0) return null;
    // Only by what divides a day, so a bar never holds parts of two.
    const perDay = 24 / STEP_HOURS[data.step];
    const wanted = Math.ceil((data.trend.length * LEAST_SLOT) / width);
    let by = Math.max(1, wanted);
    while (by < perDay && perDay % by !== 0) by++;
    const points = gather(data.trend, by);
    const hours = STEP_HOURS[data.step] * by;
    const slot = width / points.length;
    const bar = Math.min(MOST_BAR, Math.max(2, slot * 0.58));
    const up = Math.max(1, ...points.map((p) => p.incoming));
    const down = Math.max(1, ...points.map((p) => p.ai + p.agent));
    const unit = (HEIGHT - FOOT - 2 * GAP - 26) / (up + down);
    const middle = 18 + up * unit + GAP;
    return { points, hours, slot, bar, up, unit, middle };
  }, [data, width]);

  const point = at === null ? undefined : drawn?.points[at];
  const move = (event: React.PointerEvent) => {
    if (!drawn) return;
    const { left } = event.currentTarget.getBoundingClientRect();
    const i = Math.floor((event.clientX - left) / drawn.slot);
    setAt(Math.min(drawn.points.length - 1, Math.max(0, i)));
  };
  const onKey = (event: React.KeyboardEvent) => {
    if (!drawn) return;
    const last = drawn.points.length - 1;
    const to = {
      ArrowLeft: Math.max(0, (at ?? last + 1) - 1),
      ArrowRight: Math.min(last, (at ?? -1) + 1),
      Home: 0,
      End: last,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setAt(to);
  };
  const peak = drawn?.points.findIndex((p) => p.incoming === drawn.up) ?? -1;

  return (
    <div ref={box} className="relative" style={{ height: HEIGHT }}>
      {drawn ? (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={t(
            "Messages over time: customers above the line, replies below. Use the arrow keys to read it.",
          )}
          tabIndex={0}
          onPointerMove={move}
          onPointerLeave={() => setAt(null)}
          onKeyDown={onKey}
          onBlur={() => setAt(null)}
          className="focus-visible:ring-ring/30 block touch-pan-y rounded-lg focus-visible:ring-2 focus-visible:outline-none"
        >
          {drawn.points.map((p, i) => {
            const { slot, bar, unit, middle } = drawn;
            const x = i * slot + (slot - bar) / 2;
            const r = bar / 2;
            const tall = (count: number) => Math.max(bar, count * unit);
            const ai = p.ai > 0 ? tall(p.ai) : 0;
            const quiet = p.incoming + p.ai + p.agent === 0;
            return (
              <g
                key={p.at}
                className="transition-opacity duration-(--duration-fast)"
                opacity={at === null || at === i ? 1 : 0.32}
              >
                {quiet ? (
                  <circle
                    cx={x + r}
                    cy={middle}
                    r={Math.min(1.5, r)}
                    fill="var(--chart-customers)"
                  />
                ) : null}
                {p.incoming > 0 ? (
                  <rect
                    x={x}
                    y={middle - GAP - tall(p.incoming)}
                    width={bar}
                    height={tall(p.incoming)}
                    rx={r}
                    fill="var(--chart-customers)"
                  />
                ) : null}
                {p.ai > 0 ? (
                  <rect
                    x={x}
                    y={middle + GAP}
                    width={bar}
                    height={ai}
                    rx={r}
                    fill="var(--chart-ai)"
                  />
                ) : null}
                {p.agent > 0 ? (
                  <rect
                    x={x}
                    y={middle + GAP + (ai ? ai + 2 : 0)}
                    width={bar}
                    height={tall(p.agent)}
                    rx={r}
                    fill="var(--chart-team)"
                  />
                ) : null}
              </g>
            );
          })}
          {peak >= 0 && at === null && drawn.points[peak]!.incoming > 0 ? (
            <text
              x={Math.min(
                width - 8,
                Math.max(8, peak * drawn.slot + drawn.slot / 2),
              )}
              y={11}
              textAnchor="middle"
              className="fill-subtle-foreground text-2xs tabular-nums"
            >
              {nf.format(drawn.up)}
            </text>
          ) : null}
          {marks(drawn.points, drawn.hours, drawn.slot).map(({ i, text }) => {
            const x = i * drawn.slot + 1;
            const atEnd = x > width - 40;
            return (
              <text
                key={i}
                x={atEnd ? width : x}
                y={HEIGHT - 5}
                textAnchor={atEnd ? "end" : "start"}
                className="fill-subtle-foreground text-2xs"
              >
                {text}
              </text>
            );
          })}
        </svg>
      ) : null}
      {drawn && point && at !== null ? (
        <div
          role="status"
          className="bg-popover shadow-elevated pointer-events-none absolute top-0 z-10 w-40 rounded-lg px-3 py-2 text-xs"
          style={{
            left: Math.min(
              width - 160,
              Math.max(0, at * drawn.slot + drawn.slot / 2 - 80),
            ),
          }}
        >
          <p className="mb-1 font-semibold">
            {dayName(point.at)}
            {drawn.hours < 24 ? (
              <span className="text-subtle-foreground font-normal">
                {" "}
                {clock(point.at)}
              </span>
            ) : null}
          </p>
          {WHO().map(({ key, name, color }) => (
            <p key={key} className="flex h-5 items-center gap-2">
              <span
                aria-hidden
                className="size-2 rounded-[3px]"
                style={{ backgroundColor: color }}
              />
              <span className="text-muted-foreground flex-1">{name}</span>
              <span className="font-medium tabular-nums">
                {nf.format(point[key])}
              </span>
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
