import "dotenv/config";

import type { TCrmMessageSource } from "@palaloe/contracts";
import { ulid } from "ulid";
import type { Prisma } from "$generated/prisma/client/client";
import * as Team from "$modules/team/service";
import { prisma } from "$pkg/prisma";

/**
 * Fills an empty database with a made-up shop, so there is something to look
 * at before a real channel is connected: `bun run db:demo`. Refuses to touch
 * a database that already has chats. Nothing here is sent anywhere.
 */

const EMAIL = "owner@palaloe.test";
const PASSWORD = "palaloe-demo";

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

type TLine = {
  from: "customer" | "ai" | "team";
  text: string;
  /** Minutes ago. */
  at: number;
  sources?: TCrmMessageSource[];
  failed?: string;
};

type TChat = {
  channel: "whatsapp" | "instagram" | "shopee" | "tiktok";
  name: string;
  handle: string;
  status: "AI_HANDLED" | "ESCALATED" | "AGENT_HANDLED" | "RESOLVED";
  mine?: boolean;
  unread?: number;
  escalation?: string;
  tags?: string[];
  lines: TLine[];
};

async function main() {
  if ((await prisma.crmConversation.count()) > 0) {
    throw new Error("This database already has chats: demo data needs its own");
  }

  let owner = await prisma.user.findFirst({ where: { role: "OWNER" } });
  const isNewOwner = !owner;
  if (!owner) {
    const added = await Team.add({
      fullName: "Maya Putri",
      email: EMAIL,
      role: "OWNER",
      password: PASSWORD,
    });
    if (!added.ok) throw new Error(added.message);
    owner = await prisma.user.findUniqueOrThrow({
      where: { id: added.data.id },
    });
  }

  const agent = await prisma.crmAiAgent.create({
    data: {
      id: ulid(),
      name: "Shop assistant",
      agentType: "SUPPORT",
      systemPrompt:
        "You answer customers of a small clothing shop. Be brief, warm and exact.",
      createdById: owner.id,
    },
  });

  const channel = async (
    data: Omit<Prisma.CrmChannelUncheckedCreateInput, "id">
  ) => (await prisma.crmChannel.create({ data: { id: ulid(), ...data } })).id;
  const channels = {
    whatsapp: await channel({
      type: "WHATSAPP",
      name: "WhatsApp (demo)",
      phone: "6281200000000",
      externalChannelId: "demo:whatsapp",
      chatbotEnabled: true,
      agentConfigId: agent.id,
    }),
    instagram: await channel({
      type: "INSTAGRAM",
      name: "@demo.shop",
      instagramUsername: "demo.shop",
      externalChannelId: "demo:instagram",
      chatbotEnabled: true,
      agentConfigId: agent.id,
    }),
    shopee: await channel({
      type: "SHOPEE",
      name: "Demo Shop (Shopee)",
      externalChannelId: "demo:shopee",
    }),
    tiktok: await channel({
      type: "TIKTOK_SHOP",
      name: "Demo Shop (Tokopedia & Shop)",
      externalChannelId: "demo:tiktok",
    }),
  };
  const platforms = {
    whatsapp: "WHATSAPP",
    instagram: "INSTAGRAM",
    shopee: "SHOPEE",
    tiktok: "TIKTOK_SHOP",
  } as const;

  const faq = async (question: string, content: string) => {
    const { id } = await prisma.crmKnowledgeDocument.create({
      data: {
        id: ulid(),
        type: "FAQ",
        title: question,
        question,
        content,
        charLength: content.length,
        createdById: owner.id,
      },
    });
    return {
      type: "knowledge" as const,
      documentId: id,
      kind: "FAQ" as const,
      title: question,
    };
  };
  const shipping = await faq(
    "How long does delivery take?",
    "Orders paid before 2 pm ship the same day. Delivery takes 2 to 3 days in Java and 4 to 6 days elsewhere."
  );
  const exchange = await faq(
    "Can I exchange a size?",
    "Yes, within 7 days of delivery, unworn and with its tags. The customer pays the return shipping."
  );

  const chats: TChat[] = [
    {
      channel: "whatsapp",
      name: "Sari Wulandari",
      handle: "6281211110001",
      status: "ESCALATED",
      unread: 2,
      escalation:
        "The customer received the wrong colour and wants an exchange",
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
          sources: [{ ...exchange, score: 0.71 }],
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
        {
          from: "customer",
          at: 14,
          text: "how long is shipping to Makassar?",
        },
        {
          from: "ai",
          at: 14,
          text: "Hi Raka! To Makassar it takes 4 to 6 days. Orders paid before 2 pm ship the same day.",
          sources: [{ ...shipping, score: 0.83 }],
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
      handle: "6281211110002",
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
      handle: "6281211110003",
      status: "RESOLVED",
      mine: true,
      lines: [
        { from: "customer", at: 1500, text: "Is my payment confirmed?" },
        { from: "team", at: 1490, text: "It is, thank you Bagus!" },
        { from: "customer", at: 1488, text: "👍" },
      ],
    },
  ];

  for (const chat of chats) {
    const platform = platforms[chat.channel];
    const last = Math.min(...chat.lines.map((line) => line.at));
    const inbound = chat.lines.filter((line) => line.from === "customer");
    const lastInbound = Math.min(...inbound.map((line) => line.at));
    const contactId = ulid();
    await prisma.crmContact.create({
      data: {
        id: contactId,
        name: chat.name,
        category: platform,
        label: "IN_CONTACT",
        tags: chat.tags ?? [],
        noWhatsapp: platform === "WHATSAPP" ? chat.handle : null,
        instagramUsername: platform === "INSTAGRAM" ? chat.handle : null,
        marketplaceUsername:
          platform === "SHOPEE" || platform === "TIKTOK_SHOP"
            ? chat.handle
            : null,
        lastUpdated: minutesAgo(last),
      },
    });
    const conversationId = ulid();
    await prisma.crmConversation.create({
      data: {
        id: conversationId,
        platform,
        externalId: chat.handle,
        contactId,
        channelId: channels[chat.channel],
        status: chat.status,
        assignedTo: chat.mine ? owner.id : null,
        escalationReason: chat.escalation ?? null,
        escalatedAt: chat.escalation ? minutesAgo(44) : null,
        unreadCount: chat.unread ?? 0,
        lastMessageAt: minutesAgo(last),
        lastInboundAt: minutesAgo(lastInbound),
      },
    });
    for (const line of chat.lines) {
      const messageId = ulid();
      if (chat.escalation && line.from === "ai") {
        await prisma.crmConversation.update({
          where: { id: conversationId },
          data: { escalationMessageId: messageId },
        });
      }
      await prisma.crmMessage.create({
        data: {
          id: messageId,
          conversationId,
          sender: { customer: "USER", ai: "AI", team: "AGENT" }[
            line.from
          ] as "USER",
          senderUserId: line.from === "team" ? owner.id : null,
          content: line.text,
          deliveryStatus:
            line.from === "customer" ? null : line.failed ? "FAILED" : "READ",
          deliveryError: line.failed ?? null,
          ...(line.sources ? { aiSources: line.sources } : {}),
          createdAt: minutesAgo(line.at),
        },
      });
    }
  }

  await prisma.crmSnippet.createMany({
    data: [
      {
        id: ulid(),
        title: "Opening hours",
        shortcut: "hours",
        content: "We're open Monday to Saturday, 9 am to 6 pm.",
        createdById: owner.id,
      },
      {
        id: ulid(),
        title: "Exchange steps",
        shortcut: "exchange",
        content:
          "To exchange an item, send it back unworn with its tags within 7 days. We ship the new one the day it arrives.",
        createdById: owner.id,
      },
    ],
  });

  console.log(`Added ${chats.length} sample chats.`);
  if (isNewOwner) console.log(`Sign in with ${EMAIL} / ${PASSWORD}`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
