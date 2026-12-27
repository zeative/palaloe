/**
 * A busier week for the sample shop, so the screenshots show an inbox someone
 * works in. Run it once `bun run db:demo` has filled the database:
 *
 *   DATABASE_URL=postgres://… bun apps/site/scripts/sample.ts
 *
 * Everything is made up. It only adds to a database that has the sample shop,
 * its ids start the way the shop's do, so "Remove it" in the app takes most of
 * it out again, and running it twice replaces what it added.
 */
import { SQL } from "bun";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL");
const sql = new SQL(url);

const PREFIX = "sample_site_";
let count = 0;
const id = () => `${PREFIX}${String(++count).padStart(6, "0")}`;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const now = Date.now();
const ago = (ms: number) => new Date(now - ms);

/** The same "random" week every time. */
let seed = 7;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

const [owner] = await sql`select id from "User" where role = 'OWNER' limit 1`;
const channels = await sql`
  select id, type::text from "CrmChannel" where id like 'sample\\_%'
    and id not like ${`${PREFIX}%`}`;
if (!owner || channels.length === 0)
  throw new Error("Open the sample shop first: bun run db:demo");
const channelOf = Object.fromEntries(
  channels.map((row: { id: string; type: string }) => [row.type, row.id]),
);

/** Inserts what the table has a column for: its shape moves with the app. */
async function insert(table: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) return;
  const has = new Set(
    (
      await sql`select column_name from information_schema.columns where table_name = ${table}`
    ).map((row: { column_name: string }) => row.column_name),
  );
  const kept = rows.map((row) =>
    Object.fromEntries(Object.entries(row).filter(([name]) => has.has(name))),
  );
  await sql`insert into ${sql(table)} ${sql(kept)}`;
}
/** A Postgres array, written out. */
const list = (items: string[]) =>
  sql.array ? sql.array(items, "TEXT") : `{${items.join(",")}}`;

// --- Starting over ----------------------------------------------------------
for (const table of [
  "CrmDeal",
  "CrmTask",
  "CrmBroadcast",
  "CrmTemplate",
  "CrmConversation",
  "CrmContact",
  "CrmCompany",
  "CrmKnowledgeDocument",
  "CrmSnippet",
  "CrmAiAgent",
])
  await sql`delete from ${sql(table)} where id like ${`${PREFIX}%`}`;

// --- A week of chats --------------------------------------------------------
type TWho = "them" | "ai" | "team";
type TTalk = [TWho, string][];

const TALKS: TTalk[] = [
  [
    ["them", "Hi, is the linen dress still available in S?"],
    ["ai", "It is, in sand and in olive. Shall I send you the link?"],
    ["them", "Yes please"],
    ["ai", "Here it is: senja.example/linen-dress"],
    ["them", "Ordered, thank you"],
  ],
  [
    ["them", "Can I change the address of my order?"],
    ["team", "Sure, it has not left yet. What is the new one?"],
    ["them", "Jl. Merdeka 12, Malang"],
    ["team", "Done. It ships this afternoon."],
  ],
  [
    ["them", "Do you do wholesale?"],
    ["ai", "We do, from 20 pieces. I'll ask our team to send you the list."],
    ["team", "Hi, here is the price list for this season."],
    ["them", "Got it, I'll check with my partner"],
  ],
  [
    ["them", "What are your opening hours?"],
    ["ai", "Monday to Saturday, 9 am to 6 pm."],
    ["them", "Great"],
  ],
  [
    ["them", "The shirt fits perfectly 😍"],
    ["team", "So glad to hear it, thank you for telling us"],
  ],
  [
    ["them", "Can I pay with QRIS?"],
    [
      "ai",
      "You can. QRIS, bank transfer, cards, and cash on delivery in Java.",
    ],
    ["them", "Perfect, paying now"],
    ["ai", "Thank you. You get a message here as soon as it is in."],
    ["them", "Paid"],
    ["team", "It arrived, we're packing it now."],
  ],
  [
    ["them", "How do I wash linen?"],
    ["ai", "Cold and on a gentle cycle, then dry it in the shade."],
    ["them", "Thanks"],
  ],
  [
    ["them", "My parcel says delivered but I don't have it"],
    ["ai", "I'm sorry. I'm passing you to our team, who can ask the courier."],
    ["team", "The courier left it with your neighbour at number 14."],
    ["them", "Found it, thank you so much"],
  ],
  [
    ["them", "I'm 165 cm and 58 kg, which size?"],
    ["ai", "An M, or an L if you like it loose."],
    ["them", "M it is"],
    ["them", "Do you have it in white?"],
    ["ai", "White is back next Tuesday. Olive and navy are in now."],
    ["them", "I'll wait for the white one"],
  ],
  [
    ["them", "Could you gift wrap it?"],
    ["team", "Of course, with a card. What should it say?"],
    ["them", "Happy birthday Mum"],
    ["team", "Lovely. It leaves tomorrow morning."],
  ],
  [
    ["them", "Is there a store in Surabaya?"],
    ["ai", "Not yet. We ship there in 2 to 3 days."],
  ],
  [
    ["them", "Any news on the refund?"],
    ["team", "It went out this morning. Banks take a day or two."],
    ["them", "Okay, thanks"],
  ],
];

const FIRST = [
  "Fajar", "Hendra", "Intan", "Putri", "Galih", "Laras", "Yoga", "Citra",
  "Dimas", "Rina", "Bayu", "Kirana", "Reza", "Tiara", "Eko", "Melati",
]; // prettier-ignore
const LAST = [
  "Nugroho", "Wijaya", "Permata", "Lestari", "Ramadhan", "Kusuma", "Hartono",
]; // prettier-ignore
/** Sixteen by seven: nobody twice. */
const NAMES = Array.from(
  { length: 112 },
  (_, i) => `${FIRST[i % 16]} ${LAST[i % 7]}`,
);

const PLATFORMS = [
  "WHATSAPP", "INSTAGRAM", "WHATSAPP", "TIKTOK_SHOP", "WHATSAPP", "INSTAGRAM",
  "SHOPEE", "WHATSAPP",
].filter((type) => channelOf[type]); // prettier-ignore
const TAGS = [["repeat buyer"], [], ["wholesale"], [], [], ["linen"], [], []];
const LABELS = ["WON", "NEW_LEAD", "IN_CONTACT", "WON", "NEW_LEAD"];

const stages: string[] = await sql`
  select id from "CrmStage" order by position`
  .then((rows: { id: string }[]) => rows.map((row) => row.id))
  .catch(() => []);

const contacts: Record<string, unknown>[] = [];
const conversations: Record<string, unknown>[] = [];
const messages: Record<string, unknown>[] = [];

/** Whether people are up and shopping: fewer at night, more in the evening. */
const BUSY = [
  0, 0, 0, 0, 0, 0.05, 0.2, 0.35, 0.5, 0.8, 0.9, 0.95, 1, 0.8, 0.7, 0.75, 0.8,
  0.85, 0.9, 1, 1, 0.8, 0.4, 0.1,
]; // prettier-ignore
const localHour = (at: Date) => (at.getUTCHours() + 7) % 24;

let at = 3 * HOUR;
let numbers = 10;
for (const [i, name] of NAMES.entries()) {
  // The next moment someone would write.
  do at += (0.15 + random() * 1.1) * HOUR;
  while (random() > (BUSY[localHour(ago(at))] ?? 0));
  const platform = PLATFORMS[i % PLATFORMS.length] as string;
  const isShopee = platform === "SHOPEE";
  // Nobody answers on Shopee from here, so there only the buyer is seen.
  const talk = (TALKS[i % TALKS.length] as TTalk).filter(
    ([who]) => !isShopee || who === "them",
  );
  const contactId = id();
  const conversationId = id();
  const handle = name.toLowerCase().replace(" ", ".");
  const start = at + talk.length * 3 * MINUTE;
  const times = talk.map((_, n) => ago(start - n * 3 * MINUTE));
  const last = times.at(-1) as Date;
  contacts.push({
    id: contactId,
    name,
    category: platform,
    label: LABELS[i % LABELS.length],
    stageId: stages.length ? stages[(i * 5) % stages.length] : null,
    tags: list(TAGS[i % TAGS.length] as string[]),
    noWhatsapp: platform === "WHATSAPP" ? `120255501${numbers++}` : null,
    instagramUsername: platform === "INSTAGRAM" ? handle : null,
    marketplaceUsername:
      platform === "SHOPEE" || platform === "TIKTOK_SHOP" ? handle : null,
    lastUpdated: last,
    updatedAt: last,
  });
  const byAi = talk.at(-1)?.[0] !== "team" && talk.some(([w]) => w === "ai");
  conversations.push({
    id: conversationId,
    platform,
    externalId: `${PREFIX}${i}`,
    contactId,
    channelId: channelOf[platform],
    status: byAi && !isShopee ? "AI_HANDLED" : "RESOLVED",
    assignedTo: byAi ? null : owner.id,
    lastMessageAt: last,
    lastInboundAt: last,
    unreadCount: 0,
    updatedAt: last,
  });
  for (const [n, [who, content]] of talk.entries())
    messages.push({
      id: id(),
      conversationId,
      sender: who === "them" ? "USER" : who === "ai" ? "AI" : "AGENT",
      senderUserId: who === "team" ? owner.id : null,
      content,
      deliveryStatus: who === "them" ? null : "READ",
      createdAt: times[n],
    });
}
await insert("CrmContact", contacts);
await insert("CrmConversation", conversations);
await insert("CrmMessage", messages);

// --- What comes of the chats ------------------------------------------------
const dealStages: string[] = await sql`
  select id from "CrmDealStage" order by position`
  .then((rows: { id: string }[]) => rows.map((row) => row.id))
  .catch(() => []);
const COMPANIES = ["Kedai Pagi", "Studio Rimba", "Sekolah Cendana"];
const companies = COMPANIES.map((name) => ({
  id: id(),
  name,
  updatedAt: ago(0),
}));
/** Name, amount, stage, hours at it, days until what comes next. */
const DEALS = [
  ["Aprons for the bar, 12", 2_160_000, 0, 3, 1],
  ["Olive linen shirt, 2 pieces", 578_000, 0, 6, null],
  ["Wholesale, 60 pieces", 11_400_000, 1, 9, 2],
  ["Linen dress, sand", 389_000, 1, 20, null],
  ["Shirts for a wedding, 18", 5_202_000, 1, 26, 0],
  ["School uniforms, sample", 1_750_000, 2, 30, 4],
  ["Gift boxes, 25", 4_125_000, 2, 44, 1],
  ["Tote bags with a logo, 100", 6_500_000, 3, 12, 3],
  ["Curtains for the studio", 3_900_000, 3, 50, null],
  ["December order", 7_300_000, "won", 28, null],
  ["Linen shirts, 8", 2_312_000, "won", 60, null],
  ["Tablecloths, 6", 1_140_000, "won", 90, null],
  ["Robes, 40", 8_800_000, "lost", 70, null],
] as const; // prettier-ignore
const deals = DEALS.map(([name, amount, at, hours], i) => ({
  id: id(),
  name,
  amount,
  status: typeof at === "string" ? at : "open",
  stageId: dealStages[typeof at === "string" ? 3 : at] ?? null,
  stageAt: ago(hours * HOUR),
  closedAt: typeof at === "string" ? ago(hours * HOUR) : null,
  lostReason: at === "lost" ? "Found it cheaper elsewhere" : null,
  contactId: contacts[i * 3]?.id,
  companyId: i % 4 === 0 ? companies[(i / 4) % 3]?.id : null,
  ownerId: owner.id,
  isAutomatic: i === 1 || i === 3,
  createdAt: ago((hours + 5) * HOUR),
  updatedAt: ago(hours * HOUR),
}));
const TODO = [
  "Send the size chart",
  "Call about the delivery day",
  "Ask which colour",
  "Send the invoice",
  "Check the stock of olive",
  "Confirm the logo",
];
await insert("CrmCompany", companies);
await insert("CrmDeal", deals);
await insert(
  "CrmTask",
  DEALS.flatMap(([, , , , days], i) =>
    days === null
      ? []
      : [
          {
            id: id(),
            title: TODO[i % TODO.length],
            dueAt: new Date(now + days * 24 * HOUR + 2 * HOUR),
            isAllDay: true,
            assignedTo: owner.id,
            createdBy: owner.id,
            // Nobody is reminded of what is made up.
            remindedAt: ago(0),
            contactId: deals[i]?.contactId,
            dealId: deals[i]?.id,
            createdAt: ago(5 * HOUR),
            updatedAt: ago(5 * HOUR),
          },
        ],
  ),
);

// --- What the AI knows ------------------------------------------------------
const FAQS = [
  ["How can I pay?", "Bank transfer, QRIS, cards, and cash on delivery in Java."],
  ["Do you do wholesale?", "Yes, from 20 pieces. Ask us for this season's price list."],
  ["Which size should I take?", "Tell us your height and weight. Between two sizes, take the larger one: linen is cut to fall loose."],
  ["When is the white shirt back?", "The white one is back next Tuesday, in every size."],
]; // prettier-ignore
const DOCUMENTS = [
  ["Size guide", "All sizes are measured flat, in centimetres.\n\nS: chest 52, length 68\nM: chest 55, length 70\nL: chest 58, length 72\nXL: chest 61, length 74\n\nLinen gives a little after the first wash. Between two sizes, take the larger one."],
  ["Delivery and couriers", "Orders paid before 2 pm ship the same day, Monday to Saturday.\n\nJava: 2 to 3 days. Elsewhere in Indonesia: 4 to 6 days. Singapore and Malaysia: 5 to 8 days.\n\nEvery parcel has a tracking number, which we send as soon as the courier has it."],
  ["Exchanges and returns", "Within 7 days of delivery, unworn and with its tags.\n\nA wrong or damaged item is ours to pay for, both ways. For another size, the customer pays the return shipping.\n\nRefunds go back the way they were paid, in two working days."],
  ["Linen care", "Wash cold on a gentle cycle, with like colours.\n\nDry in the shade, never in the dryer. Iron while it is still a little damp.\n\nCreases are part of it."],
  ["Wholesale terms", "From 20 pieces, mixed sizes and colours.\n\nHalf when you order, half before it ships. Production takes 14 days."],
]; // prettier-ignore
const knowledge = (
  type: string,
  title: string,
  content: string,
  n: number,
) => ({
  id: id(),
  type,
  title,
  question: type === "FAQ" ? title : null,
  content,
  vectorStatus: "INDEXED",
  chunkCount: 1,
  charLength: content.length,
  createdById: owner.id,
  createdAt: ago((n + 1) * 20 * HOUR),
  updatedAt: ago((n + 1) * 20 * HOUR),
});
await insert("CrmKnowledgeDocument", [
  ...FAQS.map(([title, text], n) =>
    knowledge("FAQ", title as string, text as string, n),
  ),
  ...DOCUMENTS.map(([title, text], n) =>
    knowledge("DOCUMENT", title as string, text as string, n),
  ),
]);

// --- Snippets and templates -------------------------------------------------
const SNIPPETS = [
  ["Payment details", "pay", "You can pay by bank transfer or QRIS. Send the receipt here and we pack it right away."],
  ["Where it is", "track", "Your parcel is with the courier. Here is the tracking number: [number]"],
  ["Size help", "size", "Tell me your height and weight and I'll suggest a size."],
  ["Thank you", "thanks", "Thank you for shopping with us. If anything is not right, write to us here."],
]; // prettier-ignore
await insert(
  "CrmSnippet",
  SNIPPETS.map(([title, shortcut, content], n) => ({
    id: id(),
    title,
    shortcut: `${shortcut}`,
    content,
    createdById: owner.id,
    createdAt: ago((n + 1) * HOUR),
    updatedAt: ago((n + 1) * HOUR),
  })),
);

const TEMPLATES = [
  ["new_collection", "New collection", "MARKETING", "Hi {{name}}, the new linen is here. You bought from us before, so you see it first.", ["name"], "Senja, linen from Bandung", "See the collection"],
  ["order_shipped", "Order shipped", "UTILITY", "Hi {{name}}, your order {{order}} is on its way. Track it with {{tracking}}.", ["name", "order", "tracking"], null, "Track it"],
  ["back_in_stock", "Back in stock", "MARKETING", "The {{item}} you asked about is back in your size, {{name}}.", ["item", "name"], null, "Order it"],
  ["payment_reminder", "Payment reminder", "UTILITY", "Hi {{name}}, we are holding order {{order}} for you until tomorrow evening.", ["name", "order"], null, "Pay now"],
] as const; // prettier-ignore
const templates = TEMPLATES.map(
  ([name, displayName, category, bodyText, vars, footerText, button], n) => ({
    id: id(),
    name,
    displayName,
    category,
    language: "en",
    status: n === 3 ? "PENDING" : "APPROVED",
    bodyText,
    bodyVariables: list([...vars]),
    footerText,
    buttons: [{ type: "URL", text: button, url: "https://senja.example" }],
    channelId: channelOf.WHATSAPP,
    createdById: owner.id,
    createdAt: ago((n + 1) * 30 * HOUR),
    updatedAt: ago((n + 1) * 30 * HOUR),
  }),
);
await insert("CrmTemplate", templates);

// --- Campaigns --------------------------------------------------------------
const onWhatsapp = contacts.filter((row) => row.category === "WHATSAPP");
const CAMPAIGNS = [
  ["December linen", 0, "COMPLETED", 1, [0.7, 0.18, 0.06, 0.06]],
  ["White shirts are back", 2, "COMPLETED", 4, [0.6, 0.28, 0.07, 0.05]],
  [
    "Early access for repeat buyers",
    0,
    "COMPLETED",
    11,
    [0.8, 0.14, 0.03, 0.03],
  ],
] as const;
for (const [name, template, status, days, share] of CAMPAIGNS) {
  const people = onWhatsapp;
  const began = ago(days * 24 * HOUR);
  const STATUS = ["READ", "DELIVERED", "SENT", "FAILED"] as const;
  const outcome = people.map((_, i) => {
    let left = (i + 0.5) / people.length;
    for (const [n, part] of share.entries()) {
      if (left < part) return STATUS[n] as string;
      left -= part;
    }
    return "READ";
  });
  const many = (one: string) => outcome.filter((s) => s === one).length;
  const broadcastId = id();
  await insert("CrmBroadcast", [
    {
      id: broadcastId,
      name,
      templateId: templates[template]?.id,
      channelId: channelOf.WHATSAPP,
      status,
      totalRecipients: people.length,
      readCount: many("READ"),
      deliveredCount: many("DELIVERED"),
      sentCount: many("SENT"),
      failedCount: many("FAILED"),
      startedAt: began,
      completedAt: new Date(began.getTime() + 4 * MINUTE),
      createdById: owner.id,
      createdAt: began,
      updatedAt: began,
    },
  ]);
  await insert(
    "CrmBroadcastRecipient",
    people.map((person, i) => ({
      id: id(),
      broadcastId,
      contactId: person.id,
      status: outcome[i],
      sentAt: outcome[i] === "FAILED" ? null : began,
      readAt: outcome[i] === "READ" ? began : null,
      errorMessage: outcome[i] === "FAILED" ? "Not on WhatsApp" : null,
      createdAt: began,
      updatedAt: began,
    })),
  );
}

console.log(
  `Added ${contacts.length} contacts, ${messages.length} messages, ${templates.length} templates.`,
);
await sql.end();
