import { beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  type TCrmConversation,
  type TCrmConversationCounts,
  type TCrmCustomerLink,
  type TCrmDraft,
  type TCrmMessage,
  type TPage,
} from "@palaloe/contracts";
import * as AiReply from "$modules/crm/ai-reply";
import * as KnowledgeIndexer from "$modules/crm/knowledge.indexer";
import { prisma } from "$pkg/prisma";
import { stubFetch, type TCall } from "../stub-fetch";
import { addPerson, receiveWhatsapp, signIn, useDatabase } from "./harness";

useDatabase();

const { crm } = apiUrl;
let call: Awaited<ReturnType<typeof signIn>>["call"];
let myId: string;

beforeEach(async () => {
  myId = (await addPerson("ADMIN", "budi@shop.test")).id;
  ({ call } = await signIn("budi@shop.test"));
});

const list = async (query = "") =>
  (await call<TPage<TCrmConversation>>("GET", `${crm.conversations}${query}`))
    .content.entries;
const counts = async () =>
  (await call<TCrmConversationCounts>("GET", crm.conversationCounts)).content;

/** An embedding that points one way for shipping and another for the rest. */
const embedding = (text: string) => {
  const vector = new Array(512).fill(0);
  vector[/shipping|deliver/i.test(text) ? 0 : 1] = 1;
  return vector;
};

/** Meta, OpenAI and the store, with the model's replies in order. */
function outside(...replies: unknown[]) {
  return stubFetch(({ url, body }) => {
    if (url.host === "graph.facebook.com") {
      return {
        messages: [{ id: `wamid.out.${Math.random()}` }],
        success: true,
      };
    }
    if (url.pathname.endsWith("/embeddings")) {
      const { input } = body as { input: string[] };
      return {
        data: input.map((text, index) => ({
          index,
          embedding: embedding(text),
        })),
      };
    }
    if (url.pathname.endsWith("/chat/completions")) {
      const message = replies.shift();
      if (!message) throw new Error("The model was asked once too often");
      return { choices: [{ message, finish_reason: "stop" }] };
    }
    if (url.pathname === "/api/customer") {
      return {
        matchedBy: ["phone"],
        customer: { id: "c1", name: "Sari" },
        orderCount: 1,
        paidTotal: { amount: 250_000, currency: "IDR" },
        orders: [
          {
            id: "o1",
            orderNumber: "A-100",
            status: "Shipped",
            total: 250_000,
            currency: "IDR",
            items: ["1× Linen shirt (M)"],
            placedAt: "2026-12-20T03:00:00Z",
          },
        ],
      };
    }
    throw new Error(`Nothing answers ${url.href}`);
  });
}

const says = (reply: string, excerpts: number[] = [], verdict = "answer") => ({
  content: JSON.stringify({ verdict, reply, excerpts }),
});

const sentToMeta = (calls: TCall[]) =>
  calls
    .filter((c) => c.url.host === "graph.facebook.com")
    .map((c) => (c.body as { text?: { body: string } }).text?.body)
    .filter(Boolean);

describe("queues and unread", () => {
  test("messages count up until someone opens the chat", async () => {
    await receiveWhatsapp({ from: "6281234567890", text: "Hi", id: "wamid.a" });
    await receiveWhatsapp({ from: "6281234567890", text: "Anyone there?" });
    // Meta redelivers: the same message counts once.
    await receiveWhatsapp({ from: "6281234567890", text: "Hi", id: "wamid.a" });
    const [chat] = await list("?unread=true");
    expect(chat?.unreadCount).toBe(2);
    expect((await counts()).platforms.WHATSAPP).toEqual({
      unread: 1,
      escalated: 0,
    });

    expect((await call("POST", crm.conversationRead(chat!.id))).status).toBe(
      200
    );
    expect(await list("?unread=true")).toHaveLength(0);
    expect((await counts()).platforms.WHATSAPP.unread).toBe(0);
  });

  test("answering takes the chat: unassigned becomes mine, and is read", async () => {
    await receiveWhatsapp({ from: "6281234567890", text: "Hi" });
    const [chat] = await list("?queue=unassigned");
    expect(await list("?queue=mine")).toHaveLength(0);

    outside();
    const sent = await call("POST", crm.conversationMessages(chat!.id), {
      content: "Hello Sari",
    });
    expect(sent.status).toBe(201);
    const [mine] = await list("?queue=mine");
    expect(mine?.assignedTo).toBe(myId);
    expect(mine?.unreadCount).toBe(0);
    expect(await list("?queue=unassigned")).toHaveLength(0);
  });

  test("one list covers every channel, and can be narrowed to one", async () => {
    await receiveWhatsapp({ from: "6281234567890", text: "Hi" });
    const channel = await prisma.crmChannel.create({
      data: {
        id: "shop",
        name: "Shop",
        type: "SHOPEE",
        externalChannelId: "shopee:1",
      },
    });
    const contact = await prisma.crmContact.create({
      data: { id: "buyer", name: "Dewi", category: "SHOPEE" },
    });
    await prisma.crmConversation.create({
      data: {
        id: "chat",
        platform: "SHOPEE",
        externalId: "1",
        channelId: channel.id,
        contactId: contact.id,
        status: "RESOLVED",
      },
    });
    expect(await list()).toHaveLength(2);
    expect(await list("?platform=SHOPEE")).toHaveLength(1);
    expect((await counts()).queues).toEqual({ mine: 0, unassigned: 1, ai: 0 });
  });

  test("a number typed with a leading zero finds the same contact", async () => {
    await receiveWhatsapp({ from: "6281234567890", text: "Hi" });
    const added = await call("POST", crm.contacts, {
      name: "Sari again",
      category: "WHATSAPP",
      noWhatsapp: "0812-3456-7890",
    });
    expect(added.status).toBe(409);
  });
});

describe("the AI", () => {
  async function chatWithAi(text: string) {
    await prisma.crmChannel.updateMany({ data: { chatbotEnabled: true } });
    await receiveWhatsapp({ from: "6281234567890", text });
    const [chat] = await list();
    return chat!;
  }

  async function addFaq(question: string, content: string) {
    const { content: faq } = await call<{ id: string }>("POST", crm.knowledge, {
      type: "FAQ",
      title: question,
      question,
      content,
    });
    await KnowledgeIndexer.indexDocument(faq.id);
    return faq.id;
  }

  test("an answer names the entries it used", async () => {
    const calls = outside(says("Yes, free above Rp500,000.", [1]));
    const faqId = await addFaq("Is shipping free?", "Free above Rp500,000.");
    const chat = await chatWithAi("How much is shipping?");
    expect(chat.status).toBe("AI_HANDLED");
    await AiReply.replyNow(chat.id);

    expect(sentToMeta(calls)).toEqual(["Yes, free above Rp500,000."]);
    const { content } = await call<TCrmConversation>(
      "GET",
      crm.conversationById(chat.id)
    );
    expect(content.unreadCount).toBe(0);
    expect(content.messages.at(-1)?.aiSources).toEqual([
      {
        type: "knowledge",
        documentId: faqId,
        kind: "FAQ",
        title: "Is shipping free?",
        score: 1,
      },
    ]);
  });

  test("it looks an order up by the chat's own number", async () => {
    const calls = outside(
      {
        content: null,
        tool_calls: [
          {
            id: "t1",
            type: "function",
            function: { name: "check_order", arguments: "{}" },
          },
        ],
      },
      says("A-100 is on its way.")
    );
    const chat = await chatWithAi("Where is my order?");
    await AiReply.replyNow(chat.id);
    const lookup = calls.find((c) => c.url.host === "store.test");
    expect(lookup?.url.searchParams.get("phone")).toBe("6281234567890");
    expect(lookup?.headers.get("authorization")).toBe("Bearer test-store-key");
    const { content } = await call<TCrmConversation>(
      "GET",
      crm.conversationById(chat.id)
    );
    expect(content.messages.at(-1)?.aiSources).toEqual([
      { type: "tool", name: "check_order" },
    ]);
  });

  test("an empty answer hands the chat over instead of going quiet", async () => {
    const calls = outside(says(""));
    const chat = await chatWithAi("???");
    await AiReply.replyNow(chat.id);
    expect(sentToMeta(calls)).toEqual([]);
    const { content } = await call<TCrmConversation>(
      "GET",
      crm.conversationById(chat.id)
    );
    expect(content.status).toBe("ESCALATED");
    expect(content.escalationMessageId).toBe(content.messages.at(-1)!.id);
    expect(content.unreadCount).toBe(1);
  });

  test("a chat is only given to an AI that answers there", async () => {
    await receiveWhatsapp({ from: "6281234567890", text: "Hi" });
    const [chat] = await list();
    const giveToAi = () =>
      call("PATCH", crm.conversationStatus(chat!.id), { status: "AI_HANDLED" });
    expect((await giveToAi()).status).toBe(422);
    await prisma.crmChannel.updateMany({ data: { chatbotEnabled: true } });
    expect((await giveToAi()).status).toBe(200);
  });

  test("a draft is returned, not sent or stored", async () => {
    await receiveWhatsapp({
      from: "6281234567890",
      text: "How long is delivery?",
    });
    const [chat] = await list();
    const calls = outside(says("Two days, Sari!", [1]));
    await addFaq("How long is delivery?", "Two days.");
    const { status, content } = await call<TCrmDraft>(
      "POST",
      crm.conversationDraft(chat!.id),
      { draft: "Hi Sari," }
    );
    expect(status).toBe(200);
    expect(content.text).toBe("Two days, Sari!");
    expect(content.sources).toHaveLength(1);
    expect(sentToMeta(calls)).toEqual([]);

    const asked = calls.find((c) =>
      c.url.pathname.endsWith("/chat/completions")
    );
    const { messages, tools } = asked!.body as {
      messages: { content: string }[];
      tools: { function: { name: string } }[];
    };
    expect(messages[0]?.content).toContain("Hi Sari,");
    expect(tools.map((t) => t.function.name)).not.toContain(
      "escalate_to_human"
    );
    const after = await call<TCrmConversation>(
      "GET",
      crm.conversationById(chat!.id)
    );
    expect(after.content.messages).toHaveLength(1);
  });

  test("a correction becomes an FAQ, and correcting again updates it", async () => {
    outside(says("Shipping takes a week."));
    const chat = await chatWithAi("How long is shipping?");
    await AiReply.replyNow(chat.id);
    const { content } = await call<TCrmConversation>(
      "GET",
      crm.conversationById(chat.id)
    );
    const reply = content.messages.at(-1)!;
    const url = crm.messageCorrection(chat.id, reply.id);

    const first = await call<TCrmMessage>("POST", url, {
      question: "How long is shipping?",
      answer: "Two days.",
    });
    expect(first.status).toBe(201);
    const second = await call<TCrmMessage>("POST", url, {
      question: "How long is shipping?",
      answer: "One to two days.",
    });
    expect(second.content.correctedFaqId).toBe(first.content.correctedFaqId);
    const faqs = await prisma.crmKnowledgeDocument.findMany();
    expect(faqs).toHaveLength(1);
    expect(faqs[0]).toMatchObject({ type: "FAQ", content: "One to two days." });

    // The customer's own message is not the AI's to correct.
    const theirs = crm.messageCorrection(chat.id, content.messages[0]!.id);
    expect(
      (await call("POST", theirs, { question: "q", answer: "a" })).status
    ).toBe(422);
  });
});

describe("the connected store", () => {
  test("shows the customer's orders next to the chat", async () => {
    await receiveWhatsapp({ from: "6281234567890", text: "Hi" });
    const [chat] = await list();
    outside();
    const { content } = await call<TCrmCustomerLink>(
      "GET",
      crm.contactCustomer(chat!.contactId)
    );
    expect(content.connected).toBe(true);
    expect(content.orders[0]).toMatchObject({
      orderNumber: "A-100",
      itemCount: 1,
    });
  });

  test("an answer that breaks the contract is an error, not a crash", async () => {
    await receiveWhatsapp({ from: "6281234567890", text: "Hi" });
    const [chat] = await list();
    stubFetch(() => ({ orders: "none" }));
    const { status, body } = await call(
      "GET",
      crm.contactCustomer(chat!.contactId)
    );
    expect(status).toBe(422);
    expect(body.message).toContain("does not match the contract");
  });
});

describe("attachments", () => {
  test("an upload gets a one-file URL and a public address", async () => {
    const { content } = await call<{ uploadUrl: string; url: string }>(
      "POST",
      crm.uploads,
      { fileName: "../../me.pdf", contentType: "application/pdf", size: 1000 }
    );
    expect(content.url).toMatch(
      /^https:\/\/files\.test\/attachments\/\w+\.pdf$/
    );
    const upload = new URL(content.uploadUrl);
    expect(upload.host).toBe("s3.test");
    expect(upload.searchParams.has("X-Amz-Signature")).toBe(true);

    const tooBig = await call("POST", crm.uploads, {
      fileName: "a.jpg",
      contentType: "image/jpeg",
      size: 50 * 1024 * 1024,
    });
    expect(tooBig.status).toBe(400);
  });
});
