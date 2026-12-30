"use client";

import { useMemo, useState } from "react";
import { inWords, t, tn } from "@/i18n";

const DAYS = inWords(() => [
  t("Mon"),
  t("Tue"),
  t("Wed"),
  t("Thu"),
  t("Fri"),
  t("Sat"),
  t("Sun"),
]);
const LABEL = 30;
const ROW = 19;
const WIDTH = 392;
const STEP = (WIDTH - LABEL) / 24;

const hourOf = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

/** When customers write: one dot for each hour of the week. */
export function BusyHours({ hours }: { hours: number[][] }) {
  const [on, setOn] = useState<{ day: number; hour: number } | null>(null);
  const { most, peak } = useMemo(() => {
    let most = 0;
    let peak = { day: 0, hour: 0 };
    hours.forEach((row, day) =>
      row.forEach((count, hour) => {
        if (count > most) {
          most = count;
          peak = { day, hour };
        }
      }),
    );
    return { most, peak };
  }, [hours]);
  const shown = on ?? peak;
  const count = hours[shown.day]?.[shown.hour] ?? 0;

  return (
    <section className="flex min-w-0 flex-col">
      <header className="flex h-8 items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{t("Busy hours")}</h2>
        {most > 0 ? (
          <span className="text-subtle-foreground text-xs tabular-nums">
            {DAYS()[shown.day]} {hourOf(shown.hour)},{" "}
            {tn(count, "{n} message", "{n} messages")}
          </span>
        ) : null}
      </header>
      <svg
        viewBox={`0 0 ${WIDTH} ${ROW * 7 + 18}`}
        className="mt-1.5 w-full max-w-[26rem]"
        role="img"
        aria-label={
          most > 0
            ? t("Customers write most on {day} around {hour}", {
                day: DAYS()[peak.day],
                hour: hourOf(peak.hour),
              })
            : t("No messages yet")
        }
        onPointerLeave={() => setOn(null)}
      >
        {DAYS().map((name, day) => (
          <g key={name}>
            <text
              x={0}
              y={day * ROW + 14}
              className="fill-subtle-foreground text-2xs"
            >
              {name}
            </text>
            {Array.from({ length: 24 }, (_, hour) => {
              const value = hours[day]?.[hour] ?? 0;
              // The area is the number, so twice as many looks twice as much.
              const share = most ? Math.sqrt(value / most) : 0;
              const picked = on?.day === day && on.hour === hour;
              const x = LABEL + hour * STEP;
              return (
                <g key={hour} onPointerEnter={() => setOn({ day, hour })}>
                  <rect
                    x={x}
                    y={day * ROW}
                    width={STEP}
                    height={ROW}
                    fill="transparent"
                  />
                  <circle
                    cx={x + STEP / 2}
                    cy={day * ROW + 10}
                    r={value ? 1.8 + share * 4.9 : 1.1}
                    className={
                      picked
                        ? "fill-brand"
                        : value
                          ? "fill-foreground"
                          : "fill-(--chart-customers)"
                    }
                    opacity={value && !picked ? 0.28 + share * 0.72 : 1}
                  />
                </g>
              );
            })}
          </g>
        ))}
        {[0, 6, 12, 18].map((hour) => (
          <text
            key={hour}
            x={LABEL + hour * STEP + 2}
            y={ROW * 7 + 14}
            className="fill-subtle-foreground text-2xs"
          >
            {String(hour).padStart(2, "0")}
          </text>
        ))}
      </svg>
    </section>
  );
}
