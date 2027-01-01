import { beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  type TActivityPage,
  type TCrmBulkResult,
  type TTimelinePage,
} from "@palaloe/contracts";
import { prisma } from "$pkg/prisma";
import { addPerson, type as, signIn, useDatabase } from "./harness";

/** One change to many contacts. */

useDatabase();
const { crm, activity } = apiUrl;
let owner: ReturnType<typeof as>;
let ids: string[];

beforeEach(async () => {
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
  await prisma.crmStage.createMany({
    data: [
      { id: "new", name: "New", colour: "stone", position: 0 },
      { id: "buyer", name: "Buyer", colour: "green", position: 1 },
    ],
  });
  ids = ["a", "b", "c", "d"];
  await prisma.crmContact.createMany({
    data: ids.map((id, i) => ({
      id,
      name: `Kost ${id.toUpperCase()}`,
      category: "WHATSAPP" as const,
      noWhatsapp: `62812000000${i}`,
      stageId: "new",
      tags: i < 2 ? ["UNS"] : [],
    })),
  });
});

const bulk = (body: object, query = "") =>
  owner<TCrmBulkResult>("POST", `${crm.contactsBulk}?${query}`, body);
const all = () => prisma.crmContact.findMany({ orderBy: { id: "asc" } });
const tagged = new URLSearchParams({
  filters: JSON.stringify({ tags: "UNS" }),
}).toString();

describe("one change to many contacts", () => {
  test("moves, tags and hands over the ones that are named", async () => {
    const change = (wanted: object) =>
      bulk({ ids: ["a", "c"], count: 2, change: wanted });
    expect((await change({ stageId: "buyer" })).content).toEqual({ count: 2 });
    // Only who was not like that already counts.
    expect((await change({ addTag: "UNS" })).content).toEqual({ count: 1 });
    const me = await prisma.user.findFirstOrThrow();
    await change({ ownerId: me.id });
    expect(
      (await all()).map(({ stageId, tags, ownerId }) => [
        stageId,
        tags,
        ownerId === me.id,
      ])
    ).toEqual([
      ["buyer", ["UNS"], true],
      ["new", ["UNS"], false],
      ["buyer", ["UNS"], true],
      ["new", [], false],
    ]);
    const story = await owner<TTimelinePage>("GET", crm.contactTimeline("c"));
    expect(
      story.content.entries.flatMap((one) =>
        one.kind === "event" ? one.event : []
      )
    ).toEqual(expect.arrayContaining(["stage", "tags", "owner"]));
    expect((await change({ removeTag: "UNS" })).content).toEqual({ count: 2 });
  });

  test("goes for everyone the filters match, and nobody new", async () => {
    const wanted = { change: { isDeleted: true } };
    expect((await bulk({ ...wanted, count: 1 }, tagged)).status).toBe(409);
    expect(await all()).toHaveLength(4);
    expect((await bulk({ ...wanted, count: 2 }, tagged)).content.count).toBe(2);
    expect((await all()).map(({ id }) => id)).toEqual(["c", "d"]);
    const { content } = await owner<TActivityPage>("GET", activity.root);
    expect(
      content.entries.find(({ kind }) => kind === "contacts_deleted")?.note
    ).toBe("2");
  });

  test("is not for who only looks, and sets off no automation", async () => {
    await addPerson("VIEWER", "v@shop.test");
    const { call } = await signIn("v@shop.test");
    const { status } = await call("POST", crm.contactsBulk, {
      ids: ["a"],
      count: 1,
      change: { isDeleted: true },
    });
    expect(status).toBe(403);
    await bulk({ ids, count: 4, change: { stageId: "buyer" } });
    expect(await prisma.crmAutomationRun.count()).toBe(0);
    expect(
      (await bulk({ ids, count: 4, change: { stageId: "gone" } })).status
    ).toBe(409);
  });
});
