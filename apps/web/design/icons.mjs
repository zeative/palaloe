// The icons the app draws, kept in the app: `bun design/icons.mjs` collects
// every one named in src and writes src/components/brand/icons.json. Without
// it they would be fetched from iconify's servers as each page opens.
// Solar is by 480 Design, CC BY 4.0 (credited in the README), Tabler MIT and
// SVG Logos CC0, Simple Icons CC0 and Boxicons MIT.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const src = new URL("../src/", import.meta.url);

/** { solar: ["bell-linear", …], … } for every "set:name" written in the code. */
export function iconsInUse() {
  const found = {};
  for (const file of readdirSync(src, { recursive: true })) {
    if (!/\.tsx?$/.test(file)) continue;
    const code = readFileSync(new URL(file, src), "utf8");
    for (const [, set, name] of code.matchAll(
      /["'`](solar|tabler|logos|simple-icons|bxl):([a-z0-9-]+)["'`]/g,
    ))
      (found[set] ??= new Set()).add(name);
  }
  return Object.fromEntries(
    Object.entries(found).map(([set, names]) => [set, [...names].sort()]),
  );
}

if (import.meta.main) {
  const sets = [];
  for (const [set, names] of Object.entries(iconsInUse())) {
    const icons = {};
    let size = {};
    for (let i = 0; i < names.length; i += 60) {
      const url = `https://api.iconify.design/${set}.json?icons=${names.slice(i, i + 60).join(",")}`;
      const data = await (await fetch(url)).json();
      if (data.not_found?.length)
        throw new Error(`No such icon in ${set}: ${data.not_found}`);
      // An older name points at the newer drawing.
      for (const [alias, { parent }] of Object.entries(data.aliases ?? {}))
        icons[alias] = data.icons[parent];
      for (const name of names)
        if (data.icons[name]) icons[name] = data.icons[name];
      size = { width: data.width, height: data.height };
    }
    // Tabler is only the channels' glyphs, drawn as thin as Solar's lines.
    if (set === "tabler")
      for (const icon of Object.values(icons))
        icon.body = icon.body.replaceAll(
          'stroke-width="2"',
          'stroke-width="1.5"',
        );
    sets.push({ prefix: set, icons, ...size });
    console.log(set, Object.keys(icons).length);
  }
  writeFileSync(
    new URL("components/brand/icons.json", src),
    `${JSON.stringify(sets)}\n`,
  );
}
