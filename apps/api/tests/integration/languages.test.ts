import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
  apiUrl,
  DEFAULT_ROLES,
  type TAppearance,
  type TUser,
} from "@palaloe/contracts";
import { env } from "$pkg/config";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import { fakeMailServer } from "../fake-mail-server";
import { addPerson, as, PASSWORD, signIn, useDatabase } from "./harness";

useDatabase();

const { auth, onboarding, connections } = apiUrl;

/** What an install has before anybody opens it (prisma/migrations). */
const STAGES = [
  ["NEW_LEAD", "New lead"],
  ["IN_CONTACT", "In contact"],
  ["WON", "Won"],
] as const;
const DEAL_STAGES = [
  ["DEAL_NEW", "New"],
  ["DEAL_TALKING", "Talking"],
  ["DEAL_OFFER", "Offer sent"],
  ["DEAL_AGREED", "Agreed"],
] as const;

async function freshNames() {
  const rows = (names: readonly (readonly [string, string])[]) =>
    names.map(([id, name], position) => ({
      id,
      name,
      colour: "blue",
      position,
    }));
  await prisma.crmStage.deleteMany();
  await prisma.crmDealStage.deleteMany();
  await prisma.crmStage.createMany({ data: rows(STAGES) });
  await prisma.crmDealStage.createMany({ data: rows(DEAL_STAGES) });
  for (const { id, name } of DEFAULT_ROLES) {
    await prisma.teamRole.updateMany({ where: { id }, data: { name } });
  }
}
const namesOf = (rows: { name: string }[]) => rows.map(({ name }) => name);
const inOrder = { orderBy: { position: "asc" } } as const;

/**
 * Makes the owner on the first page, as someone who reads it in `language`. Of a copy: the
 * code of the real one is said once, and onboarding.test.ts listens for it.
 */
async function setUp(language?: "en" | "id"): Promise<TUser> {
  const copy = "../../src/modules/auth/setup?in-a-language";
  const Setup: typeof import("$modules/auth/setup") = await import(copy);
  const warn = spyOn(log, "warn").mockImplementation(() => {});
  env.SETUP_CODE = "Warung-Maya-2026";
  try {
    await Setup.status();
    const made = await Setup.createOwner({
      code: "warungmaya2026",
      fullName: "Maya",
      email: "maya@shop.test",
      password: PASSWORD,
      language,
    });
    if (!made.ok) throw new Error(made.message);
    return made.data;
  } finally {
    delete env.SETUP_CODE;
    warn.mockRestore();
  }
}

describe("a new install", () => {
  beforeEach(freshNames);

  test("starts in the language of its owner, but for what was renamed", async () => {
    await prisma.crmDealStage.update({
      where: { id: "DEAL_OFFER" },
      data: { name: "Quoted" },
    });
    expect((await setUp("id")).language).toBe("id");
    expect(namesOf(await prisma.crmStage.findMany(inOrder))).toEqual([
      "Prospek baru",
      "Sedang dihubungi",
      "Menang",
    ]);
    expect(namesOf(await prisma.crmDealStage.findMany(inOrder))).toEqual([
      "Baru",
      "Dibicarakan",
      "Quoted",
      "Sepakat",
    ]);
    // Every role that comes with it is one it knows.
    expect(
      namesOf(await prisma.teamRole.findMany({ orderBy: { id: "asc" } }))
    ).toEqual([
      "Admin",
      "Agen",
      "Manajer",
      "Marketing",
      "Owner",
      "Pelatih AI",
      "Pengamat",
    ]);
  });

  test("stays in English for whoever reads that, or did not say", async () => {
    expect((await setUp()).language).toBeNull();
    expect(namesOf(await prisma.crmDealStage.findMany(inOrder))).toEqual(
      DEAL_STAGES.map(([, name]) => name)
    );
  });
});

describe("what someone reads the app in", () => {
  let owner: ReturnType<typeof as>;
  beforeEach(async () => {
    await addPerson("OWNER", "maya@shop.test");
    owner = (await signIn("maya@shop.test")).call;
  });

  test("is theirs wherever they sign in, until they take it back", async () => {
    const mine = async () =>
      (await owner<{ user: TUser }>("GET", auth.session)).content.user.language;
    expect(await mine()).toBeNull();
    expect(
      (await owner<TUser>("PATCH", auth.me, { language: "id" })).content
        .language
    ).toBe("id");
    expect(await mine()).toBe("id");
    expect((await owner("PATCH", auth.me, { language: "xx" })).status).toBe(
      400
    );
    await owner("PATCH", auth.me, { language: null });
    expect(await mine()).toBeNull();
  });

  test("the owner says what it is for the others", async () => {
    const { root } = apiUrl.appearance;
    expect((await as()<TAppearance>("GET", root)).content.language).toBeNull();
    await owner("PUT", root, { language: "id" });
    expect((await as()<TAppearance>("GET", root)).content.language).toBe("id");
  });

  test("the sample shop is in it as well", async () => {
    await owner("PATCH", auth.me, { language: "id" });
    expect((await owner("POST", onboarding.sample)).status).toBe(201);
    const english = /\b(the|you|your|with|sample|shirts?|days|please|thank)\b/i;
    const said = [
      ...(await prisma.crmMessage.findMany()).flatMap((one) => [
        one.content,
        one.deliveryError,
        JSON.stringify(one.aiSources),
      ]),
      ...(await prisma.crmDeal.findMany()).map(({ name }) => name),
      ...(await prisma.crmTask.findMany()).map(({ title }) => title),
      ...(await prisma.crmNote.findMany()).map(({ text }) => text),
      ...(await prisma.crmChannel.findMany()).map(({ name }) => name),
      ...(await prisma.crmSnippet.findMany()).flatMap((one) => [
        one.title,
        one.content,
      ]),
      ...(await prisma.crmKnowledgeDocument.findMany()).flatMap((one) => [
        one.question,
        one.content,
      ]),
      ...(await prisma.crmConversation.findMany()).map(
        ({ escalationReason }) => escalationReason
      ),
    ];
    expect(said.length).toBeGreaterThan(40);
    expect(said.filter((text) => text && english.test(text))).toEqual([]);
  });

  test("and so are the emails they get", async () => {
    const server = fakeMailServer();
    try {
      await owner("PUT", connections.byId("email"), {
        values: { host: "127.0.0.1", port: server.port, from: "a@senja.test" },
      });
      const reset = async (mails: number) => {
        await as()("POST", auth.forgotPassword, { email: "maya@shop.test" });
        for (let i = 0; i < 100 && server.mails.length < mails; i++)
          await Bun.sleep(20);
        return server.mails[mails - 1];
      };
      expect(await reset(2)).toContain("Reset your Palaloe password");
      // On their own browser, for whoever has not chosen anywhere else.
      await as(undefined, { "accept-language": "id-ID,id;q=0.9" })(
        "POST",
        auth.forgotPassword,
        { email: "maya@shop.test" }
      );
      for (let i = 0; i < 100 && server.mails.length < 3; i++)
        await Bun.sleep(20);
      expect(server.mails[2]).toContain("Atur ulang kata sandi Palaloe");
      // The install's comes before that.
      await owner("PUT", apiUrl.appearance.root, { language: "id" });
      expect(await reset(4)).toContain("Atur ulang kata sandi Palaloe");
      await owner("PATCH", auth.me, { language: "en" });
      expect(await reset(5)).toContain("Reset your Palaloe password");
    } finally {
      server.stop();
    }
  });
});
