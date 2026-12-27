/**
 * Pictures of the app for the page, in light and dark, large and phone sized:
 *
 *   WEB_URL=http://127.0.0.1:3002 OWNER_EMAIL=… OWNER_PASSWORD=… \
 *     node apps/site/scripts/shots.mjs [name …]
 *
 * Without names it takes all of them. What the app shows is the sample shop
 * (bun run db:demo) and the busier week of scripts/sample.ts.
 *
 * Playwright is not a dependency. PLAYWRIGHT_FROM is a folder that has
 * playwright-core in its node_modules, and CHROME a browser when Playwright
 * has none of its own.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const {
  WEB_URL = "http://127.0.0.1:3002",
  OWNER_EMAIL = "owner@palaloe.test",
  OWNER_PASSWORD = "palaloe-demo",
  PLAYWRIGHT_FROM = import.meta.dirname,
  CHROME,
} = process.env;

/** Opens a chat of the sample shop by the name of whom it is with. */
const chat = (name) => async (page) => {
  await page.getByText(name).first().click();
  await page.waitForTimeout(1200);
};

/** Opens the page of a contact. */
const contact = (name) => async (page) => {
  await page.getByText(name).first().click();
  await page.waitForURL(/\/contacts\/./);
  await page.waitForTimeout(1500);
};

/**
 * Name of the file, where it is in the app, and what to do there first.
 * src/components/screens.tsx has the words for each, and leaves out the ones
 * without a picture.
 */
const SHOTS = [
  { name: "dashboard", path: "/dashboard" },
  { name: "deals", path: "/deals" },
  { name: "contact", path: "/contacts", prepare: contact("Andi Saputra") },
  { name: "tasks", path: "/tasks" },
  { name: "orders", path: "/inbox", prepare: chat("Sari Wulandari") },
  { name: "contacts", path: "/contacts" },
  { name: "campaigns", path: "/whatsapp/campaigns" },
  { name: "templates", path: "/whatsapp/templates" },
  { name: "knowledge", path: "/knowledgebase/faqs" },
  { name: "snippets", path: "/snippets" },
  { name: "automations", path: "/automations" },
  // On a phone it is one screen; on a large one, three phones side by side.
  {
    name: "phone",
    path: "/inbox",
    prepare: chat("Sari Wulandari"),
    hands: true,
  },
];

const HANDS = [
  { path: "/inbox" },
  { path: "/inbox", prepare: chat("Sari Wulandari") },
  {
    path: "/contacts",
    prepare: contact("Andi Saputra"),
  },
];

const SIZES = [
  { suffix: "", width: 1440, height: 820 },
  // Not the whole height of a phone: the page would be all picture.
  { suffix: "-phone", width: 390, height: 640, isMobile: true, hasTouch: true },
];

const out = path.join(import.meta.dirname, "../public/shots");
mkdirSync(out, { recursive: true });

const { chromium } = createRequire(path.join(PLAYWRIGHT_FROM, "x.js"))(
  "playwright-core",
);
// Next brings sharp along.
const nextDir = createRequire(import.meta.url).resolve("next/package.json");
const sharp = createRequire(nextDir)("sharp");
// More effort than this takes ten times as long for a tenth of the size.
const avif = (image) =>
  image.avif({ quality: 62, chromaSubsampling: "4:4:4", effort: 3 }).toBuffer();

async function signIn(page) {
  await page.goto(`${WEB_URL}/login`);
  await page.fill("input[type=email]", OWNER_EMAIL);
  await page.fill("input[name=password]", OWNER_PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL("**/inbox**");
}
async function open(page, { path: at, prepare }, theme) {
  await page.evaluate(
    (value) => localStorage.setItem("palaloe.theme", value),
    theme,
  );
  const response = await page.goto(`${WEB_URL}${at}`, {
    waitUntil: "networkidle",
  });
  if (!response?.ok()) throw new Error(`HTTP ${response?.status()}`);
  await page.waitForTimeout(600);
  await prepare?.(page);
}

/** Three phones on one picture as large as the others. */
async function inHands(theme) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 740 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
    isMobile: true,
    hasTouch: true,
  });
  const phone = await context.newPage();
  await signIn(phone);
  const pictures = [];
  for (const one of HANDS) {
    await open(phone, one, theme);
    pictures.push((await phone.screenshot()).toString("base64"));
  }
  await context.close();
  const table = await browser.newPage({
    viewport: { width: 1440, height: 820 },
    deviceScaleFactor: 2,
  });
  const isDark = theme === "dark";
  await table.setContent(
    `<body style="margin:0;height:820px;display:flex;justify-content:center;align-items:center;gap:56px;background:${isDark ? "#101012" : "#f7f7f5"}">${pictures
      .map(
        (one) =>
          `<img src="data:image/png;base64,${one}" style="width:368px;border-radius:32px;box-shadow:0 0 0 1px ${isDark ? "#ffffff1c" : "#0000000f"},0 24px 60px -24px #00000059">`,
      )
      .join("")}</body>`,
  );
  const png = await table.screenshot();
  await table.close();
  return png;
}

const names = process.argv.slice(2);
const wanted = SHOTS.filter((s) => !names.length || names.includes(s.name));
const browser = await chromium.launch(CHROME ? { executablePath: CHROME } : {});
let failed = 0;

for (const { suffix, width, height, ...device } of SIZES) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
    ...device,
  });
  const page = await context.newPage();
  await signIn(page);

  for (const shot of wanted) {
    for (const theme of ["light", "dark"]) {
      const file = `${shot.name}${suffix}-${theme}`;
      try {
        let png;
        if (shot.hands && !suffix) png = await inHands(theme);
        else {
          await open(page, shot, theme);
          png = await page.screenshot();
        }
        const save = async (name, image) => {
          const bytes = await avif(image);
          writeFileSync(path.join(out, `${name}.avif`), bytes);
          return `${Math.round(bytes.length / 1024)} KB`;
        };
        const sizes = [await save(file, sharp(png))];
        if (!suffix)
          sizes.push(await save(`${file}-1440`, sharp(png).resize(1440)));
        console.log(`${file}  ${sizes.join(", ")}`);
      } catch (error) {
        failed++;
        console.error(`${file}  left out: ${error.message.split("\n")[0]}`);
      }
    }
  }
  await context.close();
}
await browser.close();
if (failed) console.error(`${failed} left out; the files there were are kept.`);
