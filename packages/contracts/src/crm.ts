/**
 * The inbox: WhatsApp, Instagram, email and marketplace (Shopee, TikTok Shop)
 * conversations answered by the shop's team. Enums mirror the `Crm*` enums in
 * apps/api/prisma/schema.prisma; the request schemas are what the `/crm`
 * routes validate.
 */
import { z } from "zod";
import { modelRefSchema } from "./ai-providers";
import {
  CRM_AI_AUDIENCES,
  callWordsSchema,
  resetWordSchema,
  type TCrmAiAudience,
  teamSchema,
} from "./ai-reach";
import { CALL_MODES, type TCallMode } from "./calls";
import type { TCompanyRef } from "./companies";
import type { TDealStage, TDealSum } from "./deals";
import { discordMentionsSchema, type TCrmDiscord } from "./discord";
import { FIELD_TEXT_MAX, fieldValuesSchema, type TFieldValues } from "./fields";
import { nativeSchema, type TShownNative } from "./native";
import { normalizeWhatsappNumber } from "./phone";
import type { TScan } from "./scan";

export const CRM_PLATFORMS = [
  "WHATSAPP",
  "INSTAGRAM",
  "WEB",
  "SHOPEE",
  "TIKTOK_SHOP",
  "EMAIL",
  "TIKTOK",
  "DISCORD",
  "FACEBOOK",
  "THREADS",
] as const;
export type TCrmPlatform = (typeof CRM_PLATFORMS)[number];

/**
 * Where an account is connected by signing in there: the marketplaces, and
 * TikTok itself. Their tokens rotate, and each has rules of its own.
 */
export const CRM_MARKETPLACE_PLATFORMS = [
  "SHOPEE",
  "TIKTOK_SHOP",
  "TIKTOK",
] as const;
export type TCrmMarketplacePlatform =
  (typeof CRM_MARKETPLACE_PLATFORMS)[number];

export const isCrmMarketplacePlatform = (
  platform: string
): platform is TCrmMarketplacePlatform =>
  (CRM_MARKETPLACE_PLATFORMS as readonly string[]).includes(platform);

/** What a platform is called on screen. */
export const CRM_PLATFORM_LABELS: Record<TCrmPlatform, string> = {
  WHATSAPP: "WhatsApp",
  INSTAGRAM: "Instagram",
  WEB: "Web",
  SHOPEE: "Shopee",
  TIKTOK_SHOP: "TikTok Shop",
  EMAIL: "Email",
  TIKTOK: "TikTok",
  DISCORD: "Discord",
  FACEBOOK: "Facebook",
  THREADS: "Threads",
};

/** What is written there is for everyone to read, the answers as well. */
export const isPublicPlatform = (platform: string) => platform === "THREADS";

export const CRM_MARKETPLACE_SHOP_STATUSES = [
  "ACTIVE",
  "REAUTH_REQUIRED",
  "DISCONNECTED",
] as const;
export type TCrmMarketplaceShopStatus =
  (typeof CRM_MARKETPLACE_SHOP_STATUSES)[number];

export const CRM_SENDERS = ["USER", "AI", "AGENT"] as const;
export type TCrmSender = (typeof CRM_SENDERS)[number];

export const CRM_CONVERSATION_STATUSES = [
  "AI_HANDLED",
  "ESCALATED",
  "AGENT_HANDLED",
  "RESOLVED",
] as const;
export type TCrmConversationStatus = (typeof CRM_CONVERSATION_STATUSES)[number];

export const CRM_DELIVERY_STATUSES = [
  "PENDING",
  "SENT",
  "DELIVERED",
  "READ",
  "FAILED",
] as const;
export type TCrmDeliveryStatus = (typeof CRM_DELIVERY_STATUSES)[number];

export const CRM_SNIPPET_CHANNELS = ["ALL", "WHATSAPP", "INSTAGRAM"] as const;
export type TCrmSnippetChannel = (typeof CRM_SNIPPET_CHANNELS)[number];

/** Attachment kinds an admin can send. Received messages can carry more. */
export const CRM_OUTBOUND_MEDIA_TYPES = [
  "image",
  "document",
  "video",
  "audio",
] as const;
export type TCrmOutboundMediaType = (typeof CRM_OUTBOUND_MEDIA_TYPES)[number];

/**
 * A WhatsApp number in international digits, any country: what Meta's `wa_id`
 * looks like. Numbers typed locally ("0812…") are normalized first.
 */
export const CRM_WHATSAPP_DIGITS_PATTERN = /^[1-9]\d{7,14}$/;

/** An Instagram username without "@": letters, digits, "." and "_". */
export const CRM_INSTAGRAM_USERNAME_PATTERN = /^[A-Za-z0-9._]{1,30}$/;

const httpsUrlSchema = z
  .url({ protocol: /^https$/, error: "Must be an https:// URL" })
  .max(2048);

/** The path of a file kept on this server; its first group is the key. */
export const OWN_FILE_PATTERN =
  /^\/crm\/files\/((?:attachments|templates)\/[0-9A-Za-z]{10,40}\.[a-z0-9]{2,5})$/;

/** What was uploaded here: a path of ours, or an address in the bucket. */
const fileUrlSchema = z.union(
  [httpsUrlSchema, z.string().regex(OWN_FILE_PATTERN)],
  { error: "Upload the file again" }
);

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

/** The longest text of a chat message, and of an email. */
export const CRM_TEXT_MAX = 4096;
export const CRM_EMAIL_TEXT_MAX = 20_000;
const TEXT_MAX: Partial<Record<TCrmPlatform, number>> = {
  EMAIL: CRM_EMAIL_TEXT_MAX,
  DISCORD: 2000,
  FACEBOOK: 2000,
  THREADS: 500,
};
export const textMaxOf = (platform: TCrmPlatform) =>
  TEXT_MAX[platform] ?? CRM_TEXT_MAX;

export const crmSendMessageSchema = z
  .strictObject({
    content: z.string().max(CRM_EMAIL_TEXT_MAX).default(""),
    senderType: z.enum(["AGENT", "AI"]).default("AGENT"),
    mediaUrl: fileUrlSchema.optional(),
    mediaType: z.enum(CRM_OUTBOUND_MEDIA_TYPES).optional(),
    mediaFilename: z.string().trim().max(255).optional(),
    mediaMimeType: z.string().trim().max(127).optional(),
    /** Recorded just now: it plays as a voice message, not as a music file. */
    isVoice: z.boolean().optional(),
    /** Instead of a file; only buttons go with a text, which they answer. */
    native: nativeSchema.optional(),
    quotedMessageId: z.string().trim().min(1).max(64).optional(),
    /** On Discord: who and what is tagged in it. */
    mentions: discordMentionsSchema.optional(),
    /** An email. Left out, it answers the last one: same subject, same people. */
    subject: z.string().trim().min(1).max(300).optional(),
    cc: z.array(z.email().max(254)).max(20).optional(),
  })
  .superRefine((value, ctx) => {
    const needsText = !value.native || value.native.type === "buttons";
    if (!value.content.trim() && !value.mediaUrl && needsText) {
      ctx.addIssue({
        code: "custom",
        path: ["content"],
        message: "Write a message or attach a file",
      });
    }
    if (value.native && value.mediaUrl) {
      ctx.addIssue({
        code: "custom",
        path: ["native"],
        message: "Send the file on its own",
      });
    }
    if (value.mediaUrl && !value.mediaType) {
      ctx.addIssue({
        code: "custom",
        path: ["mediaType"],
        message: "Required with mediaUrl",
      });
    }
  });
export type TCrmSendMessageRequest = z.input<typeof crmSendMessageSchema>;

export const crmEditMessageSchema = z.strictObject({
  content: z.string().trim().min(1).max(4096),
});
export type TCrmEditMessageRequest = z.input<typeof crmEditMessageSchema>;
/** WhatsApp takes a changed text this long, and a deletion this long. */
export const CRM_EDIT_WINDOW_MS = 15 * 60_000;
export const CRM_DELETE_WINDOW_MS = 48 * 60 * 60_000;

export const crmUpdateConversationStatusSchema = z.strictObject({
  status: z.enum(CRM_CONVERSATION_STATUSES),
  /** Omitted keeps the assignee; null or "" clears it. */
  assignedTo: z.string().trim().max(64).nullable().optional(),
});
export type TCrmUpdateConversationStatusRequest = z.infer<
  typeof crmUpdateConversationStatusSchema
>;

/** Which threads a list shows, besides its other filters. */
export const CRM_CONVERSATION_QUEUES = [
  /** Assigned to the caller and not ended. */
  "mine",
  /** Waiting for a person to take it: handed over or with the team, and nobody's. */
  "unassigned",
  /** With the AI. */
  "ai",
] as const;
export type TCrmConversationQueue = (typeof CRM_CONVERSATION_QUEUES)[number];

export type TCrmConversationCounts = {
  /** Threads per queue on the channel or account asked for, or on all of them. */
  queues: Record<TCrmConversationQueue, number>;
  /** What each channel has waiting, whatever channel was asked for. */
  platforms: Record<TCrmPlatform, TCrmWaiting>;
  /** The same by account; left out where nothing waits. */
  accounts: Record<string, TCrmWaiting>;
};
export type TCrmWaiting = { unread: number; escalated: number };

/** Who the team's own reactions are stored under. */
export const CRM_TEAM_REACTION_SENDER = "business";

/**
 * WhatsApp and Instagram allow free replies for this long after the customer's
 * last message. Marketplaces have no such window.
 */
export const CRM_REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;

/** What the agent wants from the draft, if anything beyond "answer them". */
export const crmDraftSchema = z.strictObject({
  /** The composer's text so far: the AI builds on it instead of starting over. */
  draft: z.string().trim().max(4096).optional(),
});
export type TCrmDraftRequest = z.infer<typeof crmDraftSchema>;

/** A reply the AI suggests. It is not stored or sent. */
export type TCrmDraft = {
  text: string;
  sources: TCrmMessageSource[];
};

/** The answer the AI should have given, saved as an FAQ it can use next time. */
export const crmCorrectionSchema = z.strictObject({
  question: z.string().trim().min(1).max(500),
  answer: z.string().trim().min(1).max(4096),
});
export type TCrmCorrectionRequest = z.infer<typeof crmCorrectionSchema>;

/** One emoji reacts; an empty string removes our reaction. */
export const crmReactionSchema = z.strictObject({
  emoji: z.string().trim().max(16),
});
export type TCrmReactionRequest = z.infer<typeof crmReactionSchema>;

const crmTagsSchema = z
  .array(z.string().trim().min(1).max(40))
  .max(20)
  .transform((tags) => [...new Set(tags)]);

const crmWhatsappSchema = z
  .string()
  .trim()
  .max(32)
  .transform((value) => normalizeWhatsappNumber(value))
  .refine((digits) => CRM_WHATSAPP_DIGITS_PATTERN.test(digits), {
    message:
      "Enter a WhatsApp number with its country code, e.g. +62 812 3456 7890",
  });

const crmInstagramUsernameSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/^@/, ""))
  .refine((value) => CRM_INSTAGRAM_USERNAME_PATTERN.test(value), {
    message: "Enter an Instagram username without @",
  });

const crmContactFields = {
  name: z.string().trim().min(1).max(120),
  category: z.enum(["WHATSAPP", "INSTAGRAM", "EMAIL"]),
  noWhatsapp: crmWhatsappSchema.nullable().optional(),
  instagramUsername: crmInstagramUsernameSchema.nullable().optional(),
  email: z.email().max(254).nullable().optional(),
  tags: crmTagsSchema.optional(),
  stageId: z.string().max(64).nullable().optional(),
  companyId: z.string().max(64).nullable().optional(),
  /** User id of who looks after them. */
  ownerId: z.string().max(64).nullable().optional(),
  fields: fieldValuesSchema.optional(),
};

export const crmCreateContactSchema = z
  .strictObject(crmContactFields)
  .superRefine((value, ctx) => {
    if (value.category === "EMAIL" && !value.email) {
      ctx.addIssue({
        code: "custom",
        path: ["email"],
        message: "Enter an email address",
      });
    }
    if (value.category === "WHATSAPP" && !value.noWhatsapp) {
      ctx.addIssue({
        code: "custom",
        path: ["noWhatsapp"],
        message: "Enter a WhatsApp number",
      });
    }
    if (value.category === "INSTAGRAM" && !value.instagramUsername) {
      ctx.addIssue({
        code: "custom",
        path: ["instagramUsername"],
        message: "Enter an Instagram username",
      });
    }
  });
export type TCrmCreateContactRequest = z.infer<typeof crmCreateContactSchema>;

/** Every key optional; an omitted key leaves the column as it is. */
export const crmUpdateContactSchema = z
  .strictObject(crmContactFields)
  .partial();
export type TCrmUpdateContactRequest = z.infer<typeof crmUpdateContactSchema>;

/** As many as one change is made to at once. */
export const CRM_BULK_MAX = 2000;
/**
 * One change to many contacts. Without `ids` it is everyone the query matches, the same
 * as the list's: then `count` is how many whoever asks saw, and more than that is refused.
 */
export const crmBulkContactsSchema = z.strictObject({
  ids: z.array(z.string().min(1).max(64)).min(1).max(CRM_BULK_MAX).optional(),
  count: z.number().int().min(1),
  change: z.union([
    z.strictObject({ stageId: z.string().min(1).max(64) }),
    z.strictObject({ ownerId: z.string().min(1).max(64).nullable() }),
    z.strictObject({ addTag: z.string().trim().min(1).max(40) }),
    z.strictObject({ removeTag: z.string().trim().min(1).max(40) }),
    z.strictObject({ isDeleted: z.literal(true) }),
  ]),
});
export type TCrmBulkContactsRequest = z.input<typeof crmBulkContactsSchema>;
/** How many it was done to. */
export type TCrmBulkResult = { count: number };

/** How many contacts one import request brings; a long file takes several. */
export const CRM_IMPORT_ROWS = 1000;
/** Rows are checked one by one, so a bad one does not hold up the rest. */
export const crmImportContactsSchema = z.strictObject({
  rows: z
    .array(
      z.strictObject({
        name: z.string().max(300),
        phone: z.string().max(60).optional(),
        instagram: z.string().max(60).optional(),
        email: z.string().max(300).optional(),
        tags: z.array(z.string().max(100)).max(50).optional(),
        /** By its name: one that is not here yet is made. */
        company: z.string().max(300).optional(),
        /** By the field's id, as it stands in the file. */
        fields: z
          .record(z.string().max(64), z.string().max(FIELD_TEXT_MAX))
          .optional(),
      })
    )
    .min(1)
    .max(CRM_IMPORT_ROWS),
  /** Contacts that are here already: left as they are, or filled in anew. */
  known: z.enum(["keep", "update"]).default("keep"),
});
export type TCrmImportContactsRequest = z.input<typeof crmImportContactsSchema>;
export type TCrmImportResult = {
  added: number;
  updated: number;
  /** Here already, and kept. */
  kept: number;
  /** Without a number or username that can be used. */
  invalid: number;
};

/** Which account to write to them from; left out, where they were last. */
export const crmContactChatSchema = z.strictObject({
  channelId: z.string().max(64).optional(),
});
export type TCrmContactChatRequest = z.input<typeof crmContactChatSchema>;

export const crmPhoneContactsSchema = z.strictObject({
  channelId: z.string().max(64),
});
/** What a linked phone's address book has. */
export type TCrmPhoneBook = {
  channelId: string;
  name: string;
  phone: string | null;
  /** Saved on the phone by name. */
  saved: number;
  /** Of those, not here yet. */
  isNew: number;
};

export const crmSnippetAttachmentSchema = z.strictObject({
  url: fileUrlSchema,
  type: z.enum(["image", "document"]),
  name: z.string().trim().min(1).max(255),
  size: z
    .number()
    .int()
    .min(0)
    .max(100 * 1024 * 1024),
  mimeType: z.string().trim().max(127).nullable().optional(),
});
export type TCrmSnippetAttachment = z.infer<typeof crmSnippetAttachmentSchema>;

export const crmSaveSnippetSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  shortcut: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9_-]{0,39}$/, {
      message: "Use 1–40 letters, digits, - or _, e.g. ongkir",
    }),
  content: z.string().trim().max(4096).default(""),
  attachments: z.array(crmSnippetAttachmentSchema).max(10).default([]),
  channel: z.enum(CRM_SNIPPET_CHANNELS).default("ALL"),
});
export type TCrmSaveSnippetRequest = z.input<typeof crmSaveSnippetSchema>;

// ---------------------------------------------------------------------------
// Templates and campaigns
// ---------------------------------------------------------------------------

export const CRM_TEMPLATE_STATUSES = [
  "DRAFT",
  "PENDING",
  "APPROVED",
  "REJECTED",
  "PAUSED",
  "DISABLED",
] as const;
export type TCrmTemplateStatus = (typeof CRM_TEMPLATE_STATUSES)[number];

export const CRM_TEMPLATE_CATEGORIES = [
  "MARKETING",
  "UTILITY",
  "AUTHENTICATION",
] as const;
export type TCrmTemplateCategory = (typeof CRM_TEMPLATE_CATEGORIES)[number];

export const CRM_TEMPLATE_HEADER_TYPES = [
  "TEXT",
  "IMAGE",
  "VIDEO",
  "DOCUMENT",
] as const;
export type TCrmTemplateHeaderType = (typeof CRM_TEMPLATE_HEADER_TYPES)[number];

export const CRM_TEMPLATE_BUTTON_TYPES = [
  "QUICK_REPLY",
  "URL",
  "PHONE_NUMBER",
] as const;

export const CRM_BROADCAST_STATUSES = [
  "DRAFT",
  "QUEUED",
  "RUNNING",
  "COMPLETED",
  "FAILED",
  "PAUSED",
  "CANCELED",
] as const;
export type TCrmBroadcastStatus = (typeof CRM_BROADCAST_STATUSES)[number];

/**
 * Seconds between two messages of a campaign from a number linked by its QR code.
 * WhatsApp blocks those for writing to many who never wrote to them, so these people
 * get theirs a good deal slower.
 */
export const CRM_PHONE_PACE = { known: 6, stranger: 20 } as const;

export const CRM_RECIPIENT_STATUSES = [
  "PENDING",
  "SENT",
  "DELIVERED",
  "READ",
  "FAILED",
  "SKIPPED",
] as const;
export type TCrmRecipientStatus = (typeof CRM_RECIPIENT_STATUSES)[number];

/** Meta's limits on a template's parts. */
export const CRM_TEMPLATE_LIMITS = {
  body: 1024,
  header: 60,
  footer: 60,
  buttons: 10,
  buttonText: 25,
  variables: 20,
  variableName: 40,
} as const;

/** `{{name}}` placeholders in a template body, first appearance first. */
export function crmTemplateVariables(body: string): string[] {
  const names = [...body.matchAll(/\{\{([^}]+)\}\}/g)].map((m) => m[1]);
  return [...new Set(names)];
}

/** Values a campaign can fill a variable with from each contact. */
export const CRM_CONTACT_VARIABLES = [
  "{{contact.name}}",
  "{{contact.email}}",
  "{{contact.noWhatsapp}}",
] as const;

/** Text that is optional: blank and absent both mean "none". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const crmTemplateButtonSchema = z
  .object({
    type: z.enum(CRM_TEMPLATE_BUTTON_TYPES),
    text: z.string().trim().min(1).max(CRM_TEMPLATE_LIMITS.buttonText),
    url: optionalText(2000),
    phone_number: optionalText(20),
  })
  .superRefine((button, ctx) => {
    if (button.type === "URL" && !/^https?:\/\/\S+$/.test(button.url ?? "")) {
      ctx.addIssue({
        code: "custom",
        path: ["url"],
        message: "A link button needs a URL starting with https://",
      });
    }
    if (
      button.type === "PHONE_NUMBER" &&
      !/^\+?[1-9]\d{6,14}$/.test(button.phone_number ?? "")
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["phone_number"],
        message: "A call button needs a number with its country code",
      });
    }
  })
  .transform((button) => ({
    type: button.type,
    text: button.text,
    ...(button.type === "URL" ? { url: button.url as string } : {}),
    ...(button.type === "PHONE_NUMBER"
      ? { phone_number: button.phone_number as string }
      : {}),
  }));
export type TCrmTemplateButton = z.output<typeof crmTemplateButtonSchema>;

/**
 * Creating and editing a template send the whole form: a key left out of an
 * edit clears that part. `name` and `bodyVariables` are derived on the server.
 */
export const crmSaveTemplateSchema = z
  .object({
    displayName: z.string().trim().min(1).max(120),
    name: z.string().trim().max(512).optional(),
    category: z.enum(CRM_TEMPLATE_CATEGORIES).default("MARKETING"),
    language: z
      .string()
      .trim()
      .regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, {
        message: "Use a Meta language code, e.g. id or en_US",
      })
      .default("id"),
    channelId: z.string().trim().min(1).max(64),
    headerType: z.enum(CRM_TEMPLATE_HEADER_TYPES).nullish(),
    headerText: optionalText(CRM_TEMPLATE_LIMITS.header),
    headerMediaUrl: fileUrlSchema.nullish().or(z.literal("")),
    headerMediaHandle: optionalText(2048),
    bodyText: z.string().trim().min(1).max(CRM_TEMPLATE_LIMITS.body),
    bodyVariables: z.array(z.string()).optional(),
    bodySample: z.record(z.string(), z.string().trim().max(200)).nullish(),
    footerText: optionalText(CRM_TEMPLATE_LIMITS.footer),
    buttons: z
      .array(crmTemplateButtonSchema)
      .max(CRM_TEMPLATE_LIMITS.buttons)
      .default([]),
  })
  .superRefine((value, ctx) => {
    const variables = crmTemplateVariables(value.bodyText);
    if (variables.length > CRM_TEMPLATE_LIMITS.variables) {
      ctx.addIssue({
        code: "custom",
        path: ["bodyText"],
        message: `Use at most ${CRM_TEMPLATE_LIMITS.variables} variables`,
      });
    }
    if (
      variables.some(
        (name) => !name.trim() || name.length > CRM_TEMPLATE_LIMITS.variableName
      )
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["bodyText"],
        message: `Name each variable, in at most ${CRM_TEMPLATE_LIMITS.variableName} characters`,
      });
    }
    if (value.headerType === "TEXT") {
      if (!value.headerText) {
        ctx.addIssue({
          code: "custom",
          path: ["headerText"],
          message: "Write the header, or pick no header",
        });
      } else if (value.headerText.includes("{{")) {
        ctx.addIssue({
          code: "custom",
          path: ["headerText"],
          message: "Variables go in the message, not the header",
        });
      }
    }
    if (
      value.headerType &&
      value.headerType !== "TEXT" &&
      !value.headerMediaUrl
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["headerMediaUrl"],
        message: "Upload the header file first",
      });
    }
  })
  .transform((value) => {
    const variables = crmTemplateVariables(value.bodyText);
    const media = value.headerType && value.headerType !== "TEXT";
    return {
      displayName: value.displayName,
      name: value.name || value.displayName,
      category: value.category,
      language: value.language,
      channelId: value.channelId,
      headerType: value.headerType ?? null,
      headerText: value.headerType === "TEXT" ? value.headerText : null,
      headerMediaUrl: media ? value.headerMediaUrl || null : null,
      headerMediaHandle: media ? value.headerMediaHandle : null,
      bodyText: value.bodyText,
      bodyVariables: variables,
      bodySample: Object.fromEntries(
        variables.map((name) => [name, value.bodySample?.[name] ?? ""])
      ),
      footerText: value.footerText,
      buttons: value.buttons,
    };
  });
export type TCrmSaveTemplateRequest = z.input<typeof crmSaveTemplateSchema>;
export type TCrmSaveTemplate = z.output<typeof crmSaveTemplateSchema>;

/**
 * Files a template header can carry: what WhatsApp sends as a header and
 * Meta's upload API takes, at WhatsApp's size limits (video capped lower).
 */
export const CRM_TEMPLATE_MEDIA = {
  "image/jpeg": { ext: "jpg", header: "IMAGE", maxBytes: 5 * 1024 * 1024 },
  "image/png": { ext: "png", header: "IMAGE", maxBytes: 5 * 1024 * 1024 },
  "video/mp4": { ext: "mp4", header: "VIDEO", maxBytes: 16 * 1024 * 1024 },
  "application/pdf": {
    ext: "pdf",
    header: "DOCUMENT",
    maxBytes: 16 * 1024 * 1024,
  },
} as const;
export type TCrmTemplateMediaType = keyof typeof CRM_TEMPLATE_MEDIA;

const CRM_TEMPLATE_MEDIA_TYPES = Object.keys(CRM_TEMPLATE_MEDIA) as [
  TCrmTemplateMediaType,
  ...TCrmTemplateMediaType[],
];

/** Asks for an upload URL; the file itself goes straight to storage. */
export const crmTemplateUploadSchema = z
  .strictObject({
    fileName: z.string().trim().min(1).max(255),
    contentType: z.enum(CRM_TEMPLATE_MEDIA_TYPES, {
      message: "Upload a JPG or PNG image, an MP4 video or a PDF",
    }),
    size: z.number().int().positive(),
    headerType: z.enum(["IMAGE", "VIDEO", "DOCUMENT"]).optional(),
  })
  .superRefine((value, ctx) => {
    const media = CRM_TEMPLATE_MEDIA[value.contentType];
    if (value.size > media.maxBytes) {
      ctx.addIssue({
        code: "custom",
        path: ["size"],
        message: `Keep the file under ${media.maxBytes / 1024 / 1024} MB`,
      });
    }
    if (value.headerType && value.headerType !== media.header) {
      ctx.addIssue({
        code: "custom",
        path: ["contentType"],
        message: `That file does not fit a ${value.headerType.toLowerCase()} header`,
      });
    }
  });
export type TCrmTemplateUploadRequest = z.infer<typeof crmTemplateUploadSchema>;

/** Files an agent can attach to a reply or a snippet, at WhatsApp's limits. */
export const CRM_UPLOAD_MEDIA = {
  "image/jpeg": { ext: "jpg", type: "image", maxBytes: 5 * 1024 * 1024 },
  "image/png": { ext: "png", type: "image", maxBytes: 5 * 1024 * 1024 },
  "video/mp4": { ext: "mp4", type: "video", maxBytes: 16 * 1024 * 1024 },
  "audio/mpeg": { ext: "mp3", type: "audio", maxBytes: 16 * 1024 * 1024 },
  "audio/mp4": { ext: "m4a", type: "audio", maxBytes: 16 * 1024 * 1024 },
  "audio/ogg": { ext: "ogg", type: "audio", maxBytes: 16 * 1024 * 1024 },
  "application/pdf": {
    ext: "pdf",
    type: "document",
    maxBytes: 25 * 1024 * 1024,
  },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    ext: "docx",
    type: "document",
    maxBytes: 25 * 1024 * 1024,
  },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
    ext: "xlsx",
    type: "document",
    maxBytes: 25 * 1024 * 1024,
  },
  "text/plain": { ext: "txt", type: "document", maxBytes: 25 * 1024 * 1024 },
  "text/csv": { ext: "csv", type: "document", maxBytes: 25 * 1024 * 1024 },
} as const satisfies Record<
  string,
  { ext: string; type: TCrmOutboundMediaType; maxBytes: number }
>;
export type TCrmUploadMediaType = keyof typeof CRM_UPLOAD_MEDIA;
const CRM_UPLOAD_TYPES = Object.keys(CRM_UPLOAD_MEDIA) as [
  TCrmUploadMediaType,
  ...TCrmUploadMediaType[],
];

export const crmUploadSchema = z
  .strictObject({
    fileName: z.string().trim().min(1).max(255),
    contentType: z.enum(CRM_UPLOAD_TYPES, {
      message:
        "Attach a JPG or PNG image, an MP4 video, an audio file, a PDF, Word or Excel file, or plain text",
    }),
    size: z.number().int().positive(),
  })
  .superRefine((value, ctx) => {
    const { maxBytes } = CRM_UPLOAD_MEDIA[value.contentType];
    if (value.size > maxBytes) {
      ctx.addIssue({
        code: "custom",
        path: ["size"],
        message: `Keep the file under ${maxBytes / 1024 / 1024} MB`,
      });
    }
  });
export type TCrmUploadRequest = z.infer<typeof crmUploadSchema>;

export type TCrmUpload = {
  /** PUT the file here, with its content type: a path of the API, or a bucket's address. */
  uploadUrl: string;
  /** What to call the file by from then on. */
  url: string;
  mediaType: TCrmOutboundMediaType;
};

/** A campaign's audience is either a contact filter or an imported list. */
const crmImportedContactSchema = z.object({
  phone: crmWhatsappSchema,
  name: optionalText(120),
});

export const crmPreviewImportSchema = z.strictObject({
  contacts: z.array(crmImportedContactSchema).min(1).max(10_000),
  /** Where it goes out from: a number linked by its QR code is told of strangers. */
  channelId: z.string().trim().min(1).max(64).optional(),
});
export type TCrmPreviewImportRequest = z.input<typeof crmPreviewImportSchema>;

export const crmCreateBroadcastSchema = z.object({
  name: z.string().trim().min(1).max(120),
  channelId: z.string().trim().min(1).max(64),
  templateId: z.string().trim().min(1).max(64),
  filterStages: z.array(z.string().max(64)).max(20).default([]),
  filterTags: crmTagsSchema.default([]),
  importedContacts: z.array(crmImportedContactSchema).max(10_000).optional(),
  /** From a number linked by its QR code: only whoever wrote to it before. */
  onlyKnown: z.boolean().default(false),
  /** { variable: "{{contact.name}}" | literal text } */
  variableMapping: z
    .record(
      z.string().max(CRM_TEMPLATE_LIMITS.variableName),
      z.string().trim().max(500)
    )
    .default({}),
  scheduledAt: z.coerce.date().optional(),
});
export type TCrmCreateBroadcastRequest = z.input<
  typeof crmCreateBroadcastSchema
>;

export const CRM_ANALYTICS_RANGES = [
  "today",
  "7",
  "30",
  "90",
  "month",
] as const;
export type TCrmAnalyticsRange = (typeof CRM_ANALYTICS_RANGES)[number];

/** What was written in one stretch of time, by whom. */
export type TCrmVolumePoint = {
  /** When the stretch starts. */
  at: string;
  incoming: number;
  ai: number;
  agent: number;
};

/** Everything the dashboard shows. */
export type TCrmOverview = {
  range: TCrmAnalyticsRange;
  since: string;
  generatedAt: string;
  kpis: {
    incomingMessages: number;
    /** Messages in as long a time right before it. */
    incomingBefore: number;
    activeConversations: number;
    aiReplies: number;
    agentReplies: number;
    aiReplyShare: number;
    agentReplyShare: number;
    openEscalations: number;
  };
  /** Hours for up to a week, a quarter of a day for a month, days beyond. */
  step: "hour" | "quarter" | "day";
  trend: TCrmVolumePoint[];
  /**
   * Customers' messages per weekday (Monday first) and hour, in store time,
   * over the last four weeks or the range when that is longer.
   */
  hours: number[][];
  platforms: { platform: string; count: number; share: number }[];
  escalations: {
    conversationId: string;
    platform: string;
    customerName: string;
    reason: string | null;
    at: string | null;
  }[];
  /** Null for whoever may not see deals, and before there was one. */
  deals: {
    currency: string;
    won: TDealSum;
    /** Won in as long a time right before it. */
    wonBefore: number;
    lost: number;
    /** What is open now, stage by stage. */
    stages: (TDealStage & TDealSum)[];
  } | null;
  /** Whether anyone has ever written, in this range or before it. */
  hasChats: boolean;
};

// ---------------------------------------------------------------------------
// AI: agents, defaults, knowledge base, per-channel settings
// ---------------------------------------------------------------------------

export const CRM_AGENT_TYPES = [
  "KNOWLEDGE",
  "CRM",
  "SUPPORT",
  "CUSTOM",
] as const;
export type TCrmAgentType = (typeof CRM_AGENT_TYPES)[number];

export const CRM_KNOWLEDGE_TYPES = ["DOCUMENT", "FAQ"] as const;
export type TCrmKnowledgeType = (typeof CRM_KNOWLEDGE_TYPES)[number];

export const CRM_VECTOR_STATUSES = [
  "PENDING",
  "INDEXED",
  "FAILED",
  "DISABLED",
] as const;
export type TCrmVectorStatus = (typeof CRM_VECTOR_STATUSES)[number];

export const CRM_REPLY_GUARD_MODES = ["OFF", "SHADOW", "ACTIVE"] as const;
export type TCrmReplyGuardMode = (typeof CRM_REPLY_GUARD_MODES)[number];

/** The customer's own, whichever that is. */
export const CRM_AI_LANGUAGE_AUTO = "auto";
export const CRM_AI_LANGUAGES = [CRM_AI_LANGUAGE_AUTO, "id", "en"] as const;

/**
 * What the AI may do while answering a customer. EXTERNAL tools run in
 * auto-replies; INTERNAL ones are kept for staff-only use. What it writes down with
 * `save_deal` and `remind_team` is for the team, and always about whoever it is
 * talking to.
 */
export const CRM_AI_TOOLS = [
  "search_products",
  "check_order",
  "save_deal",
  "remind_team",
  "escalate_to_human",
] as const;
export type TCrmAiTool = (typeof CRM_AI_TOOLS)[number];
export const CRM_AI_TOOL_ACCESS = ["INTERNAL", "EXTERNAL"] as const;

export const CRM_AI_LIMITS = {
  name: 120,
  description: 500,
  systemPrompt: 8000,
  message: 1000,
  knowledgeContext: 8000,
  forbiddenTopics: 2000,
  knowledgeTitle: 200,
  knowledgeQuestion: 500,
  /** Characters of one document; longer text is split into documents. */
  knowledgeContent: 100_000,
  /** Of a page on the web, which nobody can split. */
  knowledgePage: 400_000,
} as const;

const crmAiAgentFields = {
  name: z.string().trim().min(1).max(CRM_AI_LIMITS.name),
  description: optionalText(CRM_AI_LIMITS.description),
  agentType: z.enum(CRM_AGENT_TYPES),
  systemPrompt: z.string().trim().min(1).max(CRM_AI_LIMITS.systemPrompt),
  language: z.enum(CRM_AI_LANGUAGES),
  isFormal: z.boolean(),
  /** Two things to say go out as two messages, rather than as one. */
  splitsReplies: z.boolean(),
  /** Declines what has nothing to do with the shop. */
  staysOnTopic: z.boolean(),
  welcomeMessage: optionalText(CRM_AI_LIMITS.message),
  fallbackMessage: optionalText(CRM_AI_LIMITS.message),
  escalationMessage: optionalText(CRM_AI_LIMITS.message),
  knowledgeContext: optionalText(CRM_AI_LIMITS.knowledgeContext),
  forbiddenTopics: optionalText(CRM_AI_LIMITS.forbiddenTopics),
  isActive: z.boolean(),
  /** Null falls back to the AI defaults. */
  modelOverride: modelRefSchema
    .nullish()
    .or(z.literal(""))
    .transform((value) => value || null),
  temperatureOverride: z.number().min(0).max(2).nullish(),
  maxTokensOverride: z.number().int().min(50).max(4000).nullish(),
  ragEnabledOverride: z.boolean().nullish(),
};

export const crmCreateAiAgentSchema = z.strictObject({
  ...crmAiAgentFields,
  agentType: crmAiAgentFields.agentType.default("CUSTOM"),
  language: crmAiAgentFields.language.default(CRM_AI_LANGUAGE_AUTO),
  isFormal: crmAiAgentFields.isFormal.default(false),
  splitsReplies: crmAiAgentFields.splitsReplies.default(true),
  staysOnTopic: crmAiAgentFields.staysOnTopic.default(true),
  isActive: crmAiAgentFields.isActive.default(true),
});
export type TCrmCreateAiAgentRequest = z.input<typeof crmCreateAiAgentSchema>;

/** Any subset: Palaloe toggles `isActive` alone, for one. */
export const crmUpdateAiAgentSchema = z
  .strictObject(crmAiAgentFields)
  .partial();
export type TCrmUpdateAiAgentRequest = z.input<typeof crmUpdateAiAgentSchema>;

export const crmAiToolConfigSchema = z.strictObject({
  name: z.enum(CRM_AI_TOOLS),
  enabled: z.boolean(),
  accessLevel: z.enum(CRM_AI_TOOL_ACCESS),
  description: z.string().optional(),
  /** Read-only: false when the tool needs a store connection that is not set up. */
  available: z.boolean().optional(),
});
export type TCrmAiToolConfig = z.infer<typeof crmAiToolConfigSchema>;

export const crmUpdateAiConfigSchema = z
  .strictObject({
    defaultModel: modelRefSchema,
    defaultTemperature: z.number().min(0).max(2),
    defaultMaxTokens: z.number().int().min(50).max(4000),
    ragEnabled: z.boolean(),
    ragTopK: z.number().int().min(1).max(20),
    ragMinScore: z.number().min(0).max(1),
    maxHistoryMessages: z.number().int().min(0).max(50),
    /** Of the AI's answers in 24 hours, to one customer and to all. 0: no limit. */
    maxRepliesPerChat: z.number().int().min(0).max(10_000),
    /** The same, in one hour. */
    maxRepliesPerHour: z.number().int().min(0).max(10_000),
    /** To one group in 24 hours, where the two above are for each person in it. */
    maxRepliesPerGroup: z.number().int().min(0).max(100_000),
    maxRepliesPerDay: z.number().int().min(0).max(1_000_000),
    autoTitleEnabled: z.boolean(),
    /** The shop's own people: no limit, and theirs are all chats at once. */
    team: teamSchema,
    /** What someone writes to start over with it. */
    resetWord: resetWordSchema,
    /** It writes down what people tell about themselves. */
    remembers: z.boolean(),
    toolConfigs: z.array(crmAiToolConfigSchema).max(CRM_AI_TOOLS.length),
  })
  .partial();
export type TCrmUpdateAiConfigRequest = z.input<typeof crmUpdateAiConfigSchema>;

const knowledgeTitle = z
  .string()
  .trim()
  .min(1)
  .max(CRM_AI_LIMITS.knowledgeTitle);
const knowledgeContent = z
  .string()
  .trim()
  .min(1)
  .max(CRM_AI_LIMITS.knowledgeContent);

/** A page anyone can open. Where it leads is looked at when it is read. */
export const pageUrlSchema = z
  .string()
  .trim()
  .min(1, "Enter an address")
  .max(2000)
  .transform((text, ctx) => {
    const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(text)
      ? text
      : `https://${text}`;
    const url = URL.canParse(full) ? new URL(full) : null;
    const isFine =
      url &&
      /^https?:$/.test(url.protocol) &&
      url.hostname.includes(".") &&
      !url.username &&
      !url.password;
    if (!isFine) {
      ctx.addIssue({ code: "custom", message: "This is not an address" });
      return z.NEVER;
    }
    url.hash = "";
    return url.href;
  });

export const CRM_KNOWLEDGE_FILES_MAX = 5;
/** A photo or a file that goes with what was written, for the AI to send. */
export const crmKnowledgeFileSchema = z.strictObject({
  url: fileUrlSchema,
  /** What it is, in the shop's words: the AI picks it by this. */
  name: z.string().trim().min(1, "Say what it is").max(120),
  filename: z.string().trim().min(1).max(255),
  mimeType: z.enum(CRM_UPLOAD_TYPES),
});
export type TCrmKnowledgeFile = z.infer<typeof crmKnowledgeFileSchema>;
const knowledgeFiles = z
  .array(crmKnowledgeFileSchema)
  .max(CRM_KNOWLEDGE_FILES_MAX, `At most ${CRM_KNOWLEDGE_FILES_MAX} files`);

export const crmCreateKnowledgeSchema = z
  .strictObject({
    type: z.enum(CRM_KNOWLEDGE_TYPES),
    title: knowledgeTitle,
    /** Left out for a page: it is read from there, and again by itself. */
    content: knowledgeContent.optional(),
    url: pageUrlSchema.optional(),
    files: knowledgeFiles.default([]),
    question: optionalText(CRM_AI_LIMITS.knowledgeQuestion),
    isActive: z.boolean().default(true),
  })
  .superRefine((value, ctx) => {
    if (value.content === undefined && !value.url) {
      ctx.addIssue({
        code: "custom",
        path: ["content"],
        message: "Write what the AI should know",
      });
    }
    if (value.type === "FAQ" && value.url) {
      ctx.addIssue({
        code: "custom",
        path: ["url"],
        message: "An FAQ has no page of its own",
      });
    }
    if (value.type === "FAQ" && !value.question) {
      ctx.addIssue({
        code: "custom",
        path: ["question"],
        message: "An FAQ needs its question",
      });
    }
  });
export type TCrmCreateKnowledgeRequest = z.input<
  typeof crmCreateKnowledgeSchema
>;

/** What the AI would be given for this question, to see that it is found. */
export const crmSearchKnowledgeSchema = z.strictObject({
  question: z.string().trim().min(1).max(CRM_AI_LIMITS.knowledgeQuestion),
});
export type TCrmSearchKnowledgeRequest = z.input<
  typeof crmSearchKnowledgeSchema
>;
export type TCrmKnowledgeFound = {
  passages: {
    documentId: string;
    type: TCrmKnowledgeType;
    title: string;
    content: string;
    /** How sure it is, 0 to 1. */
    score: number;
    /** Sure enough for the AI to be given it. */
    isUsed: boolean;
  }[];
};

/** A photo or a scanned page, for the model to write out. */
export const crmReadKnowledgeSchema = z.strictObject({
  picture: z
    .string()
    .max(900_000)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/),
});
export type TCrmReadKnowledgeRequest = z.input<typeof crmReadKnowledgeSchema>;
export type TCrmKnowledgeRead = { text: string };

/** What is on a page, before it is added. */
export const crmLookAtPageSchema = z.strictObject({ url: pageUrlSchema });
export type TCrmPage = { url: string; title: string; text: string };

export const crmUpdateKnowledgeSchema = z
  .strictObject({
    title: knowledgeTitle,
    content: knowledgeContent,
    /** Another page, or null: from now on it is written here. */
    url: pageUrlSchema.nullable(),
    files: knowledgeFiles,
    question: optionalText(CRM_AI_LIMITS.knowledgeQuestion),
    isActive: z.boolean(),
  })
  .partial();
export type TCrmUpdateKnowledgeRequest = z.input<
  typeof crmUpdateKnowledgeSchema
>;

export const crmChannelAgentSchema = z.strictObject({
  /** Null runs the AI defaults on this channel. */
  agentConfigId: z.string().trim().min(1).max(64).nullable(),
});
export type TCrmChannelAgentRequest = z.infer<typeof crmChannelAgentSchema>;

export const crmChannelAutomationSchema = z
  .strictObject({
    chatbotEnabled: z.boolean(),
    replyGuardMode: z.enum(CRM_REPLY_GUARD_MODES),
    answersGroups: z.boolean(),
    answersNewGroups: z.boolean(),
    callWords: callWordsSchema,
    answersTo: z.enum(CRM_AI_AUDIENCES),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Send what is to change",
  });
export type TCrmChannelAutomationRequest = z.infer<
  typeof crmChannelAutomationSchema
>;

// ---------------------------------------------------------------------------
// Marketplace shops
// ---------------------------------------------------------------------------

export const crmMarketplaceAuthorizeSchema = z.strictObject({
  platform: z.enum(CRM_MARKETPLACE_PLATFORMS),
});
export type TCrmMarketplaceAuthorizeRequest = z.infer<
  typeof crmMarketplaceAuthorizeSchema
>;

/**
 * What the marketplace put on the redirect back to Palaloe, handed on by
 * Palaloe's callback page with the admin's session. `state` is the one the
 * API issued with the authorize URL; the API checks it before trading the
 * code for tokens.
 */
export const crmMarketplaceConnectSchema = z.strictObject({
  platform: z.enum(CRM_MARKETPLACE_PLATFORMS),
  state: z.string().trim().min(1).max(200),
  code: z.string().trim().min(1).max(1000),
  /** Shopee puts shop_id on the redirect; TikTok Shop does not. */
  shopId: z
    .string()
    .trim()
    .regex(/^\d{1,20}$/, "Expected a numeric shop id")
    .optional(),
});
export type TCrmMarketplaceConnectRequest = z.infer<
  typeof crmMarketplaceConnectSchema
>;

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

/** For accounts, stages and tags. Never saffron, which means "look here". */
export const COLOURS = [
  "pink",
  "blue",
  "lime",
  "orange",
  "violet",
  "teal",
  "coral",
  "stone",
] as const;
export type TColour = (typeof COLOURS)[number];

export const ACCOUNT_LABEL_MAX = 4;
export const crmChannelTagSchema = z.strictObject({
  label: z
    .string()
    .trim()
    .max(ACCOUNT_LABEL_MAX, "Four letters at most")
    .nullable()
    .transform((value) => value || null),
  colour: z.enum(COLOURS).nullable(),
});
export type TCrmChannelTagRequest = z.input<typeof crmChannelTagSchema>;

export const crmChannelTakesSchema = z.strictObject({
  groups: z.boolean().optional(),
  automatic: z.boolean().optional(),
  calls: z.enum(CALL_MODES).optional(),
});
export type TCrmChannelTakesRequest = z.input<typeof crmChannelTakesSchema>;

export type TCrmChannel = {
  id: string;
  name: string;
  type: TCrmPlatform;
  phone: string | null;
  instagramUsername: string | null;
  externalChannelId: string;
  /** The server has the credentials to send and receive here right now. */
  connected: boolean;
  /**
   * Replies go out from it now. Not when it is connected but stopped: signed
   * out on the phone, or its token was taken back (see `token.problem`).
   */
  canSend: boolean;
  /** A few letters to tell it from the others there; null: the app picks. */
  label: string | null;
  colour: TColour | null;
  /** Groups come in too, where there are any (canHaveGroups). */
  groups: boolean;
  /** Newsletters and notifications come in too. Only a mailbox gets any. */
  automatic: boolean;
  /** Who picks up when a customer calls. */
  calls: TCallMode;
  /** How its token is doing; null for marketplaces and what is not connected. */
  token: { expiresAt: string | null; problem: string | null } | null;
  /** Part of the sample shop: nothing sent here reaches anyone. */
  sample: boolean;
  lastUpdated: string;
  agentConfigId: string | null;
  agentConfig: { id: string; name: string } | null;
  chatbotEnabled: boolean;
  /** In its groups as well, when it is called: tagged, replied to, or by a word. */
  answersGroups: boolean;
  /** In groups that come later too. */
  answersNewGroups: boolean;
  /** What a message to it in a group starts with. */
  callWords: string[];
  /** Whose private chats go to it by themselves. */
  answersTo: TCrmAiAudience;
  replyGuardMode: TCrmReplyGuardMode;
  /** The connected shop behind a marketplace channel; null for Meta channels. */
  marketplace: TCrmMarketplaceShop | null;
  createdAt: string;
  updatedAt: string;
};

/** A connected marketplace shop as Palaloe sees it: never its tokens. */
export type TCrmMarketplaceShop = {
  platform: TCrmMarketplacePlatform;
  shopId: string;
  region: string | null;
  status: TCrmMarketplaceShopStatus;
  /** When the seller's consent ends; the shop must be reconnected before. */
  authorizationExpiresAt: string | null;
  accessTokenExpiresAt: string;
  lastError: string | null;
  lastRefreshedAt: string | null;
  lastSyncedAt: string | null;
};

/** What the API can do for each marketplace with the credentials it has. */
export type TCrmMarketplaceStatus = Record<
  TCrmMarketplacePlatform,
  {
    /** Its app's keys are in: shops can be connected. */
    configured: boolean;
    /** Pointed at the marketplace's sandbox rather than production. */
    sandbox: boolean;
    /** Public addresses the API was not given (WEB_URL, API_PUBLIC_URL). */
    missing: string[];
    /** Where the marketplace must push events (its app console asks). */
    webhookUrl: string | null;
    /** Where the marketplace sends the seller back after consent. */
    redirectUrl: string | null;
    /** Replies can be sent from Palaloe (Shopee: not until its chat API reference is read). */
    replies: boolean;
    /** The AI may answer buyers here (Shopee's rules forbid chatbot replies). */
    aiReplies: boolean;
  }
>;

export type TCrmContact = {
  id: string;
  name: string;
  /** A group, or a channel of a server: many people under one name, no customer. */
  isGroup: boolean;
  category: TCrmPlatform;
  /** Of the stages in TLabels. */
  stageId: string | null;
  noWhatsapp: string | null;
  instagramUsername: string | null;
  tiktokUsername: string | null;
  discordUsername: string | null;
  threadsUsername: string | null;
  /** The buyer's name on Shopee or TikTok Shop. */
  marketplaceUsername: string | null;
  email: string | null;
  tags: string[];
  company: TCompanyRef | null;
  /** User id of who looks after them. */
  ownerId: string | null;
  /** The team's own fields, by their id. */
  fields: TFieldValues;
  avatarUrl: string | null;
  /** The accounts they have a chat on, the latest first. Left out inside a chat. */
  channelIds?: string[];
  lastUpdated: string;
  createdAt: string;
  updatedAt: string;
};

export type TCrmMessageReaction = {
  emoji: string;
  senderId: string;
  senderName?: string;
};

/**
 * What an AI reply was based on: a knowledge-base entry it was given, or a
 * store lookup it made. Shown under the reply so the team can check it.
 */
export type TCrmMessageSource =
  | {
      type: "knowledge";
      documentId: string;
      kind: TCrmKnowledgeType;
      /** The document's title, or the FAQ's question. */
      title: string;
      /** How well it matched the question, 0..1. */
      score: number;
    }
  | { type: "tool"; name: TCrmAiTool }
  /** One of the company's own, by what it was called then. */
  | { type: "own-tool"; name: string };

export type TCrmEmail = {
  subject: string;
  /** Who else it went to. */
  cc: string[];
  /** It can be shown the way it was laid out, pictures and all. */
  hasOriginal: boolean;
  /** The mailbox could not confirm that it comes from who it says. */
  isForged?: boolean;
  /** The mailbox confirmed it. Neither of the two: it said nothing of it. */
  isConfirmed?: boolean;
  /** Who really sent it, when it says to answer someone else: a form on a website. */
  sentBy?: string;
};

/** Whether the customer wrote it, as far as anyone knows. */
export const isGenuineEmail = ({ isForged, sentBy }: TCrmEmail) =>
  !isForged && !sentBy;

/**
 * Who gets the answer to one as well. Anyone can put a third person on a mail in
 * somebody's name, so those only stay when it is known who wrote it.
 */
export const copiesOf = (email: TCrmEmail, sender: TCrmSender): string[] =>
  sender !== "USER" || (email.isConfirmed && isGenuineEmail(email))
    ? email.cc
    : [];

export type TCrmMessage = {
  id: string;
  conversationId: string;
  sender: TCrmSender;
  /** Who on the team wrote it; null for one sent from the phone or shop app. */
  senderUserId: string | null;
  /** An automation wrote it. */
  isAutomatic: boolean;
  content: string;
  mediaUrl: string | null;
  mediaType: string | null;
  mediaFilename: string | null;
  mediaMimeType: string | null;
  /** A contact, a place, a poll… instead of, or under, the text. */
  native: TShownNative | null;
  /** What makes it an email; null on every other message. */
  email: TCrmEmail | null;
  /** What only Discord has; null on every other message. */
  discord: TCrmDiscord | null;
  /** Where everyone can read it, on a platform where they can. */
  link: string | null;
  externalMessageId: string | null;
  reactions: TCrmMessageReaction[] | null;
  quotedMessageId: string | null;
  quotedContent: string | null;
  quotedSender: string | null;
  /** In a group: which of its people wrote it, and whom it answers. */
  authorId: string | null;
  authorName: string | null;
  quotedAuthor: string | null;
  isDeleted: boolean;
  editedAt: string | null;
  deliveryStatus: TCrmDeliveryStatus | null;
  deliveryError: string | null;
  /** AI replies only; null on everything else and on replies with no source. */
  aiSources: TCrmMessageSource[] | null;
  /** The FAQ holding the team's correction of this AI reply, once made. */
  correctedFaqId: string | null;
  /** What is said in a voice message; null until someone wanted to read it. */
  transcript: string | null;
  /** What a customer's file turned out to be; null while nobody looked. */
  scan: TScan | null;
  createdAt: string;
};

export type TCrmConversation = {
  id: string;
  platform: TCrmPlatform;
  externalId: string;
  contactId: string;
  channelId: string;
  status: TCrmConversationStatus;
  assignedTo: string | null;
  escalationReason: string | null;
  escalationResolved: boolean;
  /** The last message before the AI handed the thread over, and when it did. */
  escalationMessageId: string | null;
  escalatedAt: string | null;
  lastMessageAt: string;
  lastInboundAt: string | null;
  /** Customer messages since the team last opened or answered the thread. */
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
  contact: TCrmContact | null;
  channel: TCrmChannel | null;
  /** The list carries the latest message only; the detail the recent ones, oldest first. */
  messages: TCrmMessage[];
  /** The detail of a group: the pictures of who wrote in it, by `authorId`. */
  authorPictures?: Record<string, string>;
};

/** An order in the connected store, as the agent sees it. */
export type TCrmCustomerOrder = {
  id: string;
  orderNumber: string;
  /** The store's own wording, e.g. "Shipped". */
  status: string;
  totalAmount: number;
  currency: string;
  itemCount: number;
  createdAt: string;
};

/** The store customer behind a contact, and their recent orders. */
export type TCrmCustomerLink = {
  /** False when no store is connected (STORE_API_URL): there is nothing to match. */
  connected: boolean;
  /** What the store matched on. A match is a lead, not proof of identity. */
  matchedBy: ("phone" | "email")[];
  customer: { id: string; name: string; email: string | null } | null;
  orderCount: number;
  paidTotal: { amount: number; currency: string } | null;
  orders: TCrmCustomerOrder[];
};
