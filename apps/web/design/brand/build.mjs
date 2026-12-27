// Rebuilds the generated brand files from their vector sources. From the repo
// root, after changing a colour, the mark or og-image.svg:
//
//   bun design/brand/build.mjs
//
// Sources: MARK_PATH below (the same drawing as src/components/brand.tsx),
// the logo lockups in public/brand/palaloe-logo*.svg and palaloe-wordmark.svg
// (outlined Figtree ExtraBold, edited by hand in a vector tool), and
// og-image.svg next to this file (outlined text, likewise).
//
// Uses sharp, which Next.js already installs.
import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";

const ROOT = new URL("../../", import.meta.url).pathname;
const PUB = `${ROOT}public/brand`;
const APP = `${ROOT}src/app`;

const COLOR = { ink: "#1A1A18", saffron: "#F5BE2E", night: "#141416" };

// Keep in step with src/components/brand.tsx.
const MARK_PATH =
  "M17.5 2.5a11 11 0 1 1 0 22H13v4.6a1 1 0 0 1-1.6.8L6.5 26V13.5a11 11 0 0 1 11-11Z M17.5 8.5a5 5 0 1 0 0 10a5 5 0 1 0 0-10Z";
// The mark's optical box on its 32-unit grid, and the square it sits in.
const MARK_BOX = { x1: 6.5, y1: 2.5, x2: 28.5, y2: 30 };
const MARK_VIEWBOX = "1.5 0.25 32 32";

const r = (n) => Math.round(n * 100) / 100;

function markSvg(color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MARK_VIEWBOX}" width="32" height="32" role="img" aria-label="Palaloe">
  <title>Palaloe</title>
  <path fill="${color}" fill-rule="evenodd" d="${MARK_PATH}"/>
</svg>
`;
}

/**
 * The mark centred on a tile. `radius` is a fraction of the size (0 for the
 * full-bleed squares Apple and Android mask themselves); `markSize` is the
 * fraction of the tile the mark's 32-unit grid fills.
 */
function tileSvg({ size, bg, fg, radius = 0.225, markSize = 0.62 }) {
  const s = (size * markSize) / 32;
  const tx = size / 2 - ((MARK_BOX.x1 + MARK_BOX.x2) / 2) * s;
  const ty = size / 2 - ((MARK_BOX.y1 + MARK_BOX.y2) / 2) * s;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Palaloe">
  <title>Palaloe</title>
  <rect width="${size}" height="${size}" rx="${r(size * radius)}" fill="${bg}"/>
  <path fill="${fg}" fill-rule="evenodd" transform="translate(${r(tx)} ${r(ty)}) scale(${r(s * 1000) / 1000})" d="${MARK_PATH}"/>
</svg>
`;
}

const say = (path) => console.log("wrote", path.replace(ROOT, ""));
const write = (path, data) => {
  writeFileSync(path, data);
  say(path);
};
const raster = async (svg, path) => {
  await sharp(Buffer.from(svg), { density: 300 })
    .png({ compressionLevel: 9 })
    .toFile(path);
  say(path);
};
const light = { bg: COLOR.saffron, fg: COLOR.ink };

// Vector marks and app icons.
write(`${PUB}/palaloe-mark.svg`, markSvg(COLOR.ink));
write(`${PUB}/palaloe-mark-saffron.svg`, markSvg(COLOR.saffron));
write(`${PUB}/palaloe-app-icon.svg`, tileSvg({ size: 512, ...light }));
write(
  `${PUB}/palaloe-app-icon-dark.svg`,
  tileSvg({ size: 512, bg: COLOR.night, fg: COLOR.saffron }),
);

// Favicons: SVG for current browsers, ICO (16, 32, 48) for the rest. The
// mark grows at 16px so the bowl's counter stays open.
write(
  `${PUB}/icon.svg`,
  tileSvg({ size: 32, ...light, radius: 0.22, markSize: 0.8 }),
);
const icoSizes = [16, 32, 48];
const icoPngs = await Promise.all(
  icoSizes.map((size) =>
    sharp(
      Buffer.from(
        tileSvg({
          size,
          ...light,
          radius: 0.2,
          markSize: size === 16 ? 0.86 : 0.8,
        }),
      ),
      {
        density: 300,
      },
    )
      .resize(size, size)
      .png()
      .toBuffer(),
  ),
);
const header = Buffer.alloc(6 + 16 * icoSizes.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(icoSizes.length, 4);
let offset = header.length;
icoSizes.forEach((size, i) => {
  const entry = 6 + i * 16;
  header.writeUInt8(size, entry);
  header.writeUInt8(size, entry + 1);
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(icoPngs[i].length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += icoPngs[i].length;
});
write(`${ROOT}public/favicon.ico`, Buffer.concat([header, ...icoPngs]));

// Home-screen and install icons. Maskable: full bleed, mark inside the safe circle.
await raster(
  tileSvg({ size: 180, ...light, radius: 0, markSize: 0.58 }),
  `${PUB}/apple-icon.png`,
);
await raster(tileSvg({ size: 192, ...light }), `${PUB}/icon-192.png`);
await raster(tileSvg({ size: 512, ...light }), `${PUB}/icon-512.png`);
await raster(
  tileSvg({ size: 512, ...light, radius: 0, markSize: 0.5 }),
  `${PUB}/icon-maskable-512.png`,
);

// Link previews.
const og = readFileSync(new URL("og-image.svg", import.meta.url));
for (const name of ["opengraph-image", "twitter-image"]) {
  await sharp(og).png({ compressionLevel: 9 }).toFile(`${APP}/${name}.png`);
  say(`${APP}/${name}.png`);
}
