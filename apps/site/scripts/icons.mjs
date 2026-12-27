// The icons the page draws, kept in the page: `bun scripts/icons.mjs` collects
// every one named in src and writes src/components/icons.json. They come from
// the web app's own bundle, and from Iconify's servers when it lacks one.
// Solar is by 480 Design, CC BY 4.0 (credited in the footer), Tabler MIT and
// SVG Logos CC0, Simple Icons CC0 and Boxicons MIT.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const src = new URL("../src/", import.meta.url);
const web = new URL("../../web/src/components/brand/", import.meta.url);

const wanted = new Set();
for (const file of readdirSync(src, { recursive: true })) {
  if (!/\.tsx?$/.test(file)) continue;
  const code = readFileSync(new URL(file, src), "utf8");
  for (const [, name] of code.matchAll(
    /["'`]((?:solar|tabler|logos|simple-icons|bxl|brand):[a-z0-9-]+)["'`]/g,
  ))
    wanted.add(name);
}

const known = {};
for (const set of JSON.parse(readFileSync(new URL("icons.json", web), "utf8")))
  for (const [name, icon] of Object.entries(set.icons))
    known[`${set.prefix}:${name}`] = {
      width: icon.width ?? set.width ?? 24,
      height: icon.height ?? set.height ?? 24,
      body: icon.body,
    };

// The channel logos are drawn in code there: run that file with a stand-in for
// Iconify, and keep what it registers.
const drawn = new Bun.Transpiler({ loader: "ts" })
  .transformSync(readFileSync(new URL("brand-icons.ts", web), "utf8"))
  .replace(/^import .*$/gm, "")
  .replace(/^export /gm, "");
new Function("addIcon", "addCollection", "bundled", drawn)(
  (name, icon) => (known[name] = icon),
  () => {},
  [],
);

// TikTok itself is its note without the shop's bag.
const note = drawn.match(/TIKTOK_NOTE = `([^`]+)`/)?.[1];
if (note && !known["brand:tiktok"])
  known["brand:tiktok"] = {
    width: 24,
    height: 24,
    body: `<g transform="translate(2.4 1.2) scale(.0748)">${note.replaceAll("--channel-tiktok-note", "--channel-tiktok")}</g>`,
  };

const icons = {};
for (const name of [...wanted].sort()) {
  if (!known[name]) {
    const [set, icon] = name.split(":");
    const data = await (
      await fetch(`https://api.iconify.design/${set}.json?icons=${icon}`)
    ).json();
    const found =
      data.icons?.[icon] ?? data.icons?.[data.aliases?.[icon]?.parent];
    if (!found) throw new Error(`No such icon: ${name}`);
    known[name] = {
      width: found.width ?? data.width ?? 24,
      height: found.height ?? data.height ?? 24,
      body: found.body,
    };
  }
  const { width, height, body } = known[name];
  icons[name] = { width, height, body };
}
writeFileSync(
  new URL("components/icons.json", src),
  `${JSON.stringify(icons, null, 1)}\n`,
);
console.log(`${Object.keys(icons).length} icons`);
