"use client";

import {
  APPEARANCE_TONES,
  DEFAULT_ACCENT,
  type TAppearance,
  type TAppearanceTone,
} from "@palaloe/contracts";
import { useState } from "react";
import { cn } from "@/utils/classname";
import { toneSwatch } from "@/utils/palette";

/** Chosen to sit well beside ink and every mood; any other can be typed. */
const ACCENTS = [
  { value: DEFAULT_ACCENT, name: "Saffron" },
  { value: "#ff7a45", name: "Tangerine" },
  { value: "#ef5a6f", name: "Watermelon" },
  { value: "#e667b1", name: "Orchid" },
  { value: "#8b6cf6", name: "Violet" },
  { value: "#4c7df0", name: "Cornflower" },
  { value: "#1ba7b8", name: "Lagoon" },
  { value: "#2ea86a", name: "Fern" },
  { value: "#1a1a19", name: "Ink" },
] as const;

const TONE_NAME: Record<TAppearanceTone, string> = {
  paper: "Paper",
  plain: "Plain",
  sand: "Sand",
  sage: "Sage",
  mist: "Mist",
  lilac: "Lilac",
  rose: "Rose",
};
const PICK =
  "focus-visible:ring-ring/50 rounded-full transition-[box-shadow,scale] duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none";
const ringed = (on: boolean) =>
  on
    ? "shadow-[0_0_0_2px_var(--background),0_0_0_3.5px_var(--foreground)]"
    : "hover:scale-105";

export function Accent({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [typed, setTyped] = useState(value);
  const [last, setLast] = useState(value);
  if (value !== last) {
    setLast(value);
    setTyped(value);
  }
  const isOwn = !ACCENTS.some((accent) => accent.value === value);
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <div
        role="radiogroup"
        aria-label="Accent"
        className="flex gap-2.5 max-md:grid max-md:w-full max-md:grid-cols-9 max-md:gap-2"
      >
        {ACCENTS.map((accent) => (
          <button
            key={accent.value}
            type="button"
            role="radio"
            aria-checked={value === accent.value}
            aria-label={accent.name}
            title={accent.name}
            onClick={() => onChange(accent.value)}
            className={cn(
              PICK,
              "relative size-7 after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_rgb(128_128_128/30%)] max-md:aspect-square max-md:size-auto",
              ringed(value === accent.value),
            )}
            style={{ backgroundColor: accent.value }}
          />
        ))}
      </div>
      <label
        className={cn(
          "border-input has-focus-visible:ring-ring/15 touch:h-11 touch:pl-2 relative flex h-8 items-center gap-2 rounded-full border pr-1 pl-1 has-focus-visible:ring-3",
          isOwn && "border-foreground",
        )}
      >
        <span
          className="relative size-5.5 shrink-0 overflow-hidden rounded-full"
          style={{
            background: isOwn
              ? value
              : "conic-gradient(from 90deg,#ef5a6f,#f5be2e,#2ea86a,#4c7df0,#8b6cf6,#ef5a6f)",
          }}
        >
          <input
            type="color"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            aria-label="Another colour"
            className="absolute -inset-2 size-12 cursor-pointer opacity-0"
          />
        </span>
        <input
          value={typed}
          onChange={(event) => {
            const next = event.target.value.trim().toLowerCase();
            setTyped(next);
            const hex = next.startsWith("#") ? next : `#${next}`;
            if (/^#[0-9a-f]{6}$/.test(hex)) onChange(hex);
          }}
          onBlur={() => setTyped(value)}
          spellCheck={false}
          aria-label="Accent as a hex code"
          className="touch:w-22 w-17 bg-transparent text-xs tabular-nums outline-none"
        />
      </label>
    </div>
  );
}

const RAINBOW =
  "conic-gradient(from 90deg,#ef5a6f,#f5be2e,#2ea86a,#4c7df0,#8b6cf6,#ef5a6f)";

/** The app in small: the ground, and the sheet on it. */
function MoodPicture({
  look,
  on,
  children,
}: {
  look: Pick<TAppearance, "tone" | "tint"> | null;
  on: boolean;
  children?: React.ReactNode;
}) {
  const swatch = look && toneSwatch(look);
  return (
    <span
      aria-hidden
      className={cn(
        "relative flex h-13 w-full gap-1 rounded-lg p-1 pl-1.5 transition-shadow",
        on
          ? "shadow-[0_0_0_2px_var(--background),0_0_0_3.5px_var(--foreground)]"
          : "shadow-[inset_0_0_0_1px_rgb(0_0_0/7%)]",
      )}
      style={{ background: swatch?.ground ?? RAINBOW }}
    >
      <span className="flex flex-col gap-1 pt-1">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-1.5 rounded-full"
            style={{
              backgroundColor: swatch?.line ?? "rgb(255 255 255 / 70%)",
            }}
          />
        ))}
      </span>
      <span className="flex-1 rounded-[5px] bg-white shadow-[0_0_0_0.5px_rgb(0_0_0/8%)]" />
      {children}
    </span>
  );
}

const MOOD =
  "flex flex-col items-center gap-2 rounded-lg text-xs focus-visible:outline-none focus-visible:ring-2 has-focus-visible:ring-2 focus-visible:ring-ring/50 has-focus-visible:ring-ring/50";

export function Mood({
  look,
  onChange,
}: {
  look: Pick<TAppearance, "tone" | "tint">;
  onChange: (mood: Pick<TAppearance, "tone" | "tint">) => void;
}) {
  const { tone: chosen, tint } = look;
  return (
    <div
      role="radiogroup"
      aria-label="Mood"
      className="grid grid-cols-4 gap-x-3 gap-y-4 sm:grid-cols-8"
    >
      {APPEARANCE_TONES.map((tone) => {
        const on = !tint && chosen === tone;
        return (
          <button
            key={tone}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange({ tone, tint: null })}
            className={MOOD}
          >
            <MoodPicture look={{ tone, tint: null }} on={on} />
            <span className={on ? "font-medium" : "text-muted-foreground"}>
              {TONE_NAME[tone]}
            </span>
          </button>
        );
      })}
      <label className={cn(MOOD, "cursor-pointer")}>
        <MoodPicture look={tint ? look : null} on={!!tint}>
          <input
            type="color"
            value={tint ?? toneSwatch(look).ground}
            onChange={(event) =>
              onChange({ tone: chosen, tint: event.target.value })
            }
            aria-label="A mood from a colour of your own"
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </MoodPicture>
        <span className={tint ? "font-medium" : "text-muted-foreground"}>
          Own
        </span>
      </label>
    </div>
  );
}
