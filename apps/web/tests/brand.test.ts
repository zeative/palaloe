import { describe, expect, test } from "bun:test";
import { DEFAULT_APPEARANCE } from "@palaloe/contracts";
import { isPlain, linkCardVersion, linkSays } from "@/components/link-card";
import { pictureUrl } from "@/constants/brand";
import { placed } from "@/utils/picture-file";

const look = DEFAULT_APPEARANCE;
const senja = { ...look, name: "Senja" };

describe("a shared link", () => {
  test("says the name, until they write something else", () => {
    expect(linkSays(look).title).toBe("Palaloe");
    expect(linkSays(senja).title).toBe("Senja");
    expect(
      linkSays({ ...senja, linkTitle: "Chat Senja", linkText: "Hi" }),
    ).toEqual({ title: "Chat Senja", text: "Hi" });
  });

  test("has Palaloe's picture only while nothing is theirs", () => {
    expect(isPlain(look)).toBe(true);
    expect(isPlain({ ...look, accent: "#3451b2" })).toBe(true);
    for (const own of [
      { name: "Senja" },
      { logo: "x" },
      { icon: "x" },
      { linkText: "Hi" },
    ])
      expect(isPlain({ ...look, ...own })).toBe(false);
  });

  test("gets a new address with everything that is drawn on it", () => {
    const before = linkCardVersion(senja);
    expect(linkCardVersion({ ...senja })).toBe(before);
    for (const change of [
      { name: "Senja 2" },
      { logo: "x" },
      { accent: "#3451b2" },
      { tint: "#3451b2" },
      { linkText: "Hi" },
    ])
      expect(linkCardVersion({ ...senja, ...change })).not.toBe(before);
    // What does not show on it does not count.
    const round = { ...senja, corners: "round" };
    expect(linkCardVersion(round)).toBe(before);
  });
});

test("a picture that was only just picked is shown as it is", () => {
  expect(pictureUrl("icon", "abc")).toBe("/brand/icon?v=abc");
  expect(pictureUrl("icon", "data:image/png;base64,AA")).toStartWith("data:");
});

describe("a picture someone picks", () => {
  const icon = { width: 512, height: 512, fit: "contain" } as const;
  const link = { width: 1200, height: 630, fit: "cover" } as const;
  const logo = { width: 320, height: 320, fit: "inside" } as const;

  test("keeps its shape as a logo, and is not blown up", () => {
    expect(placed(logo, { width: 1600, height: 400 }, false)).toEqual({
      canvas: { width: 320, height: 80 },
      x: 0,
      y: 0,
      width: 320,
      height: 80,
    });
    expect(placed(logo, { width: 100, height: 50 }, false).canvas).toEqual({
      width: 100,
      height: 50,
    });
    expect(placed(logo, { width: 100, height: 50 }, true).canvas).toEqual({
      width: 320,
      height: 160,
    });
  });

  test("stands in the middle of a square as an icon", () => {
    expect(placed(icon, { width: 1024, height: 512 }, false)).toEqual({
      canvas: { width: 512, height: 512 },
      x: 0,
      y: 128,
      width: 512,
      height: 256,
    });
  });

  test("fills the link's picture and loses what sticks out", () => {
    expect(placed(link, { width: 600, height: 600 }, false)).toEqual({
      canvas: { width: 1200, height: 630 },
      x: 0,
      y: -285,
      width: 1200,
      height: 1200,
    });
  });
});
