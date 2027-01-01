import { z } from "zod";

/**
 * The outside services an install talks to, each with keys of the owner's own.
 * They are pasted in the app, checked with the service, and used at once; the
 * same ones can be set in the API's environment instead.
 */

export const CONNECTIONS = [
  "whatsapp",
  // A number linked by its QR code, the way WhatsApp Web is.
  "whatsapp-web",
  "instagram",
  // A Page: its messages in Messenger, and the comments under its posts.
  "facebook",
  // A profile: the replies to what it posts, and who mentions it.
  "threads",
  // A bot of the owner's, in the servers it was added to.
  "discord",
  // An address customers write to, read and answered here.
  "mailbox",
  "shopee",
  "tiktok",
  "tiktok-shop",
  "store",
  "storage",
  // The mail server the app itself writes from: password resets.
  "email",
] as const;
export type TConnection = (typeof CONNECTIONS)[number];

export const isConnection = (value: string): value is TConnection =>
  (CONNECTIONS as readonly string[]).includes(value);

/**
 * Services with an account of their own for every number or profile, as many as
 * there are. The others are one each; a marketplace's app takes many shops.
 */
export const ACCOUNT_CONNECTIONS = [
  "whatsapp",
  "whatsapp-web",
  "instagram",
  "facebook",
  "threads",
  "discord",
  "mailbox",
] as const;
export type TAccountConnection = (typeof ACCOUNT_CONNECTIONS)[number];

export const hasAccounts = (
  service: TConnection
): service is TAccountConnection =>
  (ACCOUNT_CONNECTIONS as readonly string[]).includes(service);

/** What one service asks for. Everything travels as text, a port included. */
export type TConnectionField = {
  schema: z.ZodType<string>;
  /** Never sent back: only its last characters, to tell two apart. */
  secret?: true;
  optional?: true;
};

const digits = (example: string) =>
  z.string().trim().regex(/^\d+$/, `Digits only, like ${example}`).max(40);
/** Copied from a page, a key often brings a line break along. */
const key = z
  .string()
  .transform((value) => value.replace(/\s+/g, ""))
  .pipe(z.string().min(1).max(4000));
const text = z.string().trim().min(1).max(300);
/** Google shows an app password in four groups that are typed as one. */
const password = z
  .string()
  .max(300)
  .transform((value) =>
    /^\s*([a-z]{4}\s){3}[a-z]{4}\s*$/.test(value)
      ? value.replace(/\s/g, "")
      : value.replace(/[\r\n]+/g, "")
  )
  .pipe(z.string().min(1));
/** "mail.example.com", or with a port that is not the usual one. */
const mailServer = z
  .string()
  .trim()
  .toLowerCase()
  .max(300)
  .regex(/^[a-z0-9.-]+(:\d{1,5})?$/, "Like mail.example.com");
const address = z
  .url({ protocol: /^https?$/, error: "Start with http:// or https://" })
  .max(300)
  .transform((value) => value.replace(/\/+$/, ""));
const secureAddress = z
  .url({ protocol: /^https$/, error: "Start with https://" })
  .max(300)
  .transform((value) => value.replace(/\/+$/, ""));

/** Services that send and take in mail for a domain, without a mailbox. */
export const MAIL_SERVICES = ["resend", "mailtrap"] as const;
export type TMailService = (typeof MAIL_SERVICES)[number];

export const CONNECTION_FIELDS = {
  whatsapp: {
    appId: { schema: digits("1234567890123456") },
    appSecret: { schema: key, secret: true },
    accessToken: { schema: key, secret: true },
    /** Meta's "Messaging account ID", once "WhatsApp Business Account ID". */
    accountId: { schema: digits("102290129340398") },
    /** Which of the account's numbers, when it has more than one. */
    phoneNumberId: { schema: digits("106540352242922"), optional: true },
    /** Only to switch on a new number, and never stored. */
    pin: {
      schema: z
        .string()
        .trim()
        .regex(/^\d{6}$/, "Six digits"),
      optional: true,
    },
  },
  /** Nothing to paste: the phone says yes. */
  "whatsapp-web": {},
  instagram: {
    appId: { schema: digits("1234567890123456") },
    appSecret: { schema: key, secret: true },
    accessToken: { schema: key, secret: true },
    /** Which of the accounts the token opens, when it opens several. */
    instagramId: { schema: digits("17841405822304914"), optional: true },
    /** Only an app from before Meta's Unified login has one. */
    instagramAppSecret: { schema: key, secret: true, optional: true },
  },
  facebook: {
    appId: { schema: digits("1234567890123456") },
    appSecret: { schema: key, secret: true },
    accessToken: { schema: key, secret: true },
    /** Which of the Pages the token opens, when it opens several. */
    pageId: { schema: digits("106540352242922"), optional: true },
  },
  /** It says whose it is. */
  threads: { accessToken: { schema: key, secret: true } },
  /** The rest is asked of Discord. */
  discord: { token: { schema: key, secret: true } },
  mailbox: {
    address: {
      schema: z
        .string()
        .trim()
        .toLowerCase()
        .pipe(z.email("An address like hello@example.com").max(254)),
    },
    /** Of the mailbox; a service has a key instead. */
    password: { schema: password, secret: true, optional: true },
    via: { schema: z.enum(MAIL_SERVICES), optional: true },
    key: { schema: key, secret: true, optional: true },
    /** What customers see next to the address. */
    name: { schema: z.string().trim().max(100), optional: true },
    /** Found by the address, mostly. */
    imap: { schema: mailServer, optional: true },
    smtp: { schema: mailServer, optional: true },
    /** Where that is not the address. */
    user: { schema: text, optional: true },
  },
  shopee: {
    partnerId: { schema: digits("2001234") },
    partnerKey: { schema: key, secret: true },
    environment: { schema: z.enum(["live", "sandbox"]) },
  },
  /** An app of TikTok's API for Business; the accounts sign in to it. */
  tiktok: {
    appId: { schema: digits("7212345678901234567") },
    appSecret: { schema: key, secret: true },
  },
  "tiktok-shop": {
    serviceId: { schema: digits("7212345678901234567") },
    appKey: { schema: key },
    appSecret: { schema: key, secret: true },
  },
  store: {
    url: { schema: address },
    key: { schema: key, secret: true },
  },
  storage: {
    endpoint: { schema: address },
    bucket: { schema: text },
    accessKeyId: { schema: key },
    secretAccessKey: { schema: key, secret: true },
    publicUrl: { schema: secureAddress },
    region: { schema: text, optional: true },
  },
  email: {
    host: { schema: text },
    port: {
      schema: z
        .string()
        .trim()
        .regex(/^\d{1,5}$/, "A port, like 587"),
    },
    user: { schema: text, optional: true },
    password: { schema: key, secret: true, optional: true },
    /** "Palaloe <no-reply@example.com>", or the address alone. */
    from: { schema: text },
  },
} as const satisfies Record<TConnection, Record<string, TConnectionField>>;

export type TConnectionFieldName<K extends TConnection = TConnection> =
  K extends TConnection ? keyof (typeof CONNECTION_FIELDS)[K] & string : never;

/**
 * What changed. A field left out keeps what is stored; an empty one clears it.
 * Each service's fields are checked against CONNECTION_FIELDS by the API.
 */
export const connectSchema = z.strictObject({
  values: z.record(z.string().max(40), z.string().max(5000)),
  /** The account to change; left out, another one is added. */
  account: z.string().max(100).optional(),
  /** An account whose app the new one is on, so its keys are not asked again. */
  like: z.string().max(100).optional(),
});
export type TConnectRequest = z.input<typeof connectSchema>;

/**
 * One service, or one account of it, as the owner sees it. The keys themselves
 * never leave the API.
 */
export type TConnectionView = {
  /** The service's name, with the account after it: "whatsapp:106540352242922". */
  id: string;
  service: TConnection;
  on: boolean;
  /** "server": set in the API's environment. Pasting keys here wins over it. */
  source: "app" | "server" | null;
  /** What it turned out to be: a number, an @account, a bucket. */
  name: string | null;
  /** What was filled in, without the secrets. */
  values: Record<string, string>;
  /** The last characters of each secret. */
  hints: Record<string, string>;
  /** When the token stops working; null when it does not, or nobody knows. */
  expiresAt: string | null;
  /** What is wrong with it now, in words for the owner. */
  problem: string | null;
  /** WhatsApp, Instagram and Facebook: Meta knows where to deliver their messages. */
  heard: boolean;
  /** Discord: where the bot is added to a server. */
  inviteUrl: string | null;
};

export type TConnections = {
  /** Every account, and every other service whether it is on or not. */
  entries: TConnectionView[];
  /** This server can link a number by its QR code. */
  canLink: boolean;
  /** What Meta's webhook form asks for. */
  metaWebhook: { url: string | null; verifyToken: string | null };
  /** False when there is nothing to lock a key with (see SECRETS_KEY). */
  canKeep: boolean;
};

/** One thing left to ask before it can be kept, such as which phone number. */
export type TConnectionQuestion = {
  field: string;
  /** What can be answered; empty when it has to be typed. */
  options: { value: string; label: string }[];
};
export type TConnectResult = {
  connections: TConnections;
  /** Null: it is connected. */
  ask: TConnectionQuestion | null;
  /** Which connection it is, once it is one. */
  id: string | null;
};

// --- Mail that arrives ----------------------------------------------------------

/**
 * What the domain of a mailbox says about who may write in its name. Without it
 * mail is taken for forged, and ends up as spam.
 */
export type TMailTrust = {
  domain: string;
  /** Gmail's or Yahoo's own: they answer for it, and nobody else can. */
  isTheirs: boolean;
  checks: {
    /** "mx": whether what customers write gets to the service at all. */
    id: "mx" | "spf" | "dkim" | "dmarc";
    /** Null: it is not where it usually is, which says little. */
    isThere: boolean | null;
    /** What to add, where that can be told. */
    record: { type: "TXT" | "MX"; name: string; value: string } | null;
    /** Where it is switched on, when it is not a record to copy. */
    url: string | null;
  }[];
  /** Who keeps the domain's DNS, and where that is changed. */
  dns: { name: string; url: string } | null;
  /** Where the address has to be forwarded to, when its mail goes elsewhere. */
  forwardTo: string | null;
};

// --- Linking a number by QR code ----------------------------------------------

/** With a phone number, a code to type on that phone instead of a QR code. */
export const startLinkSchema = z.strictObject({
  phone: z
    .string()
    .transform((value) => value.replace(/[\s()+-]/g, ""))
    .pipe(z.string().regex(/^[1-9]\d{7,14}$/, "With its country code"))
    .optional(),
});
export type TStartLinkRequest = z.input<typeof startLinkSchema>;

export type TLink = {
  id: string;
  state: "waiting" | "linked";
  /** The QR code as an image, until the next one replaces it. */
  qr: string | null;
  /** What to type on the phone, "ABCD-1234", when a number was given. */
  code: string | null;
  /** Once linked: which connection it became. */
  connection: string | null;
};

/** How the channel of a QR-linked number is told from the same one at Meta. */
const VIA_PHONE = "web:";
export const viaPhoneId = (phone: string) => `${VIA_PHONE}${phone}`;

/** Linked by its QR code rather than through Meta: no 24-hour window, no reviews. */
export const isViaPhone = (channel: { externalChannelId: string }) =>
  channel.externalChannelId.startsWith(VIA_PHONE);

/**
 * Whether Meta has to approve a template before it goes out. Only on WhatsApp, and
 * not from a number linked by its QR code: that one sends it as a plain message.
 */
export const isReviewed = (channel: {
  type: string;
  externalChannelId: string;
}) => channel.type === "WHATSAPP" && !isViaPhone(channel);

/** Where people write together: groups of WhatsApp, channels of a Discord server. */
export const canHaveGroups = (channel: {
  type: string;
  externalChannelId: string;
}) => isViaPhone(channel) || channel.type === "DISCORD";

/** A profile on Threads can have the number of an account on Instagram. */
const ON_THREADS = "threads:";
export const threadsChannelId = (profile: string) => `${ON_THREADS}${profile}`;

/** The connection behind a channel; null for a shop of a marketplace. */
export function connectionBehind(channel: {
  type: string;
  externalChannelId: string;
}): { service: TAccountConnection; account: string; id: string } | null {
  const { type, externalChannelId } = channel;
  const at = (service: TAccountConnection, account: string) => ({
    service,
    account,
    id: `${service}:${account}`,
  });
  if (isViaPhone(channel)) {
    return at("whatsapp-web", externalChannelId.slice(VIA_PHONE.length));
  }
  if (type === "WHATSAPP") return at("whatsapp", externalChannelId);
  if (type === "INSTAGRAM") return at("instagram", externalChannelId);
  if (type === "FACEBOOK") return at("facebook", externalChannelId);
  if (type === "THREADS") {
    return at("threads", externalChannelId.slice(ON_THREADS.length));
  }
  if (type === "DISCORD") return at("discord", externalChannelId);
  if (type === "EMAIL") return at("mailbox", externalChannelId);
  return null;
}
