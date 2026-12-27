/**
 * CHANGELOG.md, read the same way by the API, which tells an install what is
 * new, and by the landing page. A release is a heading with its version and
 * day, and under it headings with a list each:
 *
 *   ## 0.2.0 - 2026-12-27
 *   ### New
 *   - **Automations.** Something happens, something follows.
 */

export type TRelease = {
  version: string;
  /** "2026-12-27", when the heading says so. */
  date: string | null;
  parts: { name: string; items: string[] }[];
};

const RELEASE = /^##\s+v?(\d+\.\d+\.\d+)(?:\s+-\s+(\d{4}-\d{2}-\d{2}))?\s*$/;

/** Newest first, as they are in the file. What is not released yet is not in it. */
export function parseChangelog(text: string): TRelease[] {
  const releases: TRelease[] = [];
  let release: TRelease | null = null;
  for (const line of text.split(/\r?\n/)) {
    const heading = RELEASE.exec(line);
    if (heading) {
      release = {
        version: heading[1] as string,
        date: heading[2] ?? null,
        parts: [],
      };
      releases.push(release);
    } else if (/^##\s/.test(line)) release = null;
    else if (!release) continue;
    else if (line.startsWith("### ")) {
      release.parts.push({ name: line.slice(4).trim(), items: [] });
    } else {
      const items = release.parts.at(-1)?.items;
      if (!items) continue;
      if (line.startsWith("- ")) items.push(line.slice(2).trim());
      // A long one goes on in the next line.
      else if (/^\s+\S/.test(line) && items.length > 0)
        items[items.length - 1] += ` ${line.trim()}`;
    }
  }
  return releases;
}

/** Whether version `a` comes after `b`. */
export function isNewer(a: string, b: string): boolean {
  const [one, two] = [a, b].map((version) =>
    version.split(".").map((part) => Number.parseInt(part, 10) || 0)
  ) as [number[], number[]];
  for (let i = 0; i < 3; i++) {
    const difference = (one[i] ?? 0) - (two[i] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}
