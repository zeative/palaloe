import { expect, test } from "bun:test";
import { iconsInUse } from "../design/icons.mjs";
import bundled from "../src/components/brand/icons.json";

test("every icon in the code is in the bundle (bun design/icons.mjs)", () => {
  const known = new Set(
    bundled.flatMap(({ prefix, icons }) =>
      Object.keys(icons).map((name) => `${prefix}:${name}`),
    ),
  );
  const missing = Object.entries(iconsInUse() as Record<string, string[]>)
    .flatMap(([set, names]) => names.map((name) => `${set}:${name}`))
    .filter((name) => !known.has(name));
  expect(missing).toEqual([]);
});
