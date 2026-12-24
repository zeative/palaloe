/**
 * The inbox: WhatsApp, Instagram and marketplace (Shopee, TikTok Shop)
 * conversations answered by the shop's team. Enums mirror the `Crm*` enums in
 * apps/api/prisma/schema.prisma; the request schemas are what the `/crm`
 * routes validate.
 */
import { z } from "zod";
import { normalizeWhatsappNumber } from "./phone";

export const CRM_PLATFORMS = [
  "WHATSAPP",
  "INSTAGRAM",
  "WEB",
  "SHOPEE",
  "TIKTOK_SHOP",
] as const;
export type TCrmPlatform = (typeof CRM_PLATFORMS)[number];

/** Marketplaces whose buyer chat comes into Palaloe once a shop is connected. */
export const CRM_MARKETPLACE_PLATFORMS = ["SHOPEE", "TIKTOK_SHOP"] as const;
export type TCrmMarketplacePlatform =
  (typeof CRM_MARKETPLACE_PLATFORMS)[number];

export const isCrmMarketplacePlatform = (
  platform: string
): platform is TCrmMarketplacePlatform =>
  (CRM_MARKETPLACE_PLATFORMS as readonly string[]).includes(platform);

/**
 * What a platform is called on screen. TikTok Shop runs as "Tokopedia &
 * Shop" in Indonesia since the Tokopedia merger, and sellers there know it by
 * that name, so Palaloe never says "TikTok" to them.
 */
export const CRM_PLATFORM_LABELS: Record<TCrmPlatform, string> = {
  WHATSAPP: "WhatsApp",
  INSTAGRAM: "Instagram",
  WEB: "Web",
  SHOPEE: "Shopee",
  TIKTOK_SHOP: "Tokopedia & Shop",
};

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

export const CRM_CONTACT_LABELS = [
  "NEW_LEAD",
  "IN_CONTACT",
  "CALL_BOOKED",
  "CALL_FINISHED",
  "CALL_CANCELED",
  "WON",
  "LOST",
] as const;
export type TCrmContactLabel = (typeof CRM_CONTACT_LABELS)[number];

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

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export const crmSendMessageSchema = z
  .strictObject({
    content: z.string().max(4096).default(""),
    senderType: z.enum(["AGENT", "AI"]).default("AGENT"),
    mediaUrl: httpsUrlSchema.optional(),
    mediaType: z.enum(CRM_OUTBOUND_MEDIA_TYPES).optional(),
    mediaFilename: z.string().trim().max(255).optional(),
    mediaMimeType: z.string().trim().max(127).optional(),
    quotedMessageId: z.string().trim().min(1).max(64).optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.content.trim() && !value.mediaUrl) {
      ctx.addIssue({
        code: "custom",
        path: ["content"],
        message: "Write a message or attach a file",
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
  /** Threads per queue on the channel asked for, or on all of them. */
  queues: Record<TCrmConversationQueue, number>;
  /** What each channel has waiting, whatever channel was asked for. */
  platforms: Record<TCrmPlatform, { unread: number; escalated: number }>;
};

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
  category: z.enum(["WHATSAPP", "INSTAGRAM"]),
  noWhatsapp: crmWhatsappSchema.nullable().optional(),
  instagramUsername: crmInstagramUsernameSchema.nullable().optional(),
  email: z.email().max(254).nullable().optional(),
  tags: crmTagsSchema.optional(),
  label: z.enum(CRM_CONTACT_LABELS).nullable().optional(),
};

export const crmCreateContactSchema = z
  .strictObject(crmContactFields)
  .superRefine((value, ctx) => {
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

export const crmSnippetAttachmentSchema = z.strictObject({
  url: httpsUrlSchema,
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
    headerMediaUrl: httpsUrlSchema.nullish().or(z.literal("")),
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

export const crmUploadSchema = z
  .strictObject({
    fileName: z.string().trim().min(1).max(255),
    contentType: z.enum(
      Object.keys(CRM_UPLOAD_MEDIA) as [
        TCrmUploadMediaType,
        ...TCrmUploadMediaType[],
      ],
      {
        message:
          "Attach a JPG or PNG image, an MP4 video, an audio file, a PDF, Word or Excel file, or plain text",
      }
    ),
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
  /** PUT the file here, with its content type. */
  uploadUrl: string;
  /** Where the file is served from afterwards. */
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
});
export type TCrmPreviewImportRequest = z.input<typeof crmPreviewImportSchema>;

export const crmCreateBroadcastSchema = z.object({
  name: z.string().trim().min(1).max(120),
  channelId: z.string().trim().min(1).max(64),
  templateId: z.string().trim().min(1).max(64),
  filterLabels: z.array(z.enum(CRM_CONTACT_LABELS)).max(20).default([]),
  filterTags: crmTagsSchema.default([]),
  importedContacts: z.array(crmImportedContactSchema).max(10_000).optional(),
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

/** The models Palaloe offers; the backend sends the id to OpenAI as is. */
export const CRM_AI_MODELS = [
  "gpt-4.1-mini",
  "gpt-4.1",
  "gpt-5.4-mini",
  "gpt-5.4",
] as const;
export type TCrmAiModel = (typeof CRM_AI_MODELS)[number];

export const CRM_AI_LANGUAGES = ["id", "en"] as const;

/**
 * What the AI may do while answering a customer. EXTERNAL tools run in
 * auto-replies; INTERNAL ones are kept for staff-only use.
 */
export const CRM_AI_TOOLS = [
  "search_products",
  "check_order",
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
} as const;

const crmAiAgentFields = {
  name: z.string().trim().min(1).max(CRM_AI_LIMITS.name),
  description: optionalText(CRM_AI_LIMITS.description),
  agentType: z.enum(CRM_AGENT_TYPES),
  systemPrompt: z.string().trim().min(1).max(CRM_AI_LIMITS.systemPrompt),
  language: z.enum(CRM_AI_LANGUAGES),
  isFormal: z.boolean(),
  welcomeMessage: optionalText(CRM_AI_LIMITS.message),
  fallbackMessage: optionalText(CRM_AI_LIMITS.message),
  escalationMessage: optionalText(CRM_AI_LIMITS.message),
  knowledgeContext: optionalText(CRM_AI_LIMITS.knowledgeContext),
  forbiddenTopics: optionalText(CRM_AI_LIMITS.forbiddenTopics),
  isActive: z.boolean(),
  /** Null falls back to the AI defaults. */
  modelOverride: z
    .enum(CRM_AI_MODELS)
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
  language: crmAiAgentFields.language.default("en"),
  isFormal: crmAiAgentFields.isFormal.default(false),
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
    defaultModel: z.enum(CRM_AI_MODELS),
    defaultTemperature: z.number().min(0).max(2),
    defaultMaxTokens: z.number().int().min(50).max(4000),
    ragEnabled: z.boolean(),
    ragTopK: z.number().int().min(1).max(20),
    ragMinScore: z.number().min(0).max(1),
    maxHistoryMessages: z.number().int().min(0).max(50),
    autoTitleEnabled: z.boolean(),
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

export const crmCreateKnowledgeSchema = z
  .strictObject({
    type: z.enum(CRM_KNOWLEDGE_TYPES),
    title: knowledgeTitle,
    content: knowledgeContent,
    question: optionalText(CRM_AI_LIMITS.knowledgeQuestion),
    isActive: z.boolean().default(true),
  })
  .superRefine((value, ctx) => {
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

export const crmUpdateKnowledgeSchema = z
  .strictObject({
    title: knowledgeTitle,
    content: knowledgeContent,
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
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Send chatbotEnabled or replyGuardMode",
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
  code: z.string().trim().min(1).max(512),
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

export type TCrmChannel = {
  id: string;
  name: string;
  type: TCrmPlatform;
  phone: string | null;
  instagramUsername: string | null;
  externalChannelId: string;
  /** The server has the credentials to send and receive here right now. */
  connected: boolean;
  lastUpdated: string;
  agentConfigId: string | null;
  agentConfig: { id: string; name: string } | null;
  chatbotEnabled: boolean;
  replyGuardMode: TCrmReplyGuardMode;
  /** Instagram comment-to-DM is not built yet: always false. */
  commentAutomationEnabled: false;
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
    /** App credentials are set on the API: shops can be connected. */
    configured: boolean;
    /** Pointed at the marketplace's sandbox rather than production. */
    sandbox: boolean;
    /** The env variables still missing, for the Accounts page. */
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
  category: TCrmPlatform;
  label: TCrmContactLabel | null;
  noWhatsapp: string | null;
  instagramUsername: string | null;
  /** The buyer's name on Shopee or TikTok Shop. */
  marketplaceUsername: string | null;
  email: string | null;
  tags: string[];
  avatarUrl: string | null;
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
  | { type: "tool"; name: TCrmAiTool };

export type TCrmMessage = {
  id: string;
  conversationId: string;
  sender: TCrmSender;
  /** Who on the team wrote it; null for one sent from the phone or shop app. */
  senderUserId: string | null;
  content: string;
  mediaUrl: string | null;
  mediaType: string | null;
  mediaFilename: string | null;
  mediaMimeType: string | null;
  externalMessageId: string | null;
  reactions: TCrmMessageReaction[] | null;
  quotedMessageId: string | null;
  quotedContent: string | null;
  quotedSender: string | null;
  isDeleted: boolean;
  editedAt: string | null;
  deliveryStatus: TCrmDeliveryStatus | null;
  deliveryError: string | null;
  /** AI replies only; null on everything else and on replies with no source. */
  aiSources: TCrmMessageSource[] | null;
  /** The FAQ holding the team's correction of this AI reply, once made. */
  correctedFaqId: string | null;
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
