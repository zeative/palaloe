import { beforeEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import {
  AUTOMATION_TRIGGERS,
  apiUrl,
  type TActionType,
  type TAutomation,
  type TAutomationAction,
  type TAutomationCondition,
  type TAutomationTrigger,
  type TConditionField,
  TRIGGER_TAKES,
} from "@palaloe/contracts";
import * as Connections from "$modules/connections/service";
import * as Automations from "$modules/crm/automation.engine";
import { typingTime } from "$modules/crm/reply";
import { prisma } from "$pkg/prisma";
import { stubFetch } from "../stub-fetch";
import {
  addPerson,
  app,
  type as,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

/** Every trigger, with everything it can do and everything it can ask. */

useDatabase();
typingTime.scale = 0;
const { crm } = apiUrl;
const SARI = "6281234567890";
const BOSSES = ["6281234567898", "6281234567899"];
const INSTAGRAM = "4001";
const SARI_THERE = "9001";

let owner: ReturnType<typeof as>;
let ownerId: string;
let sari: { contactId: string; channelId: string; id: string };
let bosses: { contactId: string; channelId: string }[];
let dealId: string;
/** What went out, and to whom; "comment" under one. */
let out: { to: string; text: string }[];

const chatOf = (where: object) =>
  prisma.crmConversation.findFirstOrThrow({ where: { contact: where } });

beforeEach(async () => {
  ownerId = (await addPerson("OWNER", "maya@shop.test")).id;
  owner = (await signIn("maya@shop.test")).call;
  await prisma.crmStage.createMany({
    data: ["new", "lost", "after"].map((id, position) => ({
      id,
      name: id,
      colour: "blue",
      position,
    })),
  });
  await prisma.crmDealStage.createMany({
    data: ["offer", "agreed"].map((id, position) => ({
      id,
      name: id,
      colour: "blue",
      position,
    })),
  });
  await Connections.keep(`instagram:${INSTAGRAM}`, {
    keys: {
      accountId: INSTAGRAM,
      accessToken: "token",
      username: "kopisenja",
      appSecret: "secret",
    },
    name: "@kopisenja",
  });
  await Connections.apply();
  out = [];
  let n = 0;
  stubFetch(({ url, body }) => {
    if (url.pathname.endsWith("/messages")) {
      const { to, recipient, text, message } = body as {
        to?: string;
        recipient?: { id?: string; comment_id?: string };
        text?: { body: string };
        message?: { text: string };
      };
      const words = text?.body ?? message?.text;
      if (words) {
        const whom = to ?? recipient?.id ?? recipient?.comment_id ?? "?";
        out.push({ to: whom, text: words });
      }
      return to
        ? { messages: [{ id: `wamid.out.${++n}` }] }
        : { recipient_id: SARI_THERE, message_id: `mid.out.${++n}` };
    }
    if (url.pathname.endsWith("/replies")) {
      out.push({ to: "comment", text: (body as { message: string }).message });
      return { id: "1" };
    }
    return { success: true, name: "Sari", username: "sari.w" };
  });
  for (const from of BOSSES) await receiveWhatsapp({ from, text: "Hi" });
  bosses = await Promise.all(
    BOSSES.map((noWhatsapp) => chatOf({ noWhatsapp }))
  );
});

/** Sari is here already, at the first stage, with a tag and a deal. */
async function known() {
  await receiveWhatsapp({ from: SARI, text: "Hi", name: "Sari" });
  sari = await chatOf({ noWhatsapp: SARI });
  await prisma.crmContact.update({
    where: { id: sari.contactId },
    data: { stageId: "new", tags: ["old"] },
  });
}
const withDeal = async () => {
  await known();
  dealId = (
    await owner<{ id: string }>("POST", crm.deals, {
      name: "Kos",
      contactId: sari.contactId,
      stageId: "offer",
    })
  ).content.id;
};

const comments = async () => {
  const body = JSON.stringify({
    object: "instagram",
    entry: [
      {
        id: INSTAGRAM,
        changes: [
          {
            field: "comments",
            value: {
              from: { id: SARI_THERE, username: "sari.w" },
              comment_id: "c1",
              media: { id: "7" },
              text: "harga dong",
            },
          },
        ],
      },
    ],
  });
  const signature = createHmac("sha256", "secret").update(body).digest("hex");
  await app.request(crm.metaWebhook, {
    method: "POST",
    headers: { "X-Hub-Signature-256": `sha256=${signature}` },
    body,
  });
};
const contact = (data: object) =>
  owner("PUT", crm.contactById(sari.contactId), data);
const deal = (data: object) => owner("PUT", crm.dealById(dealId), data);

/** What is there before, and how it happens. */
const HAPPENS: Record<
  TAutomationTrigger,
  { first: () => Promise<unknown>; happen: () => Promise<unknown> }
> = {
  comment: { first: async () => undefined, happen: comments },
  "first-message": {
    first: async () => undefined,
    happen: () =>
      receiveWhatsapp({ from: SARI, text: "harga dong", name: "Sari" }),
  },
  message: {
    first: known,
    happen: () => receiveWhatsapp({ from: SARI, text: "harga dong" }),
  },
  "missed-call": {
    first: known,
    happen: () => Automations.onMissedCall(sari),
  },
  stage: { first: known, happen: () => contact({ stageId: "lost" }) },
  tag: { first: known, happen: () => contact({ tags: ["old", "vip"] }) },
  "deal-stage": { first: withDeal, happen: () => deal({ stageId: "agreed" }) },
  "deal-won": { first: withDeal, happen: () => deal({ status: "won" }) },
  "deal-lost": { first: withDeal, happen: () => deal({ status: "lost" }) },
};
const isNew = (trigger: TAutomationTrigger) =>
  trigger === "comment" || trigger === "first-message";
const who = (trigger: TAutomationTrigger) =>
  trigger === "comment" ? { instagramId: SARI_THERE } : { noWhatsapp: SARI };

const save = async (
  trigger: TAutomationTrigger,
  actions: TAutomationAction[],
  conditions: TAutomationCondition[] = []
) => {
  const made = await owner<TAutomation>("POST", crm.automations, {
    trigger,
    conditions,
    actions,
  });
  expect(made.status).toBe(201);
};
const settled = async (isSo: (one: TAutomation) => boolean) => {
  let one: TAutomation | undefined;
  for (let i = 0; i < 60; i++) {
    [one] = (await owner<TAutomation[]>("GET", crm.automations)).content;
    if (one && isSo(one)) break;
    await Bun.sleep(25);
  }
  return one as TAutomation;
};

const does = (type: TActionType): TAutomationAction => {
  switch (type) {
    case "message":
    case "comment":
      return { type, text: "Halo {name}" };
    case "notify":
      return {
        type,
        to: bosses.map(({ contactId, channelId }) => ({
          contactId,
          channelId,
        })),
        text: "{full name} Lost Bro",
      };
    case "stage":
      return { type, stageId: "after" };
    case "tag":
      return { type, tags: ["given"] };
    case "untag":
      return { type, tags: ["old"] };
    case "assign":
      return { type, userId: ownerId };
    case "hand":
      return { type, to: "TEAM" };
    case "deal":
      return { type, stageId: "offer" };
    case "task":
      return { type, title: "Telepon {name}", days: 1, userId: null };
  }
};
/** Whether it is done, where it can be seen. */
const isDone = async (type: TActionType, trigger: TAutomationTrigger) => {
  const where = who(trigger);
  const them = await prisma.crmContact.findFirst({ where });
  const chat = await prisma.crmConversation.findFirst({
    where: { contact: where },
  });
  switch (type) {
    case "message":
      return out.some(
        ({ to, text }) =>
          !BOSSES.includes(to.replace("+", "")) && /^Halo/.test(text)
      );
    case "comment":
      return out.some(({ to }) => to === "comment");
    case "notify":
      return BOSSES.every((boss) =>
        out.some(({ to, text }) => to === `+${boss}` && /Lost Bro$/.test(text))
      );
    case "stage":
      return them?.stageId === "after";
    case "tag":
      return them?.tags.includes("given");
    case "untag":
      return them?.tags.includes("old") === false;
    case "assign":
      return chat?.assignedTo === ownerId;
    case "hand":
      return chat?.status === "AGENT_HANDLED";
    case "deal":
      return (
        (await prisma.crmDeal.count({ where: { contactId: them?.id } })) === 1
      );
    case "task":
      return (
        (await prisma.crmTask.count({ where: { contactId: them?.id } })) === 1
      );
  }
};

describe.each([...AUTOMATION_TRIGGERS])("%s", (trigger) => {
  const { first, happen } = HAPPENS[trigger];
  // Whoever is new has no tag to lose, and a new chat is with the team.
  const actions = TRIGGER_TAKES[trigger].actions.filter(
    (type) => !(isNew(trigger) && ["untag", "hand"].includes(type))
  );

  test(`does all of it: ${actions.join(", ")}`, async () => {
    await first();
    await save(trigger, actions.map(does));
    if (actions.includes("hand")) {
      await prisma.crmConversation.update({
        where: { id: sari.id },
        data: { status: "AI_HANDLED" },
      });
    }
    await happen();
    const one = await settled(({ runs }) => runs > 0);
    expect(one).toMatchObject({ runs: 1, problem: null });
    const done = await Promise.all(
      actions.map(async (type) => [type, await isDone(type, trigger)])
    );
    expect(done).toEqual(actions.map((type) => [type, true]));
  });

  const fields = TRIGGER_TAKES[trigger].conditions.filter(
    (field) =>
      // Whoever is new has none of these, and it is WhatsApp that knows no follows.
      !(isNew(trigger) && ["stage", "tag"].includes(field)) &&
      field !== "follows"
  );
  test(`asks for all of it: ${fields.join(", ")}`, async () => {
    await first();
    const account = (
      await prisma.crmChannel.findFirstOrThrow({
        where: { type: trigger === "comment" ? "INSTAGRAM" : "WHATSAPP" },
      })
    ).id;
    const values: Partial<Record<TConditionField, unknown[]>> = {
      words: ["harga"],
      post: [{ channelId: account, id: "7" }],
      account: [account],
      stage: [trigger === "stage" ? "lost" : "new"],
      tag: [trigger === "tag" ? "vip" : "old"],
      "deal-stage": ["agreed"],
    };
    const day = { from: "00:00", to: "23:59", days: [0, 1, 2, 3, 4, 5, 6] };
    const condition = (field: TConditionField, is: boolean) =>
      (field === "hours"
        ? { field, is, ...day, zone: "Asia/Jakarta" }
        : { field, is, values: values[field] }) as TAutomationCondition;
    // Each one, turned around, stays out of it.
    for (const field of fields) {
      await save(
        trigger,
        [{ type: "tag", tags: [`not ${field}`] }],
        [condition(field, false)]
      );
    }
    await save(
      trigger,
      [{ type: "tag", tags: ["right"] }],
      fields.map((field) => condition(field, true))
    );
    await happen();
    const tags = async () =>
      (await prisma.crmContact.findFirst({ where: who(trigger) }))?.tags ?? [];
    for (let i = 0; i < 80 && !(await tags()).includes("right"); i++) {
      await Bun.sleep(25);
    }
    const given = (await tags()).filter((tag) => !["old", "vip"].includes(tag));
    expect(given).toEqual(["right"]);
  });
});

test("moved to Lost: a tag's automation is quiet, a stage's tells both", async () => {
  await known();
  const conditions: TAutomationCondition[] = [
    { field: "account", is: true, values: [sari.channelId] },
    { field: "stage", is: true, values: ["lost"] },
  ];
  await save("tag", [does("notify")], conditions);
  await contact({ stageId: "lost" });
  await Bun.sleep(200);
  expect(out).toHaveLength(0);

  await contact({ stageId: "new" });
  await save("stage", [does("notify")], conditions);
  await contact({ stageId: "lost" });
  await settled(({ runs }) => runs > 0);
  for (let i = 0; i < 60 && out.length < 2; i++) await Bun.sleep(25);
  expect(out).toEqual(
    BOSSES.map((boss) => ({ to: `+${boss}`, text: "Sari Lost Bro" }))
  );
});
