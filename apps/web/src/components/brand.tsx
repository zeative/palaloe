import { APP_NAME } from "@/constants/brand";
import { cn } from "@/utils/classname";

// The Palaloe brand, drawn inline so it takes the colour of the text around it
// and never waits on a request. The same drawings are in public/brand/*.svg;
// DESIGN.md ("Logo") says which file to use where.

/**
 * The mark: a lowercase "p" whose bowl is a speech bubble and whose stem is
 * the bubble's tail. Drawn on a 32-unit grid.
 */
export const MARK_PATH =
  "M17.5 2.5a11 11 0 1 1 0 22H13v4.6a1 1 0 0 1-1.6.8L6.5 26V13.5a11 11 0 0 1 11-11Z M17.5 8.5a5 5 0 1 0 0 10a5 5 0 1 0 0-10Z";
const MARK_VIEWBOX = "1.5 0.25 32 32";

// "palaloe" set in Figtree ExtraBold, tracked -3.5%, outlined so the logo
// never depends on the font loading. Baseline at y = 0, 100-unit type.
const WORD_PATH =
  "M21.2 20L5.6 20L5.6-50L20.3-50L20.9-43.6Q25.8-51.2 35.4-51.2Q45.9-51.2 51.95-44.2Q58-37.2 58-25Q58-12.8 51.95-5.8Q45.9 1.2 35.4 1.2Q26.1 1.2 21.2-6L21.2 20ZM31.4-13.2Q35.9-13.2 38.8-16.5Q41.7-19.8 41.8-25Q41.7-30.2 38.85-33.5Q36-36.8 31.5-36.8Q26.9-36.8 24.05-33.5Q21.2-30.2 21.2-25Q21.2-19.8 24.05-16.5Q26.9-13.2 31.4-13.2ZM78.2 1.2Q69.3 1.2 64.4-2.75Q59.5-6.7 59.5-14.1Q59.5-22 64.6-25.9Q69.7-29.8 78.9-29.8L91.1-29.8Q90.6-33.7 88.75-36Q86.9-38.3 82.8-38.3Q79.9-38.3 77.8-37Q75.7-35.7 74.3-33.4L60.7-37.9Q63.2-43.4 68.6-47.3Q74-51.2 82.6-51.2Q94.3-51.2 100.45-44.8Q106.6-38.4 106.6-27.9L106.4 0L91.8 0L91.6-5.1Q87.3 1.2 78.2 1.2ZM81.6-10.6Q85.8-10.6 88.6-13.25Q91.4-15.9 91.4-19.5L91.4-19.8L84.8-19.8Q79.7-19.8 77.55-18.4Q75.4-17 75.4-14.5Q75.4-12.7 77-11.65Q78.6-10.6 81.6-10.6ZM128.2 0L112.6 0L112.6-70L128.2-70L128.2 0ZM151 1.2Q142.1 1.2 137.2-2.75Q132.3-6.7 132.3-14.1Q132.3-22 137.4-25.9Q142.5-29.8 151.7-29.8L163.9-29.8Q163.4-33.7 161.55-36Q159.7-38.3 155.6-38.3Q152.7-38.3 150.6-37Q148.5-35.7 147.1-33.4L133.5-37.9Q136-43.4 141.4-47.3Q146.8-51.2 155.4-51.2Q167.1-51.2 173.25-44.8Q179.4-38.4 179.4-27.9L179.2 0L164.6 0L164.4-5.1Q160.1 1.2 151 1.2ZM154.4-10.6Q158.6-10.6 161.4-13.25Q164.2-15.9 164.2-19.5L164.2-19.8L157.6-19.8Q152.5-19.8 150.35-18.4Q148.2-17 148.2-14.5Q148.2-12.7 149.8-11.65Q151.4-10.6 154.4-10.6ZM201 0L185.4 0L185.4-70L201-70L201 0ZM231.9 1.2Q224 1.2 217.95-2.15Q211.9-5.5 208.5-11.4Q205.1-17.3 205.1-25Q205.1-32.7 208.5-38.6Q211.9-44.5 217.9-47.85Q223.9-51.2 231.7-51.2Q239.5-51.2 245.5-47.85Q251.5-44.5 254.9-38.6Q258.3-32.7 258.3-25Q258.3-17.3 254.9-11.4Q251.5-5.5 245.55-2.15Q239.6 1.2 231.9 1.2ZM231.9-13.2Q236.5-13.2 239.4-16.5Q242.3-19.8 242.3-25Q242.3-30.2 239.3-33.5Q236.3-36.8 231.7-36.8Q227-36.8 224.05-33.5Q221.1-30.2 221.1-25Q221.1-19.8 224.1-16.5Q227.1-13.2 231.9-13.2ZM286.4 1.2Q278.6 1.2 272.6-2.1Q266.6-5.4 263.2-11.35Q259.8-17.3 259.8-25Q259.8-32.8 263.2-38.7Q266.6-44.6 272.65-47.9Q278.7-51.2 286.6-51.2Q293.7-51.2 299.4-47.8Q305.1-44.4 308.45-37.65Q311.8-30.9 311.8-21L276-21Q276.5-16.7 279.5-14.15Q282.5-11.6 286.8-11.6Q290.5-11.6 293-13.25Q295.5-14.9 296.6-17.4L310.4-12.7Q307.4-5.5 300.85-2.15Q294.3 1.2 286.4 1.2ZM276.4-31.4L295.5-31.4Q294.9-35.8 291.95-37.6Q289-39.4 286.1-39.4Q283.1-39.4 280.05-37.65Q277-35.9 276.4-31.4Z";

// The lockup: mark 1.15× the type size, centred on the word's x-height band.
const LOCKUP = {
  viewBox: "0 -74.41 413.26 98.83",
  ratio: 413.26 / 98.83,
  mark: "translate(-23.36 -83.4) scale(3.59375)",
  word: "translate(101.46 0)",
};

type TA11y = {
  /** Accessible name. An empty string hides the drawing from assistive tech. */
  label?: string;
};

function a11y(label: string) {
  return label
    ? { role: "img", "aria-label": label }
    : { "aria-hidden": true as const };
}

/** The mark alone, in `currentColor`. */
export function BrandMark({
  size = 24,
  className,
  label = "",
}: TA11y & { size?: number; className?: string }) {
  return (
    <svg
      viewBox={MARK_VIEWBOX}
      width={size}
      height={size}
      className={cn("shrink-0", className)}
      {...a11y(label)}
    >
      {label ? <title>{label}</title> : null}
      <path fill="currentColor" fillRule="evenodd" d={MARK_PATH} />
    </svg>
  );
}

/**
 * The logo: mark and name. Both take `currentColor`; `markClassName` colours
 * the mark on its own (`text-brand` for the saffron mark on dark surfaces).
 */
export function Logo({
  height = 24,
  className,
  markClassName,
  label = APP_NAME,
}: TA11y & { height?: number; className?: string; markClassName?: string }) {
  return (
    <svg
      viewBox={LOCKUP.viewBox}
      height={height}
      width={Math.round(height * LOCKUP.ratio * 100) / 100}
      className={cn("shrink-0", className)}
      {...a11y(label)}
    >
      {label ? <title>{label}</title> : null}
      <path
        fill="currentColor"
        fillRule="evenodd"
        transform={LOCKUP.mark}
        d={MARK_PATH}
        className={markClassName}
      />
      <path fill="currentColor" transform={LOCKUP.word} d={WORD_PATH} />
    </svg>
  );
}

/**
 * The app icon: the ink mark on a saffron tile. For the product's own
 * corner (sidebar, sign-in); colours are fixed so it reads the same in both
 * themes.
 */
export function AppIcon({
  size = 32,
  className,
  label = "",
}: TA11y & { size?: number; className?: string }) {
  return (
    <span
      className={cn(
        "bg-brand text-brand-foreground inline-grid shrink-0 place-items-center",
        className,
      )}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
      }}
      {...a11y(label)}
    >
      <BrandMark size={Math.round(size * 0.66)} />
    </span>
  );
}
