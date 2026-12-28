import { beforeEach, describe, expect, test } from "bun:test";
import {
  apiUrl,
  type TCrmContact,
  type TCrmConversation,
  type TCrmConversationCounts,
  type TCrmCustomerLink,
  type TCrmDraft,
  type TCrmImportResult,
  type TCrmMessage,
  type TPage,
} from "@palaloe/contracts";
import * as AiReply from "$modules/crm/ai-reply";
import * as KnowledgeIndexer from "$modules/crm/knowledge.indexer";
import { typingTime } from "$modules/crm/reply";
import { prisma } from "$pkg/prisma";
import { openAiSays, stubFetch, type TCall } from "../stub-fetch";
import {
  addPerson,
  app,
  receiveWhatsapp,
  signIn,
  useDatabase,
} from "./harness";

useDatabase();
typingTime.scale = 0;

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
    if (url.pathname.endsWith("/responses")) {
      const message = replies.shift();
      if (!message) throw new Error("The model was asked once too often");
      return openAiSays(message);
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

const says = (
  reply: string,
  excerpts: number[] = [],
  verdict = "answer",
  files: number[] = []
) => ({
  content: JSON.stringify({ verdict, reply, excerpts, files }),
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

  const messagesOf = async (id: string) =>
    (await call<TCrmConversation>("GET", crm.conversationById(id))).content
      .messages;

  test("two things to say are two messages, and the first is typed at once", async () => {
    const calls = outside(says("Yes, free above Rp500,000.\n\nWhere to?", [1]));
    await addFaq("Is shipping free?", "Free above Rp500,000.");
    const chat = await chatWithAi("How much is shipping?");
    await AiReply.replyNow(chat.id);
    expect(sentToMeta(calls)).toEqual([
      "Yes, free above Rp500,000.",
      "Where to?",
    ]);
    const typing = calls.filter(
      ({ body }) => (body as { typing_indicator?: object })?.typing_indicator
    );
    expect(typing).toHaveLength(2);
    // The sources stand under the last of them.
    const [, first, second] = await messagesOf(chat.id);
    expect(first?.aiSources).toBeNull();
    expect(second?.aiSources).toHaveLength(1);
  });

  test("an agent that does not split them greets and answers in one", async () => {
    const calls = outside(
      says("Yes, free above Rp500,000.\n\nWhere to?"),
      says("It is.\n\nAnything else?")
    );
    const agent = await prisma.crmAiAgent.create({
      data: {
        id: "whole",
        name: "Sari",
        systemPrompt: "You help.",
        welcomeMessage: "Hi there!",
      },
    });
    const saved = await call<{ splitsReplies: boolean }>(
      "PUT",
      crm.aiAgentById(agent.id),
      { splitsReplies: false }
    );
    expect(saved.content.splitsReplies).toBe(false);
    const chat = await chatWithAi("Is shipping free?");
    await prisma.crmChannel.updateMany({ data: { agentConfigId: agent.id } });
    await AiReply.replyNow(chat.id);
    const whole = "Hi there!\n\nYes, free above Rp500,000.\n\nWhere to?";
    expect(sentToMeta(calls)).toEqual([whole]);
    expect((await messagesOf(chat.id)).at(-1)?.content).toBe(whole);

    await receiveWhatsapp({ from: "6281234567890", text: "Really?" });
    await AiReply.replyNow(chat.id);
    expect(sentToMeta(calls).at(-1)).toBe("It is.\n\nAnything else?");
  });

  test("a person who steps in between two messages has the chat", async () => {
    const calls = outside(says("Yes.\n\nWhere to?"));
    const chat = await chatWithAi("How much is shipping?");
    typingTime.scale = 0.2;
    const reply = AiReply.replyNow(chat.id);
    while (sentToMeta(calls).length === 0) await Bun.sleep(2);
    await prisma.crmConversation.update({
      where: { id: chat.id },
      data: { status: "AGENT_HANDLED" },
    });
    await reply;
    typingTime.scale = 0;
    expect(sentToMeta(calls)).toEqual(["Yes."]);
  });

  test("it sends the photo that goes with what it knows, once", async () => {
    const poster = {
      url: "https://files.test/attachments/01POSTER.jpg",
      name: "Webinar poster",
      filename: "IMG_1.jpg",
      mimeType: "image/jpeg",
    };
    const calls = outside(
      says("The shipping webinar is on 5 January.", [1]),
      says("Here it is.", [], "answer", [1]),
      says("Nothing else.", [], "answer", [2, 9])
    );
    const id = await addFaq("The shipping webinar?", "On 5 January, 19.00.");
    const strange = await call("PUT", `${crm.knowledge}/${id}`, {
      files: [{ ...poster, url: "https://elsewhere.test/x.jpg" }],
    });
    expect(strange.status).toBe(422);
    const saved = await call<{ files: object[] }>(
      "PUT",
      `${crm.knowledge}/${id}`,
      { files: [poster] }
    );
    expect(saved.content.files).toEqual([poster]);
    await KnowledgeIndexer.indexDocument(id);

    const chat = await chatWithAi("Any news on the shipping webinar?");
    await AiReply.replyNow(chat.id);
    const prompts = () =>
      calls
        .filter((c) => c.url.pathname.endsWith("/responses"))
        .map((c) => JSON.stringify(c.body));
    expect(prompts()[0]).toContain("1. Webinar poster (photo");

    // Nothing in this names the webinar: it is what they were talking about.
    await receiveWhatsapp({ from: "6281234567890", text: "Can I see it?" });
    await AiReply.replyNow(chat.id);
    const pictures = calls.flatMap(
      ({ body }) => (body as { image?: { link: string } })?.image?.link ?? []
    );
    expect(pictures).toEqual([poster.url]);
    const messages = await messagesOf(chat.id);
    expect(messages.at(-1)).toMatchObject({
      sender: "AI",
      content: "",
      mediaUrl: poster.url,
      mediaType: "image",
      mediaFilename: "IMG_1.jpg",
      deliveryStatus: "SENT",
    });
    expect(messages.at(-2)?.content).toBe("Here it is.");

    // A number that is not on the list sends nothing.
    await receiveWhatsapp({ from: "6281234567890", text: "Anything else?" });
    await AiReply.replyNow(chat.id);
    expect(prompts()[2]).toContain("sent in this chat already");
    expect((await messagesOf(chat.id)).at(-1)?.content).toBe("Nothing else.");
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

  test("it hears a voice message before it answers", async () => {
    const calls = stubFetch(({ url }) => {
      if (url.pathname.endsWith("/audio/transcriptions"))
        return { text: " Kak, ongkir ke Medan berapa? " };
      if (url.pathname.endsWith("/responses"))
        return openAiSays(says("Rp20.000 kak."));
      if (url.pathname.endsWith("/embeddings"))
        return { data: [{ index: 0, embedding: embedding("shipping") }] };
      if (url.pathname.endsWith("/media-voice"))
        return {
          url: "https://lookaside.fbsbx.com/voice",
          mime_type: "audio/ogg; codecs=opus",
          file_size: 4,
        };
      if (url.host === "lookaside.fbsbx.com")
        return new Response(new Uint8Array(4));
      return { messages: [{ id: "wamid.out.voice" }], success: true };
    });
    await receiveWhatsapp({
      from: "6281234567890",
      message: {
        type: "audio",
        audio: {
          id: "media-voice",
          mime_type: "audio/ogg; codecs=opus",
          voice: true,
        },
      },
    });
    const [chat] = await list();
    const [note] = (
      await call<TCrmConversation>("GET", crm.conversationById(chat!.id))
    ).content.messages;
    expect(note?.transcript).toBeNull();

    // Someone reads it, and it is written out once.
    const read = () => call<string>("POST", crm.messageTranscript(note!.id));
    const [one, two] = await Promise.all([read(), read()]);
    expect(one.content).toBe("Kak, ongkir ke Medan berapa?");
    expect(two.content).toBe(one.content);
    await prisma.crmMessage.update({
      where: { id: note!.id },
      data: { transcript: null },
    });

    await prisma.crmChannel.updateMany({ data: { chatbotEnabled: true } });
    await call("PATCH", crm.conversationStatus(chat!.id), {
      status: "AI_HANDLED",
    });
    await AiReply.replyNow(chat!.id);
    expect(sentToMeta(calls)).toEqual(["Rp20.000 kak."]);
    const asked = calls.findLast((c) => c.url.pathname.endsWith("/responses"))
      ?.body as { input: { content: string }[] };
    expect(asked.input.at(-1)?.content).toBe(
      "[voice note] Kak, ongkir ke Medan berapa?"
    );
    expect(
      calls.filter((c) => c.url.pathname.endsWith("/audio/transcriptions"))
    ).toHaveLength(2);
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

  test("past its limit it leaves the chat to a person, and costs nothing", async () => {
    const calls = outside(says("Rp20.000 kak."), says("Halo kak!"));
    const limits = (data: object) => call("PUT", crm.aiConfig, data);
    await limits({ maxRepliesPerChat: 1 });
    const chat = await chatWithAi("Ongkir?");
    await AiReply.replyNow(chat.id);
    expect(sentToMeta(calls)).toHaveLength(1);

    const asked = () =>
      calls.filter((c) => c.url.pathname.endsWith("/responses")).length;
    const before = asked();
    const again = async (text: string) => {
      await receiveWhatsapp({ from: "6281234567890", text });
      await AiReply.replyNow(chat.id);
      return (
        await call<TCrmConversation>("GET", crm.conversationById(chat.id))
      ).content;
    };
    const over = await again("Kalau ke Medan?");
    expect(over.status).toBe("ESCALATED");
    expect(over.escalationReason).toContain("1 times in a day");
    expect(asked()).toBe(before);

    // The same for everyone together, and none at all with 0.
    const back = () =>
      call("PATCH", crm.conversationStatus(chat.id), { status: "AI_HANDLED" });
    await limits({ maxRepliesPerChat: 0, maxRepliesPerDay: 1 });
    await back();
    expect((await again("Halo?")).status).toBe("ESCALATED");
    await limits({ maxRepliesPerDay: 0 });
    await back();
    expect((await again("Halo??")).status).toBe("AI_HANDLED");
    expect(sentToMeta(calls)).toHaveLength(2);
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

    const asked = calls.find((c) => c.url.pathname.endsWith("/responses"));
    const { input, tools } = asked!.body as {
      input: { content: string }[];
      tools: { name: string }[];
    };
    expect(input[0]?.content).toContain("Hi Sari,");
    expect(tools.map(({ name }) => name)).not.toContain("escalate_to_human");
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

describe("contacts by the hundreds", () => {
  const bring = (rows: object[], known = "keep") =>
    call<TCrmImportResult>("POST", crm.contactsImport, { rows, known });

  test("come in once each, however the numbers are written", async () => {
    const { content } = await bring([
      { name: "Sari", phone: "0855-5000-1111", tags: ["vip"] },
      { name: "Sari W", phone: "+62 855 5000 1111" },
      { name: "Hana", instagram: "@hana.putri" },
      { name: "", phone: "6281234567891" },
      { name: "Broken", phone: "12" },
    ]);
    expect(content).toEqual({ added: 3, updated: 0, kept: 0, invalid: 1 });
    const again = await bring([
      { name: "Someone else", phone: "085550001111" },
    ]);
    expect(again.content).toMatchObject({ added: 0, kept: 1 });
    const updated = await bring(
      [{ name: "Sari Wulandari", phone: "085550001111", tags: ["kantor"] }],
      "update"
    );
    expect(updated.content).toMatchObject({ updated: 1 });
    const { content: found } = await call<TPage<TCrmContact>>(
      "GET",
      `${crm.contacts}?searchFilters=${encodeURIComponent('{"name":"sari"}')}`
    );
    expect(found.entries).toMatchObject([
      { name: "Sari Wulandari", noWhatsapp: "6285550001111" },
    ]);
  });

  test("go out whole, and as text in Excel", async () => {
    await prisma.crmContact.createMany({
      data: Array.from({ length: 1205 }, (_, i) => ({
        id: `c${String(i).padStart(5, "0")}`,
        name: i === 0 ? '=HYPERLINK("x")' : `Person, ${i}`,
        category: "WHATSAPP" as const,
        noWhatsapp: `62811${String(i).padStart(7, "0")}`,
      })),
    });
    const { token } = await signIn("budi@shop.test");
    const file = await app.request(crm.contactsExport, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(file.headers.get("content-disposition")).toContain("attachment");
    const lines = (await file.text()).trim().split("\r\n");
    expect(lines).toHaveLength(1206);
    expect(lines[1]).toStartWith(`"'=HYPERLINK(""x"")",+62 811-0000-000,`);
    expect(lines[2]).toStartWith('"Person, 1",');
  });
});

describe("WhatsApp's own kinds of message, through Meta", () => {
  const from = "6285550001111";
  const thread = async () => {
    const [chat] = await list();
    return {
      id: chat?.id as string,
      messages: (
        await call<{ messages: TCrmMessage[] }>(
          "GET",
          crm.conversationById(chat?.id as string)
        )
      ).content.messages,
    };
  };

  test("come in as what they are", async () => {
    await receiveWhatsapp({
      from,
      message: {
        type: "location",
        location: { latitude: -6.2, longitude: 106.8, name: "Rumah" },
      },
    });
    await receiveWhatsapp({
      from,
      message: {
        type: "contacts",
        contacts: [
          {
            name: { formatted_name: "Budi" },
            phones: [{ phone: "+62 811 222 333", wa_id: "62811222333" }],
          },
        ],
      },
    });
    await receiveWhatsapp({
      from,
      message: {
        type: "interactive",
        interactive: {
          type: "button_reply",
          button_reply: { id: "option-1", title: "Jadi ambil" },
        },
      },
    });
    await receiveWhatsapp({
      from,
      message: {
        type: "order",
        order: {
          catalog_id: "1",
          text: "Ini ya kak",
          product_items: [
            {
              product_retailer_id: "GAYO-1KG",
              quantity: 2,
              item_price: 285000,
              currency: "IDR",
            },
          ],
        },
      },
    });
    const { messages } = await thread();
    expect(messages).toMatchObject([
      { native: { type: "location", name: "Rumah" }, content: "" },
      { native: { type: "contact", people: [{ phone: "62811222333" }] } },
      { native: null, content: "Jadi ambil" },
      {
        content: "Ini ya kak",
        native: { count: 2, total: { amount: 570000, currency: "IDR" } },
      },
    ]);
  });

  test("go out in Meta's own form", async () => {
    await receiveWhatsapp({ from, text: "Masih ada?" });
    const asked = outside();
    const { id } = await thread();
    const say = (body: object) =>
      call("POST", crm.conversationMessages(id), {
        senderType: "AGENT",
        ...body,
      });
    await say({
      content: "Mau diambil?",
      native: { type: "buttons", options: ["Ya", "Nanti"] },
    });
    await say({
      native: {
        type: "contact",
        people: [{ name: "Gudang", phone: "6281200001111" }],
      },
    });
    const bodies = asked
      .filter(({ url }) => url.pathname.endsWith("/messages"))
      .map(({ body }) => body)
      .filter((body) => (body as { type?: string }).type);
    expect(bodies).toMatchObject([
      {
        type: "interactive",
        interactive: {
          type: "button",
          body: { text: "Mau diambil?" },
          action: { buttons: [{ reply: { title: "Ya" } }, {}] },
        },
      },
      {
        type: "contacts",
        contacts: [{ phones: [{ wa_id: "6281200001111" }] }],
      },
    ]);
    const poll = {
      type: "poll",
      question: "Kapan?",
      options: ["Pagi", "Sore"],
      isMultiple: false,
    };
    expect((await say({ native: poll })).status).toBe(422);
  });

  test("a link from Google Maps is followed to its place", async () => {
    stubFetch(({ url }) =>
      url.hostname === "maps.app.goo.gl"
        ? new Response(null, {
            status: 302,
            headers: {
              Location:
                "https://www.google.com/maps/place/Kopi/@-6.9,107.6,17z/data=!3d-6.91!4d107.61",
            },
          })
        : new Response(null, { status: 500 })
    );
    const find = (link: string) => call("POST", crm.places, { link });
    expect((await find("https://maps.app.goo.gl/abc")).content).toEqual({
      latitude: -6.91,
      longitude: 107.61,
      name: "Kopi",
    });
    // Nobody is sent anywhere else.
    expect((await find("https://169.254.169.254/")).status).toBe(422);
  });
});
