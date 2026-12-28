import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { apiUrl, type TUpdateOrder, type TUpdates } from "@palaloe/contracts";
import * as Updates from "$modules/updates/service";
import { env } from "$pkg/config";
import { prisma } from "$pkg/prisma";
import { stubFetch } from "../stub-fetch";
import { addPerson, as, signIn, useDatabase } from "./harness";

/** Hearing of a new version, and the updater that puts it in place. */

useDatabase();

const { updates } = apiUrl;
let owner: ReturnType<typeof as>;
const updater = as(
  createHash("sha256")
    .update(`palaloe-updater:${new URL(env.DATABASE_URL).password}`)
    .digest("hex")
);
const entry = (version: string) =>
  `## ${version} - 2027-01-02\n\n### New\n\n- **Better.** Much.\n\n`;
/** GitHub: its changelog, and the release that is out when it says so. */
const changelog = (version: string, out?: string) =>
  stubFetch(({ method }) =>
    method === "HEAD"
      ? new Response(null, {
          status: 302,
          headers: out
            ? {
                location: `https://github.com/zeative/palaloe/releases/tag/v${out}`,
              }
            : {},
        })
      : new Response(
          `# Changelog\n\n${entry(version)}${out && out !== version ? entry(out) : ""}`
        )
  );
/** As the page does: it asks again while there is something to come. */
async function open(): Promise<TUpdates> {
  for (;;) {
    const { content } = await owner<TUpdates>("GET", updates.root);
    if (!content.isLooking) return content;
    await Bun.sleep(5);
  }
}

beforeEach(async () => {
  Updates.forget();
  changelog(Updates.VERSION);
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
});
afterEach(() => Updates.forget());

describe("a new version", () => {
  test("the first answer is what this one brought, while it looks for more", async () => {
    const { content } = await owner<TUpdates>("GET", updates.root);
    expect(content).toMatchObject({
      version: Updates.VERSION,
      latest: null,
      isNew: false,
      isLooking: true,
      isWatched: true,
      isAutomatic: false,
      canUpdate: false,
      panel: null,
      work: null,
    });
    expect(content.releases[0]?.version).toBe(Updates.VERSION);
    expect(await open()).toMatchObject({
      latest: Updates.VERSION,
      isNew: false,
    });
  });

  test("is found by opening the page, and GitHub is not asked each time", async () => {
    const calls = changelog("99.1.0", "99.1.0");
    expect(await open()).toMatchObject({ latest: "99.1.0", isNew: true });
    const asked = calls.length;
    await open();
    expect(calls).toHaveLength(asked);
  });

  test("is no news before its images are there", async () => {
    changelog("99.2.0", "99.1.0");
    const { latest, releases } = await open();
    expect(latest).toBe("99.1.0");
    expect(releases.map(({ version }) => version)).toEqual(["99.1.0"]);
  });

  test("is not looked for once that is turned off, but by hand", async () => {
    await owner("PUT", updates.root, { isWatched: false });
    const calls = changelog("99.1.0", "99.1.0");
    expect(await open()).toMatchObject({ latest: null, isWatched: false });
    expect(calls).toHaveLength(0);
    const { content } = await owner<TUpdates>("POST", updates.check);
    expect(content).toMatchObject({ latest: "99.1.0", isNew: true });
  });

  test("is told with what is in it, and put in place by the updater", async () => {
    changelog("99.1.0");
    const { content } = await owner<TUpdates>("POST", updates.check);
    expect(content).toMatchObject({ latest: "99.1.0", isNew: true });
    expect(content.releases[0]?.parts).toEqual([
      { name: "New", items: ["**Better.** Much."] },
    ]);
    // Nobody there to do it.
    expect((await owner("POST", updates.install)).status).toBe(409);

    const nothing = await updater<TUpdateOrder>("GET", updates.updater);
    expect(nothing.content).toEqual({ version: null });
    const asked = await owner<TUpdates>("POST", updates.install);
    expect(asked.content).toMatchObject({
      canUpdate: true,
      work: { version: "99.1.0", state: "asked" },
    });
    const order = await updater<TUpdateOrder>("GET", updates.updater);
    expect(order.content).toEqual({ version: "99.1.0" });

    await updater("POST", updates.updater, { state: "running" });
    // It is told once: not again while it works.
    expect(
      (await updater<TUpdateOrder>("GET", updates.updater)).content
    ).toEqual({ version: null });
    await updater("POST", updates.updater, {
      state: "failed",
      problem: "Version 99.1.0 could not be downloaded",
    });
    const after = await owner<TUpdates>("GET", updates.root);
    expect(after.content.work).toEqual({
      version: "99.1.0",
      state: "failed",
      problem: "Version 99.1.0 could not be downloaded",
    });
  });

  test("once it runs, nothing is left to do", async () => {
    await prisma.updates.create({
      data: { id: "own", wanted: Updates.VERSION, state: "running" },
    });
    await owner("PUT", updates.root, { isWatched: false });
    // The new version has not heard from the updater yet, which is there all the same.
    const before = await owner<TUpdates>("GET", updates.root);
    expect(before.content).toMatchObject({
      canUpdate: true,
      work: { state: "running" },
    });
    await Updates.tick();
    const { content } = await owner<TUpdates>("GET", updates.root);
    expect(content).toMatchObject({ canUpdate: true, work: null });
  });

  test("by itself, at night where the owner is, and only when asked to", async () => {
    changelog("99.1.0");
    await updater("GET", updates.updater);
    // A zone where it is three in the morning now.
    const offset = (3 - new Date().getUTCHours() + 24) % 24;
    const zone = `Etc/GMT${offset > 12 ? `+${24 - offset}` : `-${offset}`}`;
    await owner("PUT", updates.root, { zone });
    await Updates.tick();
    const work = async () =>
      (await owner<TUpdates>("GET", updates.root)).content.work;
    expect(await work()).toBeNull();
    await owner("PUT", updates.root, { isAutomatic: true });
    await Updates.tick();
    expect(await work()).toMatchObject({ version: "99.1.0", state: "asked" });

    // Its images were not there: perhaps the next night.
    const report = (state: string) =>
      updater("POST", updates.updater, { state, problem: "Not there" });
    await report("missing");
    expect(await work()).toMatchObject({ state: "failed" });
    await Updates.tick();
    expect(await work()).toMatchObject({ state: "asked" });
    // It did not start: it is left alone, and the one after it is not.
    await report("failed");
    await Updates.tick();
    expect(await work()).toMatchObject({ version: "99.1.0", state: "failed" });
    changelog("99.2.0");
    await owner("POST", updates.check);
    await Updates.tick();
    expect(await work()).toMatchObject({ version: "99.2.0", state: "asked" });
  });

  test("is the owner's business, and the updater has a token", async () => {
    await addPerson("ADMIN", "dimas@shop.test");
    const admin = (await signIn("dimas@shop.test")).call;
    expect((await admin("GET", updates.root)).status).toBe(403);
    for (const call of [as(), owner])
      expect((await call("GET", updates.updater)).status).toBe(401);
    expect(
      (await owner("PUT", updates.root, { zone: "Mars/Base" })).status
    ).toBe(400);
  });
});
