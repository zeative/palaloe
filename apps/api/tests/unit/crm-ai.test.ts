import { describe, expect, test } from "bun:test";
import {
  crmChannelAutomationSchema,
  crmCreateAiAgentSchema,
  crmCreateKnowledgeSchema,
  crmUpdateAiAgentSchema,
  crmUpdateAiConfigSchema,
} from "@palaloe/contracts";
import { inContext, sourcesOf, talkedAbout } from "$modules/crm/ai-compose";
import {
  bubblesOf,
  buildSystemPrompt,
  DEFAULT_PERSONA,
  historyMessages,
  REPLY_SCHEMA,
  readReply,
  splitForPlatform,
  takesFile,
} from "$modules/crm/ai-prompt";
import {
  customerTools,
  mergeToolConfigs,
  whenIn,
  without,
} from "$modules/crm/ai-tools";
import { knowledgeListQuerySchema } from "$modules/crm/crm.validation";
import { chunkText, documentChunks } from "$modules/crm/knowledge.chunks";
import { contentHash } from "$modules/crm/knowledge.indexer";
import {
  aboveFloor,
  normalize,
  passagesOf,
  searchPassages,
  similarity,
} from "$modules/crm/knowledge.search";
import { isIndonesian } from "$modules/crm/word-search";

/** The CRM's AI without a provider, Meta or a database. */

const paragraph = (n: number, size = 300) =>
  `P${n} ${"lorem ipsum dolor sit amet ".repeat(Math.ceil(size / 27))}`
    .slice(0, size)
    .trim();

const nothing = { excerpts: [], files: [], remember: [], forget: [] };
describe("reading a reply", () => {
  const json =
    '{"verdict":"answer","reply":"Yes, in M.","excerpts":[1],"files":[2]}';
  test("in a code block, or after thinking aloud", () => {
    for (const said of [
      `\`\`\`json\n${json}\n\`\`\``,
      `<think>size M?</think>\n${json}`,
    ]) {
      expect(readReply(said)).toEqual({
        verdict: "answer",
        text: "Yes, in M.",
        ...nothing,
        excerpts: [1],
        files: [2],
      });
    }
  });
});

describe("knowledge chunking", () => {
  test("what can be sent with it is found by what it is called", () => {
    const files = [{ name: "Webinar poster" }, { name: "Price list" }];
    const faq = {
      type: "FAQ" as const,
      title: "Webinar?",
      question: "Webinar?",
      content: "On 5 January.",
    };
    expect(documentChunks({ ...faq, files })).toEqual([
      "Q: Webinar?\nA: On 5 January.\nFiles: Webinar poster, Price list",
    ]);
    const page = {
      type: "DOCUMENT" as const,
      title: "Webinar",
      question: null,
      content: "On 5 January.",
    };
    expect(documentChunks({ ...page, files }).at(-1)).toBe(
      "# Webinar\nFiles: Webinar poster, Price list"
    );
    // Nothing to send, nothing to read again.
    expect(contentHash({ ...faq, files: [] }, "x")).toBe(contentHash(faq, "x"));
    expect(contentHash({ ...faq, files }, "x")).not.toBe(contentHash(faq, "x"));
  });

  test("short text is one chunk", () => {
    expect(chunkText("Ongkir gratis di atas Rp500.000.")).toEqual([
      "Ongkir gratis di atas Rp500.000.",
    ]);
  });

  test("blank text has no chunks", () => {
    expect(chunkText("  \n\n  ")).toEqual([]);
  });

  test("long text is cut at paragraphs, each chunk within the limit", () => {
    const text = Array.from({ length: 12 }, (_, i) => paragraph(i)).join(
      "\n\n"
    );
    const chunks = chunkText(text, 1000, 350);
    expect(chunks.length).toBeGreaterThan(3);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(1000);
    // Every paragraph is in some chunk.
    for (let i = 0; i < 12; i++) {
      expect(chunks.some((chunk) => chunk.includes(`P${i} `))).toBe(true);
    }
  });

  test("each chunk repeats the end of the one before", () => {
    const text = Array.from({ length: 8 }, (_, i) => paragraph(i, 200)).join(
      "\n\n"
    );
    const chunks = chunkText(text, 700, 250);
    for (let i = 1; i < chunks.length; i++) {
      const previousLast = (chunks[i - 1] as string).split("\n\n").at(-1);
      expect((chunks[i] as string).startsWith(previousLast as string)).toBe(
        true
      );
    }
    // No chunk is only the overlap of the one before.
    for (let i = 1; i < chunks.length; i++) {
      expect(chunks[i - 1]?.endsWith(chunks[i] as string)).toBe(false);
    }
  });

  test("one huge paragraph is cut at sentences or spaces", () => {
    const text = "Kalimat yang cukup panjang untuk diuji. ".repeat(200);
    const chunks = chunkText(text, 500, 0);
    expect(chunks.length).toBeGreaterThan(10);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(500);
  });

  test("chunks carry the FAQ question or the document title", () => {
    const faq = documentChunks({
      type: "FAQ",
      title: "Ongkir",
      question: "Berapa ongkirnya?",
      content: "Gratis di atas Rp500.000.",
    });
    expect(faq).toEqual(["Q: Berapa ongkirnya?\nA: Gratis di atas Rp500.000."]);
    const doc = documentChunks({
      type: "DOCUMENT",
      title: "Kebijakan retur",
      question: null,
      content: "Retur 7 hari.",
    });
    expect(doc[0]?.startsWith("# Kebijakan retur")).toBe(true);
  });

  const chunksOf = (content: string) =>
    documentChunks({
      type: "DOCUMENT",
      title: "Guide",
      question: null,
      content,
    });

  test("a passage says which headings it is under, and stays within them", () => {
    const chunks = chunksOf(
      `## Shirts\n\n${paragraph(1, 700)}\n\n### Linen\n\n${paragraph(2, 700)}\n\n## Bags\n\n${paragraph(3, 700)}`
    );
    expect(chunks.map((chunk) => chunk.split("\n")[0])).toEqual([
      "# Guide > Shirts",
      "# Guide > Shirts > Linen",
      "# Guide > Bags",
    ]);
    expect(chunks[2]).not.toContain("P2");
  });

  test("short sections go together, each under its own name", () => {
    expect(chunksOf("## Open\n\n9 to 6\n\n## Closed\n\nSunday")).toEqual([
      "# Guide\n## Open\n9 to 6\n\n## Closed\nSunday",
    ]);
  });

  test("a long table keeps its column names on every part", () => {
    const rows = Array.from({ length: 80 }, (_, i) => `| KL-${i} | ${i}000 |`);
    const chunks = chunksOf(
      ["| Code | Price |", "| --- | --- |", ...rows].join("\n")
    );
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk).toContain("| Code | Price |");
    for (const row of rows)
      expect(chunks.filter((chunk) => chunk.includes(row))).toHaveLength(1);
  });

  test("the hash changes with the content and the model, not otherwise", () => {
    const doc = {
      type: "FAQ" as const,
      title: "a",
      question: "q?",
      content: "x",
    };
    expect(contentHash(doc, "m1")).toBe(contentHash({ ...doc }, "m1"));
    expect(contentHash(doc, "m1")).not.toBe(contentHash(doc, "m2"));
    expect(contentHash(doc, "m1")).not.toBe(
      contentHash({ ...doc, content: "y" }, "m1")
    );
  });
});

describe("vector search", () => {
  test("cosine of normalized vectors", () => {
    const a = normalize([3, 4]);
    expect(similarity(a, normalize([6, 8]))).toBeCloseTo(1, 5);
    expect(similarity(a, normalize([-4, 3]))).toBeCloseTo(0, 5);
    expect(similarity(a, normalize([1, 2, 3]))).toBe(0);
  });

  const entry = (
    chunkId: string,
    content: string,
    vector: number[] | null
  ) => ({
    chunkId,
    documentId: chunkId,
    type: "FAQ" as const,
    title: chunkId,
    content,
    vector: vector && normalize(vector),
  });
  const idsOf = (list: { chunkId: string }[]) =>
    list.map(({ chunkId }) => chunkId);

  test("the closest come first", () => {
    const found = searchPassages(
      passagesOf([
        entry("far", "aaa", [0, 1]),
        entry("near", "bbb", [1, 0.1]),
        entry("mid", "ccc", [1, 1]),
      ]),
      "zzz",
      normalize([1, 0]),
      { floor: 0 }
    );
    expect(idsOf(found)).toEqual(["near", "mid"]);
  });

  test("among passages that mean the same, the one with the code comes first", () => {
    const all = passagesOf([
      entry("shirt", "Shirts in linen", [1, 0.3]),
      entry("trousers", "Trousers in linen", [1, 0.35]),
      entry("list", "KL-02 costs 249.000", [1, 0.4]),
    ]);
    const found = searchPassages(all, "KL-02", normalize([1, 0]), { floor: 0 });
    expect(found[0]?.chunkId).toBe("list");
  });

  test("one that waits to be embedded is still found by its words", () => {
    const all = passagesOf([
      entry("new", "Bordir nama 35.000", null),
      entry("old", "Ongkos kirim", [0, 1]),
    ]);
    const [first] = searchPassages(all, "bordir nama", normalize([1, 0]), {
      floor: 0,
    });
    expect(first?.chunkId).toBe("new");
  });

  test("a score is counted from where the model starts", () => {
    expect(aboveFloor(0.7, 0.7)).toBe(0);
    expect(aboveFloor(0.4, 0.7)).toBe(0);
    expect(aboveFloor(0.85, 0.7)).toBeCloseTo(0.5, 5);
    expect(aboveFloor(1, 0.7)).toBe(1);
  });
});

describe("the reply prompt", () => {
  const base = {
    persona: DEFAULT_PERSONA,
    platform: "WHATSAPP" as const,
    customerName: "Sari",
    passages: [],
    toolNames: [],
    now: new Date("2026-12-11T03:00:00Z"),
  };

  test("carries the persona, language and customer", () => {
    const prompt = buildSystemPrompt(base);
    expect(prompt).toContain("customer service of an online shop");
    expect(prompt).toContain("the language of the customer's last message");
    expect(prompt).not.toContain("Reply in English");
    expect(prompt).toContain("Sari");
    expect(prompt).not.toContain("draft");
    expect(prompt).not.toContain("## Tools");
  });

  test("an English formal persona is told so", () => {
    const prompt = buildSystemPrompt({
      ...base,
      persona: { ...DEFAULT_PERSONA, language: "en", isFormal: true },
    });
    expect(prompt).toContain("Reply in English, in a polite and formal tone.");
    expect(prompt).toContain("If the customer writes in another language");
  });

  test("what someone writes tells their language, unless it is too little", () => {
    for (const text of ["Kak, yang navy masih ada?", "bisa kirim hari ini"]) {
      expect([text, isIndonesian(text)]).toEqual([text, true]);
    }
    expect(isIndonesian("Hi, is the navy one still available?")).toBe(false);
    for (const text of ["", "ok", "👍", "QS-1042"]) {
      expect([text, isIndonesian(text)]).toEqual([text, null]);
    }
  });

  test("knowledge and tools are added when given", () => {
    const prompt = buildSystemPrompt({
      ...base,
      passages: [
        {
          documentId: "d",
          type: "FAQ",
          title: "Ongkir",
          content: "Q: Ongkir?\nA: Gratis.",
          score: 0.8,
        },
      ],
      toolNames: ["search_products", "check_order"],
    });
    expect(prompt).toContain(
      "<excerpt 1>\nQ: Ongkir?\nA: Gratis.\n</excerpt 1>"
    );
    expect(prompt).toContain("search_products");
    expect(prompt).toContain("check_order");
    expect(prompt).not.toContain("escalate_to_human");
    expect(prompt).toContain("## Your answer");
    expect(prompt).toContain('"no_knowledge"');
  });

  test("a draft is for the team, and builds on what they typed", () => {
    const blank = buildSystemPrompt({ ...base, platform: "SHOPEE", draft: "" });
    expect(blank).toContain("edit it and send it as their own");
    expect(blank).toContain("[square brackets]");
    expect(blank).not.toContain("Started by the team member");
    // A marketplace's rules bind the person as much as the AI.
    expect(blank).toContain(
      "Never ask or invite the buyer to continue outside"
    );
    const started = buildSystemPrompt({ ...base, draft: "Hi Sari, sorry" });
    expect(started).toContain("<draft>\nHi Sari, sorry\n</draft>");
  });

  test("the chat becomes alternating turns", () => {
    const turns = historyMessages([
      { sender: "USER", content: "halo", mediaType: null, isDeleted: false },
      { sender: "USER", content: "", mediaType: "image", isDeleted: false },
      { sender: "AI", content: "Halo kak!", mediaType: null, isDeleted: false },
      {
        sender: "AGENT",
        content: "Ada yg bisa dibantu?",
        mediaType: null,
        isDeleted: false,
      },
      { sender: "USER", content: "gone", mediaType: null, isDeleted: true },
      {
        sender: "USER",
        content: "ukuran M ada?",
        mediaType: null,
        isDeleted: false,
      },
    ]);
    expect(turns).toEqual([
      { role: "user", content: "halo\n[sent a photo]" },
      { role: "assistant", content: "Halo kak!\n\nAda yg bisa dibantu?" },
      { role: "user", content: "ukuran M ada?" },
    ]);
  });

  test("a blocked file is said to be one", () => {
    const [turn] = historyMessages([
      {
        sender: "USER",
        content: "",
        mediaType: "document",
        scan: { verdict: "dangerous", reason: "program" },
        isDeleted: false,
      },
    ]);
    expect(turn?.content).toContain("blocked");
  });

  test("a reply is read from its JSON, never sent as JSON", () => {
    expect(
      readReply('{"verdict":"no_knowledge","reply":" Not sure ","excerpts":[]}')
    ).toEqual({
      verdict: "no_knowledge",
      text: "Not sure",
      ...nothing,
    });
    expect(
      readReply('{"verdict":"answer","reply":"Yes","excerpts":[2,"x",1]}')
    ).toEqual({ verdict: "answer", text: "Yes", ...nothing, excerpts: [2, 1] });
    // Broken or unexpected JSON is no answer at all.
    const none = { verdict: "no_answer" as const, text: "", ...nothing };
    expect(readReply('{"verdict":"answer"')).toEqual(none);
    expect(readReply('{"verdict":"maybe","reply":"x"}')).toEqual(none);
    // A model that ignored the format still answered.
    expect(readReply(" Yes ")).toEqual({
      verdict: "answer",
      text: "Yes",
      ...nothing,
    });
    expect(REPLY_SCHEMA.schema.required).toEqual([
      "verdict",
      "reply",
      "excerpts",
      "files",
    ]);
  });

  test("it writes like someone at the shop, on a chat more than in a mail", () => {
    const chat = buildSystemPrompt({ ...base, platform: "INSTAGRAM" });
    expect(chat).toContain("not like a form letter");
    expect(chat).toContain("an empty line between them");
    expect(chat).toContain("casual with someone casual");
    expect(chat).not.toContain("They were greeted already");
    expect(
      buildSystemPrompt({ ...base, platform: "WHATSAPP", isGreeted: true })
    ).toContain("They were greeted already");
    const formal = buildSystemPrompt({
      ...base,
      persona: { ...DEFAULT_PERSONA, isFormal: true },
    });
    expect(formal).not.toContain("casual with someone casual");
    const mail = buildSystemPrompt({ ...base, platform: "EMAIL" });
    expect(mail).not.toContain("an empty line between them");
    const whole = buildSystemPrompt({
      ...base,
      persona: { ...DEFAULT_PERSONA, splitsReplies: false },
    });
    expect(whole).not.toContain("an empty line between them");
    expect(whole).toContain("goes out as one message");
    // What a person sends is one text, however long it is.
    expect(buildSystemPrompt({ ...base, draft: "" })).not.toContain(
      "an empty line between them"
    );
  });

  test("the files it may send are listed, and which are sent already", () => {
    const poster = {
      url: "https://files.test/attachments/a.jpg",
      name: "Webinar poster",
      filename: "IMG_1.jpg",
      mimeType: "image/jpeg" as const,
      from: "Webinar in January",
      isSent: false,
    };
    const prompt = buildSystemPrompt({
      ...base,
      files: [
        poster,
        {
          ...poster,
          name: "Price list",
          mimeType: "application/pdf",
          isSent: true,
        },
      ],
    });
    expect(prompt).toContain(
      '1. Webinar poster (photo, goes with "Webinar in January")\n2. Price list (file, goes with "Webinar in January"), sent in this chat already'
    );
    expect(prompt).not.toContain("files.test");
    expect(buildSystemPrompt(base)).toContain("`files` stays empty");
  });

  test("each platform is sent what it takes", () => {
    const takes = (mimeType: string) =>
      (
        ["WHATSAPP", "INSTAGRAM", "EMAIL", "TIKTOK_SHOP", "SHOPEE"] as const
      ).filter((platform) => takesFile(platform, mimeType));
    expect(takes("image/png")).toEqual([
      "WHATSAPP",
      "INSTAGRAM",
      "EMAIL",
      "TIKTOK_SHOP",
    ]);
    expect(takes("application/pdf")).toEqual([
      "WHATSAPP",
      "INSTAGRAM",
      "EMAIL",
    ]);
    expect(takes("text/csv")).toEqual(["WHATSAPP", "EMAIL"]);
  });

  test("a reply goes out in the parts it was written in", () => {
    expect(bubblesOf("One.\n\nTwo?", "WHATSAPP")).toEqual(["One.", "Two?"]);
    // Steps under each other are one message.
    expect(bubblesOf("1. This\n2. That", "INSTAGRAM")).toEqual([
      "1. This\n2. That",
    ]);
    expect(bubblesOf("a\n\nb\n \nc\n\nd", "INSTAGRAM")).toEqual([
      "a",
      "b",
      "c\n\nd",
    ]);
    expect(bubblesOf("Dear Sari,\n\nYes.", "EMAIL")).toEqual([
      "Dear Sari,\n\nYes.",
    ]);
  });

  test("a block of code stays in one, or is closed and opened again", () => {
    const code = "```js\nconst a = 1;\n\n  send(a);\n```";
    expect(
      bubblesOf(`Like this:\n${code}\n\nTry it first.`, "DISCORD")
    ).toEqual([`Like this:\n${code}`, "Try it first."]);
    expect(bubblesOf(`${code}\n\nOr:\n\n${code}`, "WHATSAPP")).toEqual([
      code,
      "Or:",
      code,
    ]);
    const lines = Array.from({ length: 200 }, (_, i) => `  line(${i});`);
    const parts = bubblesOf(`\`\`\`js\n${lines.join("\n")}\n\`\`\``, "DISCORD");
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(part).toStartWith("```js\n  line(");
      expect(part).toEndWith(";\n```");
      expect(part.length).toBeLessThanOrEqual(2000);
    }
    expect(
      parts.flatMap((part) => part.split("\n").slice(1, -1)).join("\n")
    ).toBe(lines.join("\n"));
  });

  test("a short message is looked up with what they wrote before it, too", () => {
    const said = (sender: string, content: string) => ({ sender, content });
    const chat = [
      said("USER", "What is Her & Hers?"),
      said("AI", "A private event."),
      said("USER", "And when is it?"),
      said("USER", "Where too"),
      said("AI", "Are you coming?"),
      said("AI", "I can tell you more then."),
      said("USER", "yes, I am invited"),
    ];
    expect(inContext(chat, "yes, I am invited")).toBe(
      "And when is it?\nWhere too\nyes, I am invited"
    );
    const long = "Can I return the dress I bought on your website last week?";
    expect(inContext(chat, long)).toBeNull();
    // There is nothing before it.
    expect(inContext([said("AI", "Hi!"), said("USER", "ok")], "ok")).toBeNull();
    expect(inContext([said("USER", "hi")], "hi")).toBeNull();
  });

  test("the chat is about what the last two answers came from", () => {
    const answer = (...ids: string[]) => ({
      sender: "AI",
      aiSources: [
        { type: "tool", name: "check_order" },
        ...ids.map((documentId) => ({ type: "knowledge", documentId })),
      ],
    });
    expect(
      talkedAbout([
        answer("old"),
        answer("a", "b"),
        { sender: "USER" },
        { sender: "AI", aiSources: null },
        answer("c", "a", "d"),
      ])
    ).toEqual(["c", "a", "d"]);
    expect(talkedAbout([{ sender: "USER" }])).toEqual([]);
  });

  test("sources are the excerpts used, once per document", () => {
    const hit = (documentId: string, score: number) => ({
      documentId,
      type: "FAQ" as const,
      title: `About ${documentId}`,
      content: "…",
      score,
    });
    const passages = [hit("a", 0.9), hit("b", 0.7), hit("a", 0.6)];
    expect(sourcesOf(passages, [3, 1, 9], new Set(["check_order"]))).toEqual([
      {
        type: "knowledge",
        documentId: "a",
        kind: "FAQ",
        title: "About a",
        score: 0.9,
      },
      { type: "tool", name: "check_order" },
    ]);
    expect(sourcesOf(passages, [], new Set())).toEqual([]);
  });

  test("long replies are split for Instagram, not for WhatsApp", () => {
    const text = Array.from({ length: 6 }, (_, i) => paragraph(i, 400)).join(
      "\n\n"
    );
    expect(splitForPlatform(text, "WHATSAPP")).toEqual([text]);
    const parts = splitForPlatform(text, "INSTAGRAM");
    expect(parts.length).toBeGreaterThan(2);
    for (const part of parts) expect(part.length).toBeLessThanOrEqual(900);
    expect(splitForPlatform("  ", "INSTAGRAM")).toEqual([]);
  });
});

describe("AI tools", () => {
  test("every tool is on for customers by default", () => {
    const configs = mergeToolConfigs([]);
    expect(configs.map((c) => c.name)).toEqual([
      "search_products",
      "check_order",
      "save_deal",
      "remind_team",
      "escalate_to_human",
    ]);
    expect(
      configs.every((c) => c.enabled && c.accessLevel === "EXTERNAL")
    ).toBe(true);
    expect(customerTools(configs)).toHaveLength(5);
  });

  test("disabled, internal and unknown tools are not offered", () => {
    const configs = mergeToolConfigs([
      { name: "check_order", enabled: false, accessLevel: "EXTERNAL" },
      { name: "search_products", enabled: true, accessLevel: "INTERNAL" },
      { name: "drop_tables", enabled: true, accessLevel: "EXTERNAL" },
    ]);
    expect(configs).toHaveLength(5);
    expect(customerTools(configs).map((t) => t.function.name)).toEqual([
      "save_deal",
      "remind_team",
      "escalate_to_human",
    ]);
  });

  test("a draft writes nothing down, and nobody sells to a group", () => {
    const all = customerTools(mergeToolConfigs([]));
    const names = (tools: typeof all) => tools.map((t) => t.function.name);
    expect(names(without(all, { handOver: true, writes: true }))).toEqual([
      "search_products",
      "check_order",
    ]);
    expect(names(without(all, {}))).toHaveLength(5);
  });

  test("a day to come is one in WIB, and a past one is none", () => {
    const now = new Date("2026-12-28T18:00:00Z"); // 01:00 on the 29th
    expect(whenIn("2026-12-30 14:00", now)).toEqual({
      dueAt: "2026-12-30T07:00:00.000Z",
      isAllDay: false,
    });
    expect(whenIn("2026-12-29", now)?.isAllDay).toBe(true);
    expect(whenIn("2026-12-28", now)).toBeNull();
    expect(whenIn("2026-13-40", now)).toBeNull();
    expect(whenIn("tomorrow", now)).toBeNull();
  });
});

describe("AI request schemas", () => {
  test("an agent gets defaults and empty texts become null", () => {
    const agent = crmCreateAiAgentSchema.parse({
      name: "CS",
      systemPrompt: "Kamu CS.",
      welcomeMessage: "",
      modelOverride: "",
    });
    expect(agent.agentType).toBe("CUSTOM");
    expect(agent.language).toBe("auto");
    expect(agent.isActive).toBe(true);
    expect(agent.splitsReplies).toBe(true);
    expect(agent.welcomeMessage).toBeNull();
    expect(agent.modelOverride).toBeNull();
  });

  test("types and models outside the list are refused", () => {
    const bad = (extra: Record<string, unknown>) =>
      crmCreateAiAgentSchema.safeParse({
        name: "CS",
        systemPrompt: "x",
        ...extra,
      }).success;
    expect(bad({ agentType: "ORCHESTRATOR" })).toBe(false);
    expect(bad({ modelOverride: "gpt-2" })).toBe(false);
    expect(bad({ strictPersona: true })).toBe(false);
    expect(bad({ temperatureOverride: 3 })).toBe(false);
  });

  test("an agent update keeps what it leaves out", () => {
    expect(crmUpdateAiAgentSchema.parse({ isActive: false })).toEqual({
      isActive: false,
    });
  });

  test("an FAQ needs its question", () => {
    expect(
      crmCreateKnowledgeSchema.safeParse({
        type: "FAQ",
        title: "Ongkir",
        content: "Gratis",
      }).success
    ).toBe(false);
    expect(
      crmCreateKnowledgeSchema.parse({
        type: "DOCUMENT",
        title: "Retur",
        content: "7 hari",
      }).isActive
    ).toBe(true);
  });

  test("channel toggles need something to change", () => {
    expect(crmChannelAutomationSchema.safeParse({}).success).toBe(false);
    expect(
      crmChannelAutomationSchema.safeParse({ somethingElse: true }).success
    ).toBe(false);
    expect(
      crmChannelAutomationSchema.parse({ replyGuardMode: "SHADOW" })
    ).toEqual({ replyGuardMode: "SHADOW" });
  });

  test("AI defaults stay in range", () => {
    // A model says who runs it; the provider knows whether it exists.
    for (const defaultModel of ["gpt-4.1-mini", "acme:x", "openai:", ""]) {
      expect(crmUpdateAiConfigSchema.safeParse({ defaultModel }).success).toBe(
        false
      );
    }
    expect(
      crmUpdateAiConfigSchema.parse({
        defaultModel: "openrouter:qwen/qwen4:free",
      })
    ).toEqual({ defaultModel: "openrouter:qwen/qwen4:free" });
    expect(crmUpdateAiConfigSchema.safeParse({ ragMinScore: 2 }).success).toBe(
      false
    );
    expect(
      crmUpdateAiConfigSchema.parse({ ragTopK: 3, ragEnabled: false })
    ).toEqual({ ragTopK: 3, ragEnabled: false });
  });

  test("the knowledge list reads the CRM's JSON filters", () => {
    const query = knowledgeListQuerySchema.parse({
      filters: JSON.stringify({ type: "FAQ", vectorStatus: "FAILED" }),
      searchFilters: JSON.stringify({ title: " ongkir ", content: " ongkir " }),
      page: "2",
      rows: "10",
    });
    expect(query).toMatchObject({
      type: "FAQ",
      vectorStatus: "FAILED",
      search: "ongkir",
      page: 2,
      rows: 10,
      orderKey: "createdAt",
      orderRule: "desc",
    });
    const loose = knowledgeListQuerySchema.parse({
      filters: JSON.stringify({ type: "NOPE" }),
    });
    expect(loose.type).toBeUndefined();
  });
});
