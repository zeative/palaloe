import { z } from "zod";
import {
  CRM_INSTAGRAM_USERNAME_PATTERN,
  CRM_TEXT_MAX,
  CRM_WHATSAPP_DIGITS_PATTERN,
  type TCrmPlatform,
} from "./crm";
import { DEAL_AMOUNT_MAX, DEAL_NAME_MAX, DEAL_STATUSES } from "./deals";
import { daySchema, FIELD_KINDS, FIELD_TEXT_MAX } from "./fields";
import { normalizeWhatsappNumber } from "./phone";
import { TASK_TITLE_MAX } from "./tasks";

/**
 * The open API, for a company's own systems: what comes out of it, what goes in, and
 * what a webhook carries, which is the same. It is a promise to programs we never see:
 * things are added to it, and nothing in it is renamed or taken away within a version.
 * Everything goes by the names the shop uses, not by our ids.
 */

export const OPEN_BASE = "/v1";
export const OPEN_BATCH_MAX = 200;
export const OPEN_PAGE_MAX = 100;

/** Named in the OpenAPI file. */
export const openShapes = z.registry<{ id: string }>();
const shape = <T extends z.ZodType>(id: string, schema: T): T => {
  openShapes.add(schema, { id });
  return schema;
};

export const OPEN_CHANNELS = [
  "whatsapp",
  "instagram",
  "tiktok",
  "tiktok_shop",
  "shopee",
  "email",
  "web",
  "discord",
  "facebook",
  "threads",
] as const;
export type TOpenChannel = (typeof OPEN_CHANNELS)[number];
export const openChannelOf = (platform: TCrmPlatform): TOpenChannel =>
  platform.toLowerCase() as TOpenChannel;

// --- What comes out -------------------------------------------------------------------

const at = z.string().describe("Like 2026-12-28T07:00:00.000Z");
const ownFields = z
  .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
  .describe("The shop's own fields, by name");

export const openContactSchema = shape(
  "Contact",
  z.object({
    id: z.string(),
    externalId: z.string().nullable().describe("Your own ID for them"),
    name: z.string(),
    channel: z.enum(OPEN_CHANNELS).describe("Where they were first met"),
    phone: z
      .string()
      .nullable()
      .describe("WhatsApp, in international digits: 6281234567890"),
    email: z.string().nullable(),
    instagram: z.string().nullable().describe("Username, without @"),
    discord: z.string().nullable().describe("Username, without @"),
    threads: z.string().nullable().describe("Username, without @"),
    stage: z.string().nullable(),
    tags: z.array(z.string()),
    company: z.string().nullable(),
    owner: z.string().nullable().describe("Email of who looks after them"),
    fields: ownFields,
    createdAt: at,
    updatedAt: at,
  })
);
export type TOpenContact = z.infer<typeof openContactSchema>;

export const OPEN_CHAT_STATUSES = ["ai", "team", "ended"] as const;
export const openChatSchema = shape(
  "Chat",
  z.object({
    id: z.string(),
    contactId: z.string(),
    channel: z.enum(OPEN_CHANNELS),
    account: z
      .object({ id: z.string(), name: z.string() })
      .describe("Which of the shop's accounts"),
    status: z.enum(OPEN_CHAT_STATUSES).describe("Who answers there now"),
    assignedTo: z.string().nullable().describe("Email of who has it"),
    handedOver: z
      .object({ reason: z.string().nullable(), at: at.nullable() })
      .nullable()
      .describe("Set while the AI gave it to the team"),
    lastMessageAt: at,
    createdAt: at,
  })
);
export type TOpenChat = z.infer<typeof openChatSchema>;

export const openMessageSchema = shape(
  "Message",
  z.object({
    id: z.string(),
    chatId: z.string(),
    from: z.enum(["customer", "ai", "team", "automation"]),
    author: z.string().nullable().describe("In a group: who of them wrote it"),
    text: z.string(),
    isDoubtful: z
      .boolean()
      .describe(
        "An email that may not be from them: its sender could not be confirmed, or it was sent by someone else"
      ),
    file: z
      .object({
        type: z.string().describe("image, video, audio, document, sticker"),
        name: z.string().nullable(),
        mimeType: z.string().nullable(),
      })
      .nullable()
      .describe("Get it at /v1/messages/{id}/file"),
    status: z
      .enum(["pending", "sent", "delivered", "read", "failed"])
      .nullable()
      .describe("Null for what a customer wrote"),
    problem: z.string().nullable().describe("Why it was not delivered"),
    at,
  })
);
export type TOpenMessage = z.infer<typeof openMessageSchema>;

export const openDealSchema = shape(
  "Deal",
  z.object({
    id: z.string(),
    externalId: z.string().nullable().describe("Your own ID for it"),
    name: z.string(),
    amount: z.number().nullable(),
    currency: z.string(),
    status: z.enum(DEAL_STATUSES),
    stage: z.string().nullable(),
    contactId: z.string().nullable(),
    company: z.string().nullable(),
    owner: z.string().nullable().describe("Email"),
    closeOn: z.string().nullable().describe("Like 2026-12-30"),
    lostReason: z.string().nullable(),
    fields: ownFields,
    createdAt: at,
    updatedAt: at,
    closedAt: at.nullable(),
  })
);
export type TOpenDeal = z.infer<typeof openDealSchema>;

export const openTaskSchema = shape(
  "Task",
  z.object({
    id: z.string(),
    title: z.string(),
    dueAt: at.nullable(),
    isAllDay: z.boolean(),
    doneAt: at.nullable(),
    contactId: z.string().nullable(),
    dealId: z.string().nullable(),
    assignedTo: z.string().nullable().describe("Email"),
    createdAt: at,
  })
);
export type TOpenTask = z.infer<typeof openTaskSchema>;

/** Only in a webhook: a call is read back as a message of its chat. */
export type TOpenCall = {
  id: string;
  chatId: string;
  contactId: string;
  direction: "in" | "out";
  outcome: string | null;
  seconds: number;
  /** "ai", or the email of who was on it. */
  answeredBy: string | null;
  /** What was said, when the AI was on it. */
  lines: { from: "customer" | "us"; text: string }[];
};

const openField = z.object({
  name: z.string(),
  kind: z.enum(FIELD_KINDS),
  options: z.array(z.string()),
});
export const openOptionsSchema = shape(
  "Options",
  z.object({
    stages: z.array(z.string()),
    dealStages: z.array(z.string()),
    tags: z.array(z.string()),
    fields: z.object({
      contact: z.array(openField),
      company: z.array(openField),
      deal: z.array(openField),
    }),
    currency: z.string(),
    team: z.array(z.object({ name: z.string(), email: z.string() })),
    accounts: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        channel: z.enum(OPEN_CHANNELS),
      })
    ),
  })
);
export type TOpenOptions = z.infer<typeof openOptionsSchema>;

export const openErrorSchema = shape(
  "Error",
  z.object({
    error: z.string().describe("What to do about it, in a sentence"),
    fields: z.array(z.object({ field: z.string(), message: z.string() })),
  })
);
export type TOpenError = z.infer<typeof openErrorSchema>;

/** `next` goes in `after` for the ones that follow; null: that was all. */
export const openListOf = <T extends z.ZodType>(item: T) =>
  z.object({ entries: z.array(item), next: z.string().nullable() });
export type TOpenList<T> = { entries: T[]; next: string | null };

/** Whose doing something was. */
export type TOpenDoer = {
  type: "customer" | "team" | "ai" | "automation" | "api";
  /** Email of someone on the team, or the name of an API key. */
  name: string | null;
};
/** What a webhook is sent. */
export type TOpenEvent = {
  id: string;
  type: string;
  at: string;
  by: TOpenDoer;
  data: Record<string, unknown>;
};

// --- What goes in ---------------------------------------------------------------------

const ownId = z.string().trim().min(1).max(200);
const label = z.string().trim().min(1).max(120);
const phone = z
  .string()
  .trim()
  .max(32)
  .transform(normalizeWhatsappNumber)
  .refine(
    (digits) => CRM_WHATSAPP_DIGITS_PATTERN.test(digits),
    "Not a phone number. Like 6281234567890"
  )
  .describe("With its country code: 6281234567890");
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .refine((text) => z.email().safeParse(text).success, "Not an email address");
const instagram = z
  .string()
  .trim()
  .transform((name) => name.replace(/^@/, ""))
  .refine(
    (name) => CRM_INSTAGRAM_USERNAME_PATTERN.test(name),
    "Not an Instagram username"
  );
const discord = z
  .string()
  .trim()
  .toLowerCase()
  .transform((name) => name.replace(/^@/, ""))
  .refine((name) => /^[a-z0-9._]{2,32}$/.test(name), "Not a Discord username");
const tags = z.array(z.string().trim().min(1).max(40)).max(20);
const values = z
  .record(
    z.string().max(64),
    z.union([
      z.string().max(FIELD_TEXT_MAX),
      z.number().finite(),
      z.boolean(),
      z.null(),
    ])
  )
  .describe("The shop's own fields, by name; null empties one");
const someone = email.describe("Email of someone on the team");
const moment = z.iso
  .datetime({ offset: true })
  .describe("Like 2026-12-30T14:00:00+07:00");

const contactChanges = {
  externalId: ownId.nullable().describe("Your own ID for them"),
  name: label,
  phone: phone.nullable(),
  email: email.nullable(),
  instagram: instagram.nullable(),
  stage: label.nullable().describe("By name"),
  tags: tags.describe("All of them; what is not in here is taken off"),
  addTags: tags,
  removeTags: tags,
  company: label.nullable().describe("By name; made when it is new"),
  owner: someone.nullable(),
  fields: values,
};
/** Left out stays as it is, null empties it. */
export const openChangeContactSchema = z.strictObject(contactChanges).partial();
export const openSaveContactSchema = z
  .strictObject(contactChanges)
  .partial()
  .refine(
    (who) => who.externalId || who.phone || who.email || who.instagram,
    "Say who it is: externalId, phone, email or instagram"
  );
export const openSaveContactsSchema = z.strictObject({
  contacts: z.array(z.unknown()).min(1).max(OPEN_BATCH_MAX),
});
export const openSavedContactsSchema = z.object({
  /** In the order they came. */
  results: z.array(
    z.union([
      z.object({ id: z.string(), isNew: z.boolean() }),
      z.object({ error: z.string() }),
    ])
  ),
});
export type TOpenSavedContacts = z.infer<typeof openSavedContactsSchema>;

/** Someone who is here already, by any one thing that is known of them. */
export const openWhoSchema = z
  .strictObject({
    id: ownId,
    externalId: ownId,
    phone,
    email,
    instagram,
    discord,
  })
  .partial()
  .refine(
    (who) => Object.values(who).filter(Boolean).length === 1,
    "One of id, externalId, phone, email, instagram or discord"
  );
export type TOpenWho = z.output<typeof openWhoSchema>;

const page = {
  after: z.string().max(64).optional().describe("`next` of the page before"),
  limit: z.coerce.number().int().min(1).max(OPEN_PAGE_MAX).default(50),
};
export const openContactsQuerySchema = z.object({
  externalId: ownId.optional(),
  phone: phone.optional(),
  email: email.optional(),
  instagram: instagram.optional(),
  discord: discord.optional(),
  tag: z.string().max(40).optional(),
  stage: label.optional(),
  updatedSince: moment.optional(),
  ...page,
});

export const openNoteSchema = z.strictObject({
  text: z.string().trim().min(1).max(5000),
});

const dealChanges = {
  externalId: ownId.nullable().describe("Your own ID for it"),
  name: z.string().trim().min(1).max(DEAL_NAME_MAX),
  amount: z.number().min(0).max(DEAL_AMOUNT_MAX).nullable(),
  status: z.enum(DEAL_STATUSES),
  stage: label.describe("By name"),
  contact: openWhoSchema.nullable().describe("Whose it is"),
  company: label.nullable().describe("By name; made when it is new"),
  owner: someone.nullable(),
  closeOn: daySchema.nullable(),
  lostReason: z.string().trim().max(300).nullable(),
  fields: values,
};
export const openChangeDealSchema = z.strictObject(dealChanges).partial();
export const openSaveDealSchema = z
  .strictObject({
    ...dealChanges,
    name: dealChanges.name.describe("Only a new one has to have it"),
  })
  .partial();
export const openDealsQuerySchema = z.object({
  externalId: ownId.optional(),
  contactId: z.string().max(64).optional(),
  status: z.enum(DEAL_STATUSES).optional(),
  stage: label.optional(),
  updatedSince: moment.optional(),
  ...page,
});

const taskChanges = {
  title: z.string().trim().min(1).max(TASK_TITLE_MAX),
  dueAt: moment.nullable(),
  isAllDay: z.boolean(),
  contact: openWhoSchema.nullable().describe("Whom it is about"),
  dealId: z.string().max(64).nullable(),
  assignedTo: someone.nullable(),
};
export const openAddTaskSchema = z
  .strictObject(taskChanges)
  .partial()
  .required({ title: true });
export const openChangeTaskSchema = z
  .strictObject({ ...taskChanges, isDone: z.boolean() })
  .partial();
export const openTasksQuerySchema = z.object({
  contactId: z.string().max(64).optional(),
  dealId: z.string().max(64).optional(),
  isDone: z.enum(["true", "false"]).optional(),
  ...page,
});

export const openChatsQuerySchema = z.object({
  contactId: z.string().max(64).optional(),
  status: z.enum(OPEN_CHAT_STATUSES).optional(),
  ...page,
});
export const openChangeChatSchema = z
  .strictObject({
    status: z.enum(OPEN_CHAT_STATUSES).describe("Who answers from now on"),
    assignedTo: someone.nullable(),
  })
  .partial()
  .refine(
    (change) => Object.keys(change).length > 0,
    "Say what to change: status or assignedTo"
  );
export const openMessagesQuerySchema = z.object({
  before: z.string().max(64).optional().describe("`next` of the page before"),
  limit: page.limit,
});

export const openSendSchema = z
  .strictObject({
    chatId: z.string().max(64),
    to: openWhoSchema.describe("Instead of a chatId: whoever it is for"),
    text: z.string().trim().min(1).max(CRM_TEXT_MAX),
    template: z
      .strictObject({
        name: z.string().trim().min(1).max(512),
        language: z.string().trim().max(20).optional(),
        variables: z.record(z.string(), z.string().max(1024)).default({}),
      })
      .describe(
        "A WhatsApp template, for whoever has not written for a day. Meta has to have approved it, except on a number linked by its QR code"
      ),
  })
  .partial()
  .superRefine(({ chatId, to, text, template }, ctx) => {
    const one = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (!chatId === !to) one("to", "Give a chatId or to, one of the two");
    if (!text === !template)
      one("text", "Give a text or a template, one of the two");
  });

export const openMeSchema = z.object({
  name: z.string(),
  access: z.record(z.string(), z.enum(["none", "view", "edit"])),
  version: z.string(),
});
