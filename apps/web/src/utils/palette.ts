import {
  type TAppearance,
  type TAppearanceTone,
  DEFAULT_ACCENT,
} from "@palaloe/contracts";

/**
 * The design tokens an install changes, worked out from one colour and one
 * mood (globals.css has the rest). Whatever someone picks, text on it keeps
 * its contrast: the shades are found, not chosen.
 */

type TLch = { l: number; c: number; h: number };

const toLinear = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const toGamma = (v: number) =>
  v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

const rgbOf = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);

/** https://bottosson.github.io/posts/oklab */
export function toLch(hex: string): TLch {
  const [r = 0, g = 0, b = 0] = rgbOf(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(a, bb),
    h: Math.atan2(bb, a),
  };
}

function toRgb({ l, c, h }: TLch) {
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const [x, y, z] = [
    (l + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    (l - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    (l - 0.0894841775 * a - 1.291485548 * b) ** 3,
  ];
  return [
    4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
  ];
}

/** The nearest colour a screen can show, by letting go of some chroma. */
export function toHex(colour: TLch): string {
  let { c } = colour;
  let rgb = toRgb(colour);
  while (c > 0.002 && rgb.some((v) => v < -0.0005 || v > 1.0005)) {
    c *= 0.94;
    rgb = toRgb({ ...colour, c });
  }
  return `#${rgb
    .map((v) => Math.round(255 * toGamma(Math.min(1, Math.max(0, v)))))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")}`;
}

const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = rgbOf(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 2, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** The colour, made darker or lighter until it reads on every one of `on`. */
function readable(from: TLch, on: string[], step: number, enough: number) {
  let { l } = from;
  for (let i = 0; i < 100; i++) {
    const hex = toHex({ ...from, l });
    if (on.every((ground) => contrast(hex, ground) >= enough)) return hex;
    l = Math.min(1, Math.max(0, l + step));
  }
  return toHex({ ...from, l });
}

type TTokens = Record<string, string>;

/** White where it reads, or else ink of the same hue, as dark as it takes. */
export function onAccent(ground: string): string {
  const { c, h } = toLch(ground);
  return contrast(ground, "#ffffff") >= 4.5
    ? "#ffffff"
    : readable({ l: 0.24, c: Math.min(c, 0.05), h }, [ground], -0.02, 4.5);
}

function accentTokens(accent: string): { light: TTokens; dark: TTokens } {
  const colour = toLch(accent);
  const soft = toHex({
    l: 0.957,
    c: Math.min(colour.c * 0.3, 0.05),
    h: colour.h,
  });
  const [r = 0, g = 0, b = 0] = rgbOf(accent).map((v) => Math.round(v * 255));
  // On graphite a deep colour would sink: the same hue, lifted.
  const lifted =
    contrast(accent, "#18181b") >= 3
      ? accent
      : readable(colour, ["#18181b"], 0.01, 3);
  return {
    light: {
      brand: accent,
      "brand-foreground": onAccent(accent),
      "brand-soft": soft,
      "brand-text": readable(colour, ["#ffffff", soft], -0.01, 4.9),
    },
    dark: {
      brand: lifted,
      "brand-foreground": onAccent(lifted),
      "brand-soft": `rgb(${r} ${g} ${b} / 18%)`,
      "brand-text": readable(
        { ...colour, l: Math.max(colour.l, 0.8), c: Math.min(colour.c, 0.13) },
        ["#18181b", "#2c2a26"],
        0.01,
        6,
      ),
    },
  };
}

type TMood = Pick<TAppearance, "tone" | "tint">;

/** Hue in degrees and how much of it; paper is what globals.css has. */
const TONE: Record<Exclude<TAppearanceTone, "paper">, [number, number]> = {
  plain: [0, 0],
  sand: [78, 0.016],
  sage: [148, 0.014],
  mist: [240, 0.013],
  lilac: [300, 0.014],
  rose: [15, 0.013],
};

/** Lightness of every ground and line, as in globals.css, and how tinted. */
const LIGHT: Record<string, [number, number]> = {
  rail: [0.974, 1],
  sidebar: [0.974, 1],
  "sidebar-accent": [0.928, 1.2],
  muted: [0.962, 0.8],
  accent: [0.962, 0.8],
  secondary: [0.957, 0.8],
  border: [0.944, 0.8],
  "sidebar-border": [0.944, 0.8],
  input: [0.895, 1],
};
const DARK: Record<string, [number, number]> = {
  rail: [0.172, 1],
  sidebar: [0.172, 1],
  canvas: [0.21, 0.9],
  background: [0.21, 0.9],
  card: [0.23, 0.9],
  popover: [0.238, 0.9],
  "sidebar-accent": [0.25, 1],
  muted: [0.256, 1],
  accent: [0.256, 1],
  secondary: [0.264, 1],
  border: [0.274, 1],
  "sidebar-border": [0.262, 1],
  input: [0.33, 1],
};

/** A colour of their own only lends its hue: a ground stays a quiet one. */
function moodOf({ tone, tint }: TMood): { h: number; amount: number } | null {
  if (tint) {
    const { c, h } = toLch(tint);
    return { h, amount: Math.min(0.024, c * 0.2) };
  }
  if (tone === "paper") return null;
  const [degrees, amount] = TONE[tone];
  return { h: (degrees * Math.PI) / 180, amount };
}

function toneTokens({ h, amount }: { h: number; amount: number }) {
  const all = (shades: Record<string, [number, number]>) =>
    Object.fromEntries(
      Object.entries(shades).map(([name, [l, share]]) => [
        name,
        toHex({ l, c: amount * share, h }),
      ]),
    );
  const [light, dark] = [all(LIGHT), all(DARK)];
  // Each theme names every token the other one does: these rules come after
  // globals.css, so a light value left alone would show through in the dark.
  return {
    light: {
      ...light,
      canvas: "#ffffff",
      background: "#ffffff",
      card: "#ffffff",
      popover: "#ffffff",
    } as TTokens,
    dark: dark as TTokens,
  };
}

const RADIUS = { sharp: "0.3rem", soft: null, round: "0.95rem" } as const;

/** The rules that dress the page, or "" for Palaloe as it comes. */
export function appearanceCss(
  look: Pick<TAppearance, "accent" | "tone" | "tint" | "corners">,
): string {
  const light: TTokens = {};
  const dark: TTokens = {};
  if (look.accent !== DEFAULT_ACCENT) {
    const tokens = accentTokens(look.accent);
    Object.assign(light, tokens.light);
    Object.assign(dark, tokens.dark);
  }
  const mood = moodOf(look);
  if (mood) {
    const tokens = toneTokens(mood);
    Object.assign(light, tokens.light);
    Object.assign(dark, tokens.dark);
  }
  const radius = RADIUS[look.corners];
  if (radius) light.radius = radius;
  const rule = (selector: string, tokens: TTokens) => {
    const body = Object.entries(tokens)
      .map(([name, value]) => `--${name}:${value}`)
      .join(";");
    return body ? `${selector}{${body}}` : "";
  };
  return rule(":root", light) + rule(".dark", dark);
}

/** What a mood looks like, for the button that picks it. */
export function toneSwatch(look: TMood) {
  const mood = moodOf(look);
  if (!mood) return { ground: "#f7f7f5", line: "#dededa" };
  const { light } = toneTokens(mood);
  return { ground: light.rail!, line: light.input! };
}
