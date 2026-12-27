/**
 * The pictures in the README, in light and dark, from the app itself:
 *
 *   WEB_URL=http://127.0.0.1:3002 OWNER_EMAIL=… OWNER_PASSWORD=… \
 *     node docs/images/build.mjs [name …]
 *
 * It wants an install with the sample shop and the busier week of
 * apps/site/scripts/sample.ts. PLAYWRIGHT_FROM and CHROME are as in
 * apps/site/scripts/shots.mjs.
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const {
  SITE_URL = "https://palaloe.kejaa.id",
  WEB_URL = "http://127.0.0.1:3002",
  OWNER_EMAIL = "owner@palaloe.test",
  OWNER_PASSWORD = "palaloe-demo",
  PLAYWRIGHT_FROM = import.meta.dirname,
  CHROME,
} = process.env;

const chat = (name) => async (page) => {
  await page.getByText(name).first().click();
  await page.waitForTimeout(1500);
};

const contact = (name) => async (page) => {
  await page.getByText(name).first().click();
  await page.waitForURL(/\/contacts\/./);
  await page.waitForTimeout(1500);
};

/**
 * What is seen (`view`, at that size), and how it lies on the picture (`size`).
 * `at` is where the window's corner is; it may run off the edge.
 */
const PICTURES = [
  {
    name: "inbox",
    path: "/inbox",
    prepare: chat("Sari Wulandari"),
    view: [1360, 850],
    size: [1600, 960],
    at: [120, 84],
  },
  {
    name: "ai",
    path: "/instagram",
    prepare: chat("Raka Pradana"),
    view: [1100, 640],
    size: [1200, 720],
    at: [72, 64],
  },
  {
    name: "automations",
    path: "/automations",
    view: [1000, 640],
    size: [1200, 720],
    at: [100, 64],
  },
  {
    name: "deals",
    path: "/deals",
    view: [1220, 640],
    size: [1200, 720],
    at: [72, 64],
  },
  {
    name: "contact",
    path: "/contacts",
    prepare: contact("Andi Saputra"),
    view: [1120, 640],
    size: [1200, 720],
    at: [72, 64],
  },
  {
    name: "contacts",
    path: "/contacts",
    view: [1056, 640],
    size: [1200, 720],
    at: [72, 64],
  },
  {
    name: "dashboard",
    path: "/dashboard",
    view: [1056, 640],
    size: [1200, 720],
    at: [72, 64],
  },
];
/** Three phones side by side: where each of them is, and what it does there. */
const PHONES = [
  { path: "/inbox" },
  { path: "/inbox", prepare: chat("Sari Wulandari") },
  {
    path: "/contacts",
    prepare: contact("Andi Saputra"),
  },
];
const GROUND = {
  light: { from: "#fdf3d3", to: "#f7d67a", dot: "#1a1a1814", edge: "#1a1a1814" },
  dark: { from: "#2a2412", to: "#141416", dot: "#ffffff10", edge: "#ffffff1c" },
};

const { chromium } = createRequire(path.join(PLAYWRIGHT_FROM, "x.js"))(
  "playwright-core"
);
const site = createRequire(
  path.join(import.meta.dirname, "../../apps/site/package.json")
);
const sharp = createRequire(site.resolve("next/package.json"))("sharp");

const names = process.argv.slice(2);
const isWanted = (name) => !names.length || names.includes(name);
const wanted = PICTURES.filter(({ name }) => isWanted(name));
const browser = await chromium.launch(CHROME ? { executablePath: CHROME } : {});
const context = await browser.newContext({
  deviceScaleFactor: 2,
  reducedMotion: "reduce",
});
const table = await context.newPage();

/** Signed in, and without the strip that says it is a sample: the caption does. */
async function open(context) {
  const page = await context.newPage();
  await page.goto(`${WEB_URL}/login`);
  await page.fill("input[type=email]", OWNER_EMAIL);
  await page.fill("input[name=password]", OWNER_PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL("**/inbox**");
  return page;
}
async function shoot(page, { path: at, prepare }, theme) {
  await page.evaluate((t) => localStorage.setItem("palaloe.theme", t), theme);
  await page.goto(`${WEB_URL}${at}`, { waitUntil: "networkidle" });
  await page.addStyleTag({
    content: "aside[aria-label='Sample shop']{display:none!important}",
  });
  await page.waitForTimeout(800);
  await prepare?.(page);
  return (await page.screenshot()).toString("base64");
}
/** Lays them on the ground and keeps it. */
async function lay(name, theme, [width, height], shots) {
  const { from, to, dot, edge } = GROUND[theme];
  await table.setViewportSize({ width, height });
  await table.setContent(`<body style="margin:0;width:${width}px;height:${height}px;overflow:hidden;position:relative;background:radial-gradient(circle at 1px 1px,${dot} 1.2px,transparent 0) 0 0/22px 22px,linear-gradient(135deg,${from},${to})">
    ${shots
      .map(
        ({ shot, at, width, radius }) =>
          `<img src="data:image/png;base64,${shot}" style="position:absolute;left:${at[0]}px;top:${at[1]}px;width:${width}px;border-radius:${radius}px;box-shadow:0 0 0 1px ${edge},0 2px 6px #0000001a,0 30px 70px -20px #00000059">`
      )
      .join("")}
  </body>`);
  const png = await table.screenshot();
  const webp = await sharp(png).resize(width * 1.5).webp({ quality: 86 }).toBuffer();
  const file = path.join(import.meta.dirname, `${name}-${theme}.webp`);
  writeFileSync(file, webp);
  console.log(path.basename(file), `${Math.round(webp.length / 1024)} KB`);
}

const themes = ["light", "dark"];
if (wanted.length) {
  const app = await open(context);
  for (const { name, view, size, at, ...rest } of wanted)
    for (const theme of themes) {
      await app.setViewportSize({ width: view[0], height: view[1] });
      const shot = await shoot(app, rest, theme);
      await lay(name, theme, size, [{ shot, at, width: view[0], radius: 14 }]);
    }
}
if (isWanted("phone")) {
  const hand = await browser.newContext({
    viewport: { width: 390, height: 760 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
    isMobile: true,
    hasTouch: true,
  });
  const phone = await open(hand);
  for (const theme of themes) {
    const shots = [];
    for (const [i, one] of PHONES.entries())
      shots.push({
        shot: await shoot(phone, one, theme),
        at: [145 + i * 460, i === 1 ? 56 : 96],
        width: 390,
        radius: 34,
      });
    await lay("phone", theme, [1600, 800], shots);
  }
}
// The landing page's own, as they are there: the same in light and dark.
const SECTIONS = {
  enterprise: "#enterprise",
  coming: "[aria-labelledby=coming-title]",
};
for (const [name, selector] of Object.entries(SECTIONS).filter(([n]) => isWanted(n))) {
  const site = await context.newPage();
  await site.setViewportSize({ width: 1280, height: 900 });
  await site.goto(SITE_URL, { waitUntil: "networkidle" });
  const section = site.locator(selector);
  await section.scrollIntoViewIfNeeded();
  const box = await section.boundingBox();
  // Where its light falls.
  await site.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.7);
  await site.waitForTimeout(1500);
  const png = await section.screenshot();
  // Its corners, out of the ground behind them.
  const { width, height } = await sharp(png).metadata();
  const mask = Buffer.from(
    `<svg width="${width}" height="${height}"><rect width="100%" height="100%" rx="${name === "enterprise" ? 72 : 56}"/></svg>`
  );
  await sharp(png)
    .composite([{ input: mask, blend: "dest-in" }])
    .webp({ quality: 88 })
    .toFile(path.join(import.meta.dirname, `${name}.webp`));
  console.log(`${name}.webp`);
}
await browser.close();
