import type { TConnection, TConnectionFieldName } from "@palaloe/contracts";
import { REPOSITORY } from "@/constants/brand";
import { PLATFORM_META } from "@/constants/platforms";

/**
 * What the owner reads while connecting a service. For every value: what the
 * other site calls it, and the very page it is on there. A page inside a Meta
 * app needs that app's ID in its address, so until it is filled in the link
 * goes to the list of apps, and its words still say where to go from there.
 *
 * Checked with each site's own documentation in December 2026.
 */

export type TFieldGuide = {
  label: string;
  /** Where it is, in the other site's words, and that page. */
  where?: string;
  url?: string | ((values: Record<string, string>) => string);
  placeholder?: string;
  /** Only what people get wrong. */
  hint?: string;
  /** A choice instead of something to type. */
  options?: { value: string; label: string }[];
  inputMode?: "numeric" | "url" | "email";
  /** Cannot be left out here, though the service as such allows it. */
  needed?: true;
};

export type TPreset = {
  id: string;
  label: string;
  /** Filled in when it is picked. */
  values: Record<string, string>;
  /** Over the fields' own words. */
  fields: Record<string, Partial<TFieldGuide>>;
  /** What was filled in before belongs to this one. */
  matches: (values: Record<string, string>) => boolean;
};

type TGuide<K extends TConnection> = {
  label: string;
  logo: string;
  /** What having it is good for. */
  gives: string;
  fields: Partial<Record<TConnectionFieldName<K>, TFieldGuide>>;
  presets?: TPreset[];
};

const META_APPS = "https://developers.facebook.com/apps";
/**
 * The list of apps by way of signing in. Meta shows whoever is signed out a
 * "this link may be broken" page there; every other page asks to sign in itself.
 */
const MY_APPS = `https://www.facebook.com/login/?${new URLSearchParams({
  next: `${META_APPS}/`,
})}`;
/** A page of the Meta app that was named, or the list to pick it from. */
const inApp =
  (path: string) =>
  ({ appId }: Record<string, string>) =>
    /^\d{6,}$/.test(appId?.trim() ?? "")
      ? `${META_APPS}/${appId.trim()}/${path}`
      : MY_APPS;
const inUseCase = (tab: string, useCase: string, product: string) =>
  inApp(
    `use_cases/customize/${tab}/?${new URLSearchParams({
      use_case_enum: useCase,
      product_route: product,
      selected_tab: tab,
    })}`,
  );

export const META_PAGES = {
  createApp: `${META_APPS}/create/`,
  /** Not its System users page: that one only opens with a business in its address. */
  business: "https://business.facebook.com/latest/settings",
  /** WhatsApp > API Setup and WhatsApp > Configuration */
  whatsappSetup: inUseCase(
    "wa-dev-console",
    "WHATSAPP_BUSINESS_MESSAGING",
    "whatsapp-business",
  ),
  whatsappWebhook: inUseCase(
    "wa-settings",
    "WHATSAPP_BUSINESS_MESSAGING",
    "whatsapp-business",
  ),
  /** Instagram > API setup with Instagram login */
  instagramSetup: inUseCase(
    "API-Setup",
    "INSTAGRAM_BUSINESS",
    "instagram-business",
  ),
  numbers:
    "https://business.facebook.com/latest/whatsapp_manager/phone-numbers/",
} as const;

const APP_FIELDS = {
  appId: {
    label: "App ID",
    where: "Your apps",
    url: MY_APPS,
    placeholder: "1234567890123456",
    inputMode: "numeric",
  },
  appSecret: {
    label: "App secret",
    where: "App settings, Basic",
    url: inApp("settings/basic/"),
  },
} satisfies Record<string, TFieldGuide>;

const STORE_GUIDE = `${REPOSITORY}/blob/main/docs/store-connection.md`;
const SHOPEE_APPS = "https://open.shopee.com/console/app";
const TIKTOK_APPS = "https://partner.tiktokshop.com";

export const CONNECTION_GUIDE: { [K in TConnection]: TGuide<K> } = {
  whatsapp: {
    label: PLATFORM_META.WHATSAPP.label,
    logo: "brand:whatsapp-meta",
    gives: "Chats, campaigns and templates",
    fields: {
      ...APP_FIELDS,
      accountId: {
        label: "Messaging account ID",
        where: "WhatsApp, API Setup",
        url: META_PAGES.whatsappSetup,
        placeholder: "102290129340398",
        hint: "It used to be called WhatsApp Business Account ID.",
        inputMode: "numeric",
      },
      accessToken: {
        label: "Access token",
        where: "Business settings, System users",
        url: META_PAGES.business,
        hint: "Pick the business your app is in, then System users in the menu. Add one, assign it your app and your WhatsApp account, and generate a token that doesn't expire. Tick whatsapp_business_messaging and whatsapp_business_management.",
      },
      phoneNumberId: { label: "Which number?" },
      pin: {
        label: "A PIN for the number",
        placeholder: "Six digits",
        where: "WhatsApp Manager, Phone numbers",
        url: META_PAGES.numbers,
        hint: "This number isn't switched on yet, and Meta locks it with a PIN. Make one up and keep it, or use the one it has.",
        inputMode: "numeric",
      },
    },
  },
  "whatsapp-web": {
    label: PLATFORM_META.WHATSAPP.label,
    logo: "brand:whatsapp-qr",
    gives: "Chats",
    fields: {},
  },
  instagram: {
    label: PLATFORM_META.INSTAGRAM.label,
    logo: PLATFORM_META.INSTAGRAM.logo,
    gives: "Direct messages",
    fields: {
      ...APP_FIELDS,
      instagramAppSecret: {
        label: "Instagram app secret",
        where: "Instagram, API setup",
        url: META_PAGES.instagramSetup,
        hint: "At the top of that page. Not the same as the app secret.",
      },
      accessToken: {
        label: "Access token",
        where: "Instagram, API setup",
        url: META_PAGES.instagramSetup,
        hint: "Add your account there, then Generate token. Palaloe renews it.",
      },
    },
  },
  mailbox: {
    label: PLATFORM_META.EMAIL.label,
    logo: PLATFORM_META.EMAIL.logo,
    gives: "Mail from customers, and your answers",
    presets: [
      {
        id: "gmail",
        label: "Gmail",
        values: {},
        matches: ({ imap }) => imap === "imap.gmail.com:993",
        fields: {
          password: {
            label: "App password",
            where: "Google Account, App passwords",
            url: "https://myaccount.google.com/apppasswords",
            placeholder: "abcd efgh ijkl mnop",
            hint: "Not your own password. The page opens once 2-Step Verification is on.",
          },
        },
      },
      {
        id: "other",
        label: "Another",
        values: {},
        matches: ({ address }) => Boolean(address),
        fields: {},
      },
    ],
    fields: {
      address: {
        label: "Address",
        placeholder: "hello@yourshop.com",
        inputMode: "email",
      },
      password: {
        label: "Password",
        hint: "Yahoo, iCloud and Zoho want an app password: make one in the account's security settings.",
      },
      name: {
        label: "Name",
        placeholder: "Your shop",
        hint: "What customers see next to the address.",
      },
      imap: { label: "Incoming server", placeholder: "mail.yourshop.com" },
      smtp: { label: "Outgoing server", placeholder: "mail.yourshop.com" },
      user: { label: "User", hint: "When it isn't the address." },
      via: {
        label: "Answers go out through",
        hint: "The mailbox's own server is best for answering people. Another service helps when much of your mail lands in spam.",
        options: [
          { value: "mailbox", label: "The mailbox" },
          { value: "resend", label: "Resend" },
          { value: "mailtrap", label: "Mailtrap" },
          { value: "brevo", label: "Brevo" },
          { value: "other", label: "Other" },
        ],
      },
      carrierServer: { label: "Server", placeholder: "smtp.example.com:587" },
      carrierUser: { label: "User" },
      carrierKey: { label: "Key" },
    },
  },
  shopee: {
    label: PLATFORM_META.SHOPEE.label,
    logo: PLATFORM_META.SHOPEE.logo,
    gives: "Buyer chats",
    fields: {
      partnerId: {
        label: "Partner ID",
        where: "App list, your app",
        url: SHOPEE_APPS,
        placeholder: "2001234",
        inputMode: "numeric",
      },
      partnerKey: {
        label: "Partner key",
        where: "App list, your app",
        url: SHOPEE_APPS,
      },
      environment: {
        label: "Which pair is it?",
        options: [
          { value: "live", label: "Live" },
          { value: "sandbox", label: "Test" },
        ],
      },
    },
  },
  "tiktok-shop": {
    label: PLATFORM_META.TIKTOK_SHOP.label,
    logo: PLATFORM_META.TIKTOK_SHOP.logo,
    gives: "Buyer chats",
    fields: {
      serviceId: {
        label: "Service ID",
        where: "App & Service, under the app's name",
        url: TIKTOK_APPS,
        inputMode: "numeric",
      },
      appKey: {
        label: "App key",
        where: "App & Service, your app",
        url: TIKTOK_APPS,
      },
      appSecret: {
        label: "App secret",
        where: "App & Service, your app",
        url: TIKTOK_APPS,
      },
    },
  },
  store: {
    label: "Your store",
    logo: "solar:shop-2-linear",
    gives: "Products and orders, for the AI and next to a chat",
    fields: {
      url: {
        label: "Address",
        where: "For whoever built it",
        url: STORE_GUIDE,
        placeholder: "https://shop.example.com/api/palaloe",
        inputMode: "url",
      },
      key: {
        label: "Key",
        where: "For whoever built it",
        url: STORE_GUIDE,
        hint: "Whatever your store checks it with.",
      },
    },
  },
  storage: {
    label: "Photos and files",
    logo: "solar:gallery-minimalistic-linear",
    gives: "Kept on this server, or in a bucket of yours",
    presets: [
      {
        id: "r2",
        label: "Cloudflare R2",
        values: { region: "auto" },
        matches: ({ endpoint = "" }) => endpoint.includes("cloudflarestorage"),
        fields: {
          bucket: {
            where: "R2, Overview",
            url: "https://dash.cloudflare.com/?to=/:account/r2/overview",
          },
          endpoint: {
            where: "Manage API tokens",
            url: "https://dash.cloudflare.com/?to=/:account/r2/api-tokens",
            placeholder: "https://….r2.cloudflarestorage.com",
            hint: "Create a token that can read and write objects. The page then shows this address and the next two, once.",
          },
          accessKeyId: {
            where: "Manage API tokens",
            url: "https://dash.cloudflare.com/?to=/:account/r2/api-tokens",
          },
          secretAccessKey: {
            where: "Manage API tokens",
            url: "https://dash.cloudflare.com/?to=/:account/r2/api-tokens",
          },
          publicUrl: {
            where: "The bucket's Settings",
            url: "https://dash.cloudflare.com/?to=/:account/r2/overview",
            placeholder: "https://files.example.com",
            hint: "Under Custom domains, or Public development URL to try it out.",
          },
        },
      },
      {
        id: "s3",
        label: "AWS S3",
        values: {},
        matches: ({ endpoint = "" }) => endpoint.includes("amazonaws"),
        fields: {
          bucket: {
            where: "S3, Buckets",
            url: "https://console.aws.amazon.com/s3/buckets",
          },
          region: { placeholder: "ap-southeast-3" },
          endpoint: { placeholder: "https://s3.ap-southeast-3.amazonaws.com" },
          accessKeyId: {
            where: "IAM, Users",
            url: "https://console.aws.amazon.com/iam/home#/users",
          },
          secretAccessKey: {
            where: "IAM, Users",
            url: "https://console.aws.amazon.com/iam/home#/users",
          },
          publicUrl: {
            placeholder: "https://….s3.ap-southeast-3.amazonaws.com",
          },
        },
      },
      {
        id: "other",
        label: "Other",
        values: {},
        matches: ({ endpoint }) => Boolean(endpoint),
        fields: {},
      },
    ],
    fields: {
      bucket: { label: "Bucket", placeholder: "palaloe" },
      endpoint: {
        label: "Address",
        placeholder: "https://s3.example.com",
        inputMode: "url",
      },
      region: { label: "Region", placeholder: "auto" },
      accessKeyId: { label: "Access key ID" },
      secretAccessKey: { label: "Secret access key" },
      publicUrl: {
        label: "Public address",
        placeholder: "https://files.example.com",
        hint: "Where anyone can open a file: WhatsApp and Instagram fetch them there.",
        inputMode: "url",
      },
    },
  },
  email: {
    label: "Password resets",
    logo: "solar:key-minimalistic-square-linear",
    gives: "The mail server they're sent from",
    presets: [
      {
        id: "gmail",
        label: "Gmail",
        values: { host: "smtp.gmail.com", port: "587" },
        matches: ({ host }) => host === "smtp.gmail.com",
        fields: {
          user: {
            label: "Gmail address",
            placeholder: "yourshop@gmail.com",
            needed: true,
          },
          password: {
            label: "App password",
            where: "Google Account, App passwords",
            url: "https://myaccount.google.com/apppasswords",
            hint: "Not your own password. The page opens once 2-Step Verification is on.",
            needed: true,
          },
        },
      },
      {
        id: "resend",
        label: "Resend",
        values: { host: "smtp.resend.com", port: "587", user: "resend" },
        matches: ({ host }) => host === "smtp.resend.com",
        fields: {
          password: {
            label: "API key",
            where: "API keys",
            url: "https://resend.com/api-keys",
            needed: true,
          },
          from: {
            where: "Domains",
            url: "https://resend.com/domains",
            hint: "At a domain you verified there.",
          },
        },
      },
      {
        id: "mailtrap",
        label: "Mailtrap",
        values: { host: "live.smtp.mailtrap.io", port: "587", user: "api" },
        matches: ({ host }) => host === "live.smtp.mailtrap.io",
        fields: {
          password: {
            label: "API token",
            where: "API tokens",
            url: "https://mailtrap.io/api-tokens",
            needed: true,
          },
          from: {
            where: "Sending Domains",
            url: "https://mailtrap.io/sending/domains",
            hint: "At a domain you verified there.",
          },
        },
      },
      {
        id: "brevo",
        label: "Brevo",
        values: { host: "smtp-relay.brevo.com", port: "587" },
        matches: ({ host }) => host === "smtp-relay.brevo.com",
        fields: {
          user: {
            label: "Login",
            where: "SMTP & API",
            url: "https://app.brevo.com/settings/keys/smtp",
            needed: true,
          },
          password: {
            label: "SMTP key",
            where: "SMTP & API",
            url: "https://app.brevo.com/settings/keys/smtp",
            needed: true,
          },
        },
      },
      {
        id: "other",
        label: "Other",
        values: { port: "587" },
        matches: ({ host }) => Boolean(host),
        fields: {},
      },
    ],
    fields: {
      host: { label: "Server", placeholder: "smtp.example.com" },
      port: { label: "Port", placeholder: "587", inputMode: "numeric" },
      user: { label: "User" },
      password: { label: "Password" },
      from: {
        label: "Sent from",
        placeholder: "Your shop <hello@example.com>",
      },
    },
  },
};

/** Where an address of ours has to be pasted, by its name there. */
export type TPasteAt = { where: string; url: string };

export const PASTE_AT: Record<
  "shopee" | "tiktok-shop",
  { redirect: TPasteAt; webhook: TPasteAt }
> = {
  shopee: {
    redirect: {
      where: "App list, your app, Redirect URL domain",
      url: SHOPEE_APPS,
    },
    webhook: { where: "Push mechanism, Set push", url: SHOPEE_APPS },
  },
  "tiktok-shop": {
    redirect: {
      where: "App & Service, your app, Redirect URL",
      url: TIKTOK_APPS,
    },
    webhook: {
      where: "App & Service, your app, Webhook URL",
      url: TIKTOK_APPS,
    },
  },
};

/** Channels have their own place; these are what the rest of the app can use. */
export const EXTRA_CONNECTIONS = ["store", "storage", "email"] as const;

/** What another service asks for to carry a mailbox's answers. */
export const CARRIER_FIELDS: Record<
  string,
  Record<string, Partial<TFieldGuide>>
> = {
  resend: {
    carrierKey: {
      label: "Resend API key",
      where: "API keys",
      url: "https://resend.com/api-keys",
      hint: "Verify your domain there first. A test goes to this mailbox.",
      needed: true,
    },
  },
  mailtrap: {
    carrierKey: {
      label: "Mailtrap API token",
      where: "API tokens",
      url: "https://mailtrap.io/api-tokens",
      hint: "Verify your domain under Sending Domains first. A test goes to this mailbox.",
      needed: true,
    },
  },
  brevo: {
    carrierUser: {
      label: "Brevo login",
      where: "SMTP & API",
      url: "https://app.brevo.com/settings/keys/smtp",
      needed: true,
    },
    carrierKey: {
      label: "SMTP key",
      where: "SMTP & API",
      url: "https://app.brevo.com/settings/keys/smtp",
      hint: "Verify your domain there first. A test goes to this mailbox.",
      needed: true,
    },
  },
  other: {
    carrierServer: { needed: true },
    carrierUser: { needed: true },
    carrierKey: {
      label: "Password or key",
      hint: "A test goes to this mailbox.",
      needed: true,
    },
  },
};

/** What the picked preset already answers, so nobody is asked. */
export const answeredBy = (
  id: TConnection,
  preset: TPreset | undefined,
): string[] =>
  id === "email" && preset && preset.id !== "other"
    ? Object.keys(preset.values)
    : id === "storage" && preset?.id === "r2"
      ? ["region"]
      : [];
