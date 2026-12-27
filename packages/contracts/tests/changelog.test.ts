import { expect, test } from "bun:test";
import { isNewer, parseChangelog } from "../src/changelog";

test("releases, their parts, and items that go on in the next line", () => {
  expect(
    parseChangelog(
      "# Changelog\n\nHello.\n\n## Unreleased\n\n### New\n\n- Not yet\n\n## 0.2.0 - 2026-12-27\n\n### New\n\n- **One.** It goes\n  on here.\n- Two\n\n### Fixed\n\n- Three\n\n## v0.1.0\n"
    )
  ).toEqual([
    {
      version: "0.2.0",
      date: "2026-12-27",
      parts: [
        { name: "New", items: ["**One.** It goes on here.", "Two"] },
        { name: "Fixed", items: ["Three"] },
      ],
    },
    { version: "0.1.0", date: null, parts: [] },
  ]);
});

test("versions are compared as numbers", () => {
  expect(isNewer("0.10.0", "0.9.9")).toBe(true);
  expect(isNewer("1.0.0", "1.0.0")).toBe(false);
  expect(isNewer("0.2.0", "0.10.0")).toBe(false);
});

test("our own starts with the version that is here", async () => {
  const text = await Bun.file(
    `${import.meta.dir}/../../../CHANGELOG.md`
  ).text();
  const { version } = await Bun.file(
    `${import.meta.dir}/../../../package.json`
  ).json();
  const [newest] = parseChangelog(text);
  expect(newest?.version).toBe(version);
  expect(newest?.parts.length).toBeGreaterThan(0);
});
