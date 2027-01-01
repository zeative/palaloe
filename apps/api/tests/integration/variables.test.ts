import { beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  type TAutomation,
  type TDeal,
  type TOwnVariable,
} from "@palaloe/contracts";
import { typingTime } from "$modules/crm/reply";
import { prisma } from "$pkg/prisma";
import { stubFetch } from "../stub-fetch";
import {
  addPerson,
  type as,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

/** What stands in braces in what is sent by itself, and telling someone else of it. */

useDatabase();
typingTime.scale = 0;
const { crm } = apiUrl;
const SARI = "6281234567890";
const BOSS = "6281234567899";
let owner: ReturnType<typeof as>;
let sari: { id: string; channelId: string };
let boss: { id: string; channelId: string };

beforeEach(async () => {
  await addPerson("OWNER", "maya@shop.test");
  owner = (await signIn("maya@shop.test")).call;
  await owner("POST", crm.dealStages, { name: "Offer", colour: "blue" });
  await receiveWhatsapp({ from: SARI, text: "Hi", name: "Sari Wulandari" });
  await receiveWhatsapp({ from: BOSS, text: "Hi", name: "Pak Bos" });
  const person = async (noWhatsapp: string) => {
    const chat = await prisma.crmConversation.findFirstOrThrow({
      where: { contact: { noWhatsapp } },
    });
    return { id: chat.contactId, channelId: chat.channelId };
  };
  sari = await person(SARI);
  boss = await person(BOSS);
});

const sent = () => {
  const texts: { to: string; text: string }[] = [];
  let n = 0;
  stubFetch(({ url, body }) => {
    const { to, text } = body as { to?: string; text?: { body: string } };
    if (url.pathname.endsWith("/messages") && text) {
      texts.push({ to: to as string, text: text.body });
    }
    return { messages: [{ id: `wamid.out.${++n}` }] };
  });
  return texts;
};
const until = async (isSo: () => boolean) => {
  for (let i = 0; i < 100 && !isSo(); i++) await Bun.sleep(30);
};
const deal = async (data: object) =>
  (await owner<TDeal>("POST", crm.deals, data)).content;
const won = (id: string) => owner("PUT", crm.dealById(id), { status: "won" });

describe("the shop's own words", () => {
  test("are kept in their order, and told apart", async () => {
    const variables = [
      { name: "Rekening", text: "BCA 123 a.n. {shop}" },
      { name: "alamat", text: "Jl. Solo 1" },
    ];
    const put = (list: object[]) =>
      owner<TOwnVariable[]>("PUT", crm.variables, { variables: list });
    expect((await put(variables)).content).toEqual(variables);
    const { content } = await owner<TOwnVariable[]>("GET", crm.variables);
    expect(content).toEqual(variables);
    const twice = await put([...variables, { name: "ALAMAT", text: "x" }]);
    expect(twice.status).toBe(400);
    expect((await put([])).content).toEqual([]);
    await addPerson("VIEWER", "v@shop.test");
    const { call } = await signIn("v@shop.test");
    expect((await call("GET", crm.variables)).status).toBe(200);
    expect((await call("PUT", crm.variables, { variables })).status).toBe(403);
  });
});

describe("telling someone", () => {
  const tell = (to: object[], text: string) =>
    owner<TAutomation>("POST", crm.automations, {
      trigger: "deal-won",
      conditions: [],
      actions: [{ type: "notify", to, text }],
    });

  test("of a deal: in their own chat, with what it is about", async () => {
    await owner("PUT", crm.variables, {
      variables: [{ name: "grup", text: "Tim {shop}" }],
    });
    const field = await owner<{ id: string }>("POST", crm.fields, {
      subject: "contact",
      name: "Kota",
      kind: "text",
    });
    await owner("PUT", crm.contactById(sari.id), {
      fields: { [field.content.id]: "Solo" },
    });
    const made = await tell(
      [{ contactId: boss.id, channelId: boss.channelId }],
      "{grup}: {full_name} ({phone}, {kota}) deal {deal} {deal_amount}{email}"
    );
    expect(made.status).toBe(201);
    expect(made.content.people).toMatchObject([
      { id: boss.id, name: "Pak Bos" },
    ]);
    const texts = sent();
    const { id } = await deal({
      name: "Kos 20 kamar",
      amount: 1_500_000,
      contactId: sari.id,
    });
    await won(id);
    await until(() => texts.length > 0);
    expect(texts).toHaveLength(1);
    expect(texts[0]?.to).toBe(`+${BOSS}`);
    expect(texts[0]?.text).toBe(
      "Tim Palaloe: Sari Wulandari (+62 812-3456-7890, Solo) deal Kos 20 kamar Rp 1,500,000"
    );
    const chat = await prisma.crmMessage.findFirstOrThrow({
      where: { conversation: { contactId: boss.id }, sender: "AGENT" },
    });
    expect(chat).toMatchObject({ isAutomatic: true, deliveryStatus: "SENT" });
  });

  test("works for a deal with nobody, and says why when it did not", async () => {
    await tell(
      [{ contactId: boss.id, channelId: boss.channelId }],
      "Deal {deal} beres{name}"
    );
    const texts = sent();
    await won((await deal({ name: "Tanpa kontak" })).id);
    await until(() => texts.length > 0);
    expect(texts.map(({ text }) => text)).toEqual(["Deal Tanpa kontak beres"]);
    // A day later WhatsApp takes no plain text any more.
    await prisma.crmConversation.updateMany({
      data: { lastInboundAt: new Date(Date.now() - 48 * 3_600_000) },
    });
    await won((await deal({ name: "Telat" })).id);
    let problem: string | null = null;
    for (let i = 0; i < 100 && !problem; i++) {
      await Bun.sleep(30);
      const [one] = (await owner<TAutomation[]>("GET", crm.automations))
        .content;
      problem = one?.problem ?? null;
    }
    expect(problem).toContain("24");
    expect(texts).toHaveLength(1);
  });

  test("needs someone who is there", async () => {
    const gone = await tell(
      [{ contactId: "gone", channelId: boss.channelId }],
      "Hi"
    );
    expect(gone.status).toBe(422);
    expect((await tell([], "Hi")).status).toBe(400);
  });
});
