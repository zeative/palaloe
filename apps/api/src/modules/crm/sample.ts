import { dmsOf, oneChat, type TCrmMessageSource } from "@palaloe/contracts";
import type { Prisma } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import { languageOf } from "$pkg/install";
import { prisma } from "$pkg/prisma";
import * as KnowledgeIndexer from "./knowledge.indexer";
import { SAMPLE_PREFIX, sampleId } from "./sample-id";
import { sampleIn } from "./sample-words";

/**
 * A made-up clothing shop, to look around in before a real channel is
 * connected. Its rows are told apart by their ids, which is all it takes to
 * remove every one of them, to act out its replies instead of sending them,
 * and to keep its contacts and its answers away from real customers.
 */

const MINUTE = 60_000;

type TLine = {
  from: "customer" | "ai" | "team";
  text: string;
  /** Minutes ago. */
  at: number;
  sources?: TCrmMessageSource[];
  failed?: string;
};

type TChat = {
  channel: keyof typeof PLATFORM;
  name: string;
  handle: string;
  status: "AI_HANDLED" | "ESCALATED" | "AGENT_HANDLED" | "RESOLVED";
  mine?: boolean;
  unread?: number;
  escalation?: string;
  tags?: string[];
  lines: TLine[];
};

const PLATFORM = {
  whatsapp: "WHATSAPP",
  instagram: "INSTAGRAM",
  shopee: "SHOPEE",
  tiktok: "TIKTOK_SHOP",
} as const;
const SENDER = { customer: "USER", ai: "AI", team: "AGENT" } as const;

type TFaq = { id: string; question: string; answer: string };
const faq = (question: string, answer: string): TFaq => ({
  id: sampleId(),
  question,
  answer,
});
const source = ({ id, question }: TFaq, score: number): TCrmMessageSource => ({
  type: "knowledge",
  documentId: id,
  kind: "FAQ",
  title: question,
  score,
});

/**
 * The phone numbers are 555-01xx ones, which are set aside for fiction: they
 * will never be a person's, whatever happens to these rows.
 */
const chatsOf = (shipping: TFaq, exchange: TFaq): TChat[] => [
  {
    channel: "whatsapp",
    name: "Sari Wulandari",
    handle: "12025550101",
    status: "ESCALATED",
    unread: 2,
    escalation: "The customer received the wrong colour and wants an exchange",
    tags: ["repeat buyer"],
    lines: [
      { from: "customer", at: 46, text: "Hi, my order arrived today" },
      {
        from: "customer",
        at: 45,
        text: "but I got the navy one, I ordered olive 😕",
      },
      {
        from: "ai",
        at: 44,
        text: "I'm sorry about that, Sari! Wrong items can be exchanged within 7 days. I'm passing you to our team so they can arrange it with you.",
        sources: [source(exchange, 0.71)],
      },
      {
        from: "customer",
        at: 9,
        text: "Ok thank you. Do I send it back first?",
      },
      { from: "customer", at: 8, text: "I need it before Saturday" },
    ],
  },
  {
    channel: "instagram",
    name: "Raka Pradana",
    handle: "raka.prdn",
    status: "AI_HANDLED",
    lines: [
      { from: "customer", at: 14, text: "how long is shipping to Makassar?" },
      {
        from: "ai",
        at: 14,
        text: "Hi Raka! To Makassar it takes 4 to 6 days. Orders paid before 2 pm ship the same day.",
        sources: [source(shipping, 0.83)],
      },
      { from: "customer", at: 12, text: "nice, thanks!" },
      { from: "ai", at: 12, text: "You're welcome! 😊" },
    ],
  },
  {
    channel: "shopee",
    name: "dewi_lestari88",
    handle: "dewi_lestari88",
    status: "AGENT_HANDLED",
    unread: 1,
    lines: [
      {
        from: "customer",
        at: 22,
        text: "Is the linen shirt true to size? I'm usually an M",
      },
    ],
  },
  {
    channel: "whatsapp",
    name: "Andi Saputra",
    handle: "12025550102",
    status: "AGENT_HANDLED",
    mine: true,
    lines: [
      { from: "customer", at: 95, text: "Can I pick up at the store?" },
      {
        from: "team",
        at: 90,
        text: "Hi Andi, yes! It's ready from 10 am tomorrow.",
      },
      {
        from: "customer",
        at: 71,
        text: "Great, can my brother pick it up for me?",
      },
      {
        from: "team",
        at: 70,
        text: "Of course. Ask him to bring the order number.",
      },
    ],
  },
  {
    channel: "tiktok",
    name: "Nadia K.",
    handle: "nadia.k",
    status: "AGENT_HANDLED",
    lines: [
      { from: "customer", at: 180, text: "Do you restock the white one?" },
      {
        from: "team",
        at: 160,
        text: "Hi Nadia! Next week, we'll post it here first.",
        failed:
          "The message was refused: the buyer has not written for 48 hours",
      },
    ],
  },
  {
    channel: "whatsapp",
    name: "Bagus Hidayat",
    handle: "12025550103",
    status: "RESOLVED",
    mine: true,
    lines: [
      { from: "customer", at: 1500, text: "Is my payment confirmed?" },
      { from: "team", at: 1490, text: "It is, thank you Bagus!" },
      { from: "customer", at: 1488, text: "👍" },
    ],
  },
];

/**
 * What the shop knows of them beside the chats: an order in the making, one that is
 * won, and what there is left to do.
 */
function records(
  ownerId: string,
  contactOf: (name: string) => string,
  dealStages: string[],
  now: number
) {
  const HOUR = 60 * MINUTE;
  const after = (hours: number) => new Date(now + hours * HOUR);
  const andi = contactOf("Andi Saputra");
  const bagus = contactOf("Bagus Hidayat");
  const company = {
    id: sampleId(),
    name: "Hotel Senja (sample)",
    website: "senja.example",
    phone: "+1 202 555 0110",
    createdAt: after(-25),
  };
  // How far along each is, as far as the shop has stages for it.
  const at = (step: number) =>
    dealStages[Math.min(step, dealStages.length - 1)];
  const deal = (
    name: string,
    amount: number,
    contactId: string,
    more: Partial<Prisma.CrmDealCreateManyInput> = {}
  ) => ({
    id: sampleId(),
    name,
    amount,
    contactId,
    ownerId,
    stageId: at(0),
    stageAt: after(-20),
    createdAt: after(-20),
    ...more,
  });
  const uniforms = deal("40 linen shirts for the staff", 9_800_000, andi, {
    companyId: company.id,
    stageId: at(2),
  });
  const shirts = deal("6 batik shirts", 1_350_000, bagus, {
    status: "won",
    stageId: at(3),
    closedAt: after(-3),
  });
  const deals = [
    uniforms,
    shirts,
    deal("Linen shirt, M", 245_000, contactOf("dewi_lestari88"), {
      stageAt: after(-1),
      isAutomatic: true,
    }),
    deal("2 white dresses", 890_000, contactOf("Nadia K."), {
      stageId: at(1),
      stageAt: after(-2),
    }),
  ];
  const task = (
    title: string,
    hours: number,
    more: Partial<Prisma.CrmTaskCreateManyInput>
  ) => ({
    id: sampleId(),
    title,
    dueAt: after(hours),
    isAllDay: true,
    assignedTo: ownerId,
    createdBy: ownerId,
    // Nobody is reminded of what is made up.
    remindedAt: new Date(now),
    ...more,
  });
  const team = { by: "team", userId: ownerId };
  const then = ({ id, name, amount }: (typeof deals)[number]) => ({
    id,
    name,
    amount: Number(amount),
  });
  return {
    company,
    ofCompany: [andi],
    deals,
    tasks: [
      task("Send the olive one", 2, { contactId: contactOf("Sari Wulandari") }),
      task("Ask Andi about the offer", 24, {
        contactId: andi,
        dealId: uniforms.id,
      }),
      task("Tell Nadia the white one is back", 72, {
        contactId: contactOf("Nadia K."),
        dealId: deals[3]?.id,
      }),
    ],
    notes: [
      {
        id: sampleId(),
        text: "Buys for the hotel twice a year, before the high season. Easiest to reach after 4 pm.",
        contactId: andi,
        authorId: ownerId,
        createdAt: after(-18),
      },
    ],
    events: [
      ...deals.map((one) => ({
        id: sampleId(),
        ...(one.isAutomatic ? { by: "ai" } : team),
        at: one.createdAt as Date,
        contactId: one.contactId,
        dealId: one.id,
        what: { event: "deal-added", deal: then(one) },
      })),
      {
        id: sampleId(),
        ...team,
        at: after(-3),
        contactId: bagus,
        dealId: shirts.id,
        what: { event: "deal-won", deal: then(shirts) },
      },
    ],
  };
}

/** Everything the shop is made of, ready to insert. */
function shop(
  ownerId: string,
  stageId: string | null,
  dealStages: string[],
  now = Date.now()
) {
  const minutesAgo = (minutes: number) => new Date(now - minutes * MINUTE);
  const agent = {
    id: sampleId(),
    name: "Shop assistant (sample)",
    agentType: "SUPPORT",
    systemPrompt:
      "You answer customers of a small clothing shop. Be brief, warm and exact.",
    createdById: ownerId,
  } satisfies Prisma.CrmAiAgentCreateManyInput;

  const channel = (
    key: keyof typeof PLATFORM,
    data: Omit<
      Prisma.CrmChannelCreateManyInput,
      "id" | "type" | "externalChannelId"
    >
  ) => ({
    id: sampleId(),
    type: PLATFORM[key],
    externalChannelId: `${SAMPLE_PREFIX}${key}`,
    ...data,
  });
  const answered = { chatbotEnabled: true, agentConfigId: agent.id };
  const channels = {
    whatsapp: channel("whatsapp", { name: "WhatsApp (sample)", ...answered }),
    instagram: channel("instagram", {
      name: "Instagram (sample)",
      ...answered,
    }),
    shopee: channel("shopee", { name: "Shopee (sample)" }),
    tiktok: channel("tiktok", { name: "TikTok Shop (sample)" }),
  };

  const shipping = faq(
    "How long does delivery take?",
    "Orders paid before 2 pm ship the same day. Delivery takes 2 to 3 days in Java and 4 to 6 days elsewhere."
  );
  const exchange = faq(
    "Can I exchange a size?",
    "Yes, within 7 days of delivery, unworn and with its tags. The customer pays the return shipping."
  );

  const contacts: Prisma.CrmContactCreateManyInput[] = [];
  const conversations: Prisma.CrmConversationCreateManyInput[] = [];
  const messages: Prisma.CrmMessageCreateManyInput[] = [];
  for (const chat of chatsOf(shipping, exchange)) {
    const platform = PLATFORM[chat.channel];
    const isMarketplace = platform === "SHOPEE" || platform === "TIKTOK_SHOP";
    const latest = (lines: TLine[]) =>
      minutesAgo(Math.min(...lines.map((line) => line.at)));
    const contactId = sampleId();
    contacts.push({
      id: contactId,
      name: chat.name,
      category: platform,
      stageId,
      tags: chat.tags ?? [],
      noWhatsapp: platform === "WHATSAPP" ? chat.handle : null,
      instagramUsername: platform === "INSTAGRAM" ? chat.handle : null,
      marketplaceUsername: isMarketplace ? chat.handle : null,
      lastUpdated: latest(chat.lines),
    });

    const conversationId = sampleId();
    const lines = chat.lines.map((line) => ({ ...line, id: sampleId() }));
    const handedOver = chat.escalation
      ? lines.find((line) => line.from === "ai")
      : undefined;
    conversations.push({
      id: conversationId,
      platform,
      externalId: chat.handle,
      contactId,
      channelId: channels[chat.channel].id,
      within: [dmsOf(channels[chat.channel].id), oneChat(conversationId)],
      status: chat.status,
      assignedTo: chat.mine ? ownerId : null,
      escalationReason: chat.escalation ?? null,
      escalationMessageId: handedOver?.id ?? null,
      escalatedAt: handedOver ? minutesAgo(handedOver.at) : null,
      unreadCount: chat.unread ?? 0,
      lastMessageAt: latest(chat.lines),
      lastInboundAt: latest(
        chat.lines.filter((line) => line.from === "customer")
      ),
    });
    for (const [i, line] of lines.entries()) {
      messages.push({
        id: line.id,
        conversationId,
        sender: SENDER[line.from],
        senderUserId: line.from === "team" ? ownerId : null,
        content: line.text,
        deliveryStatus:
          line.from === "customer" ? null : line.failed ? "FAILED" : "READ",
        deliveryError: line.failed ?? null,
        ...(line.sources ? { aiSources: line.sources } : {}),
        // In the same minute, they still come one after the other.
        createdAt: new Date(minutesAgo(line.at).getTime() + i * 1000),
      });
    }
  }

  const contactOf = (name: string) =>
    contacts.find((contact) => contact.name === name)?.id as string;
  const more = records(ownerId, contactOf, dealStages, now);
  for (const contact of contacts) {
    contact.ownerId = more.ofCompany.includes(contact.id) ? ownerId : null;
    contact.companyId = contact.ownerId ? more.company.id : null;
    // They were here before anything happened with them.
    contact.createdAt = minutesAgo(26 * 60);
  }

  return {
    ...more,
    agent,
    channels: Object.values(channels),
    faqs: [shipping, exchange].map(({ id, question, answer }) => ({
      id,
      type: "FAQ" as const,
      title: question,
      question,
      content: answer,
      charLength: answer.length,
      createdById: ownerId,
    })),
    contacts,
    conversations,
    messages,
    snippets: [
      {
        id: sampleId(),
        title: "Opening hours",
        shortcut: "sample-hours",
        content: "We're open Monday to Saturday, 9 am to 6 pm.",
        createdById: ownerId,
      },
      {
        id: sampleId(),
        title: "Exchange steps",
        shortcut: "sample-exchange",
        content:
          "To exchange an item, send it back unworn with its tags within 7 days. We ship the new one the day it arrives.",
        createdById: ownerId,
      },
    ],
  };
}

const inSample = { id: { startsWith: SAMPLE_PREFIX } };

export async function status() {
  const [channel, chat] = await Promise.all([
    prisma.crmChannel.findFirst({ where: inSample, select: { id: true } }),
    prisma.crmConversation.findFirst({ select: { id: true } }),
  ]);
  return { loaded: channel !== null, available: !channel && !chat };
}

/**
 * Fills an inbox that has no chats. Nothing in it is sent anywhere. Answers
 * with the FAQs it added, for the caller to have indexed.
 */
export async function load(ownerId: string): Promise<Result<string[]>> {
  if (!(await status()).available) {
    return fail("Sample chats are only for an inbox without any chats", 409);
  }
  // Past the first stage: they have been spoken to.
  const [, next] = await prisma.crmStage.findMany({
    orderBy: { position: "asc" },
    take: 2,
  });
  const dealStages = await prisma.crmDealStage.findMany({
    orderBy: { position: "asc" },
  });
  const owner = await prisma.user.findUniqueOrThrow({
    where: { id: ownerId },
    select: { language: true },
  });
  const rows = sampleIn(
    shop(
      ownerId,
      next?.id ?? null,
      dealStages.map(({ id }) => id)
    ),
    await languageOf(owner)
  );
  await prisma.$transaction([
    prisma.crmAiAgent.create({ data: rows.agent }),
    prisma.crmChannel.createMany({ data: rows.channels }),
    prisma.crmKnowledgeDocument.createMany({ data: rows.faqs }),
    prisma.crmCompany.create({ data: rows.company }),
    prisma.crmContact.createMany({ data: rows.contacts }),
    prisma.crmDeal.createMany({ data: rows.deals }),
    prisma.crmTask.createMany({ data: rows.tasks }),
    prisma.crmNote.createMany({ data: rows.notes }),
    prisma.crmEvent.createMany({ data: rows.events }),
    prisma.crmConversation.createMany({ data: rows.conversations }),
    prisma.crmMessage.createMany({ data: rows.messages }),
    prisma.crmSnippet.createMany({ data: rows.snippets }),
  ]);
  return ok(rows.faqs.map(({ id }) => id));
}

/** Takes the shop out again, with whatever was done in it. */
export async function remove(): Promise<Result<null>> {
  await prisma.$transaction([
    // A deal outlives whoever it was with; not these. Its tasks and notes go along.
    prisma.crmDeal.deleteMany({
      where: { OR: [inSample, { contact: inSample }] },
    }),
    prisma.crmTask.deleteMany({ where: inSample }),
    prisma.crmCompany.deleteMany({ where: inSample }),
    // Chats, messages and guard logs go with their channel.
    prisma.crmChannel.deleteMany({ where: inSample }),
    prisma.crmContact.deleteMany({ where: inSample }),
    prisma.crmAiAgent.deleteMany({ where: inSample }),
    prisma.crmKnowledgeDocument.deleteMany({ where: inSample }),
    prisma.crmSnippet.deleteMany({ where: inSample }),
  ]);
  KnowledgeIndexer.invalidateIndex();
  return ok(null);
}
