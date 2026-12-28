import { describe, expect, test } from "bun:test";
import { APPEARANCE_TONES, DEFAULT_ACCENT } from "@palaloe/contracts";
import { appearanceCss, contrast, toHex, toLch } from "../src/utils/palette";

/** Whatever an owner picks, what is written on it can be read. */

const tokens = (css: string, selector: ":root" | ".dark") => {
  const body = css.split(`${selector}{`)[1]?.split("}")[0] ?? "";
  return Object.fromEntries(
    body
      .split(";")
      .filter(Boolean)
      .map((line) => line.replace("--", "").split(":")),
  ) as Record<string, string>;
};
const look = (accent: string) =>
  appearanceCss({ accent, tone: "paper", tint: null, corners: "soft" });

test("Palaloe as it comes adds no rules", () => {
  expect(look(DEFAULT_ACCENT)).toBe("");
});

test("a colour comes back as it went in", () => {
  for (const hex of ["#f5be2e", "#1a1a19", "#ffffff", "#4c7df0"])
    expect(toHex(toLch(hex))).toBe(hex);
});

describe("any accent keeps its text readable", () => {
  const accents = [
    "#ffffff",
    "#000000",
    "#ffff00",
    "#00ff00",
    "#ff0000",
    "#0000ff",
    "#808080",
    "#8b6cf6",
    "#ef5a6f",
    "#1ba7b8",
    "#1a1a19",
    "#fff3c4",
  ];
  for (const accent of accents) {
    test(accent, () => {
      const light = tokens(look(accent), ":root");
      const dark = tokens(look(accent), ".dark");
      expect(
        contrast(light.brand!, light["brand-foreground"]!),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(dark.brand!, dark["brand-foreground"]!),
      ).toBeGreaterThanOrEqual(4.5);
      for (const ground of ["#ffffff", light["brand-soft"]!])
        expect(contrast(light["brand-text"]!, ground)).toBeGreaterThanOrEqual(
          4.5,
        );
      expect(contrast(dark["brand-text"]!, "#18181b")).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrast(dark.brand!, "#18181b")).toBeGreaterThanOrEqual(2.9);
    });
  }
});

describe("moods", () => {
  const moods = [
    ...APPEARANCE_TONES.filter((t) => t !== "paper").map((tone) => ({
      tone,
      tint: null,
    })),
    // Whatever colour they bring, the ground stays a quiet one.
    ...["#ff0000", "#00ff00", "#0000ff", "#ffff00", "#ff00ff", "#000000"].map(
      (tint) => ({ tone: "paper" as const, tint }),
    ),
  ];
  for (const mood of moods) {
    test(`${mood.tint ?? mood.tone} sets the same tokens in light and dark`, () => {
      const css = appearanceCss({
        accent: DEFAULT_ACCENT,
        ...mood,
        corners: "soft",
      });
      const light = tokens(css, ":root");
      const dark = tokens(css, ".dark");
      // One left alone in the dark would shine through white.
      expect(Object.keys(light).sort()).toEqual(Object.keys(dark).sort());
      // Quiet text still reads on the tinted ground.
      expect(contrast("#71716b", light.rail!)).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#8a8a93", dark.rail!)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
