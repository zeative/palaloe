/**
 * The picture a shared link shows: the top of the page itself.
 *
 *   SITE_URL=http://127.0.0.1:3012 node apps/site/scripts/og.mjs
 *
 * PLAYWRIGHT_FROM and CHROME are as in shots.mjs. Build again after it.
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const {
  SITE_URL = "http://127.0.0.1:3012",
  PLAYWRIGHT_FROM = import.meta.dirname,
  CHROME,
} = process.env;
const { chromium } = createRequire(path.join(PLAYWRIGHT_FROM, "x.js"))(
  "playwright-core",
);

const browser = await chromium.launch(CHROME ? { executablePath: CHROME } : {});
const page = await browser.newPage({
  viewport: { width: 1200, height: 630 },
  colorScheme: "light",
});
await page.goto(SITE_URL, { waitUntil: "networkidle" });
await page.addStyleTag({
  content: `#top > header nav, #top > header div, nextjs-portal { display: none !important }
    h1 { font-size: 5.25rem !important }
    h1 + div > div { display: none !important }`,
});
// Until the first answer is there, with what it was based on.
await page.waitForTimeout(3000);
const png = await page.screenshot({ animations: "disabled" });
writeFileSync(
  path.join(import.meta.dirname, "../src/app/opengraph-image.png"),
  png,
);
console.log(`${Math.round(png.length / 1024)} KB`);
await browser.close();
