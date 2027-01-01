import type { TConnection, TConnectionFieldName } from "@palaloe/contracts";
import { REPOSITORY } from "@/constants/brand";
import { PLATFORM_META } from "@/constants/platforms";
import { inWords, t } from "@/i18n";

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
  /** Only these, in this order; all of them when it does not say. */
  asks?: string[];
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
  /** Instagram > API setup with Unified login, or with Instagram login in an older app */
  instagramSetup: inUseCase(
    "API-Setup",
    "INSTAGRAM_BUSINESS",
    "instagram-business",
  ),
  /** All of an app's use cases: no address of the pages within is written down. */
  cases: inApp("use_cases/"),
  numbers:
    "https://business.facebook.com/latest/whatsapp_manager/phone-numbers/",
} as const;

const APP_FIELDS = inWords(
  () =>
    ({
      appId: {
        label: t("App ID"),
        where: t("Your apps"),
        url: MY_APPS,
        placeholder: "1234567890123456",
        inputMode: "numeric",
      },
      appSecret: {
        label: t("App secret"),
        where: t("App settings, Basic"),
        url: inApp("settings/basic/"),
      },
    }) satisfies Record<string, TFieldGuide>,
);

const STORE_GUIDE = `${REPOSITORY}/blob/main/docs/store-connection.md`;
const SHOPEE_APPS = "https://open.shopee.com/console/app";
const TIKTOK_APPS = "https://partner.tiktokshop.com";
const TIKTOK_BUSINESS_APPS = "https://business-api.tiktok.com/portal/apps";

export const CONNECTION_GUIDE = inWords(
  (): { [K in TConnection]: TGuide<K> } => ({
    whatsapp: {
      label: PLATFORM_META.WHATSAPP.label,
      logo: "brand:whatsapp-meta",
      gives: t("Chats, campaigns and templates"),
      fields: {
        ...APP_FIELDS(),
        accountId: {
          label: t("Messaging account ID"),
          where: t("WhatsApp, API Setup"),
          url: META_PAGES.whatsappSetup,
          placeholder: "102290129340398",
          hint: t("Once called WhatsApp Business Account ID."),
          inputMode: "numeric",
        },
        accessToken: {
          label: t("Access token"),
          where: t("Business settings, System users"),
          url: META_PAGES.business,
          hint: t(
            "Open System users in the menu. Add an Employee, assign your app, WhatsApp account and Messaging account, then generate a token that never expires, with whatsapp_business_messaging and whatsapp_business_management.",
          ),
        },
        phoneNumberId: { label: t("Which number?") },
        pin: {
          label: t("A PIN for the number"),
          placeholder: t("Six digits"),
          where: t("WhatsApp Manager, Phone numbers"),
          url: META_PAGES.numbers,
          hint: t("Meta locks a new number with one. Make it up and keep it."),
          inputMode: "numeric",
        },
      },
    },
    "whatsapp-web": {
      label: PLATFORM_META.WHATSAPP.label,
      logo: "logos:whatsapp-icon",
      gives: t("Chats, campaigns and templates"),
      fields: {},
    },
    instagram: {
      label: PLATFORM_META.INSTAGRAM.label,
      logo: PLATFORM_META.INSTAGRAM.logo,
      gives: t("Direct messages"),
      fields: {
        ...APP_FIELDS(),
        accessToken: {
          label: t("Access token"),
          where: t("Instagram, API setup"),
          url: META_PAGES.instagramSetup,
          hint: t(
            "Add your account there, say yes in Instagram, then Generate token.",
          ),
        },
        instagramId: { label: t("Which account?") },
        instagramAppSecret: {
          label: t("Instagram app secret"),
          where: t("Instagram, API setup"),
          url: META_PAGES.instagramSetup,
          hint: t(
            "Your app is an older one, which has this at the top of that page.",
          ),
        },
      },
    },
    facebook: {
      label: PLATFORM_META.FACEBOOK.label,
      logo: PLATFORM_META.FACEBOOK.logo,
      gives: t("Messenger, and comments on your Page"),
      fields: {
        ...APP_FIELDS(),
        accessToken: {
          label: t("Access token"),
          where: t("Use cases, Messenger, API Setup"),
          url: META_PAGES.cases,
          hint: t("Connect your Page there, then Generate."),
        },
        pageId: { label: t("Which Page?") },
      },
    },
    threads: {
      label: PLATFORM_META.THREADS.label,
      logo: PLATFORM_META.THREADS.logo,
      gives: t("Replies to your posts, and mentions"),
      fields: {
        accessToken: {
          label: t("Access token"),
          where: t("Use cases, Threads, Settings"),
          url: META_PAGES.cases,
          hint: t("At User token generator, once your profile is a tester."),
        },
      },
    },
    discord: {
      label: PLATFORM_META.DISCORD.label,
      logo: PLATFORM_META.DISCORD.logo,
      gives: t("Direct messages, and the channels of your server"),
      fields: {
        token: {
          label: t("Bot token"),
          where: t("Your app, Bot, Reset Token"),
          url: "https://discord.com/developers/applications/select/bot",
          hint: t(
            "Make a new app if you have none. Use a bot that no other program answers with.",
          ),
        },
      },
    },
    mailbox: {
      label: PLATFORM_META.EMAIL.label,
      logo: PLATFORM_META.EMAIL.logo,
      gives: t("Mail from customers, and your answers"),
      presets: [
        {
          id: "gmail",
          label: "Gmail",
          values: {},
          asks: ["address", "password", "name"],
          matches: ({ imap }) => imap === "imap.gmail.com:993",
          fields: {
            password: {
              label: t("App password"),
              where: t("Google Account, App passwords"),
              url: "https://myaccount.google.com/apppasswords",
              placeholder: "abcd efgh ijkl mnop",
              hint: t("Not your own password. Needs 2-Step Verification."),
            },
          },
        },
        {
          id: "resend",
          label: "Resend",
          values: { via: "resend" },
          asks: ["address", "key", "name"],
          matches: ({ via }) => via === "resend",
          fields: {
            address: {
              where: t("Domains"),
              url: "https://resend.com/domains",
            },
            key: {
              label: t("API key"),
              where: t("API keys"),
              url: "https://resend.com/api-keys",
              hint: t("With full access."),
            },
          },
        },
        {
          id: "mailtrap",
          label: "Mailtrap",
          values: { via: "mailtrap" },
          asks: ["address", "key", "name"],
          matches: ({ via }) => via === "mailtrap",
          fields: {
            address: {
              where: t("Sending domains"),
              url: "https://mailtrap.io/sending/domains",
            },
            key: {
              label: t("API token"),
              where: t("API tokens"),
              url: "https://mailtrap.io/api-tokens",
              hint: t("With admin access to the account."),
            },
          },
        },
        {
          id: "other",
          label: t("Other"),
          values: {},
          asks: ["address", "password", "name", "imap", "smtp", "user"],
          matches: ({ address }) => Boolean(address),
          fields: {
            password: {
              hint: t("Yahoo, iCloud and Zoho want an app password."),
            },
          },
        },
      ],
      fields: {
        address: {
          label: t("Address"),
          placeholder: "hello@yourshop.com",
          inputMode: "email",
        },
        password: { label: t("Password"), needed: true },
        key: { label: t("Key"), needed: true },
        name: { label: t("Name"), placeholder: t("Your shop") },
        imap: { label: t("Incoming server"), placeholder: "mail.yourshop.com" },
        smtp: { label: t("Outgoing server"), placeholder: "mail.yourshop.com" },
        user: { label: t("User"), hint: t("When it isn't the address.") },
      },
    },
    tiktok: {
      label: PLATFORM_META.TIKTOK.label,
      logo: PLATFORM_META.TIKTOK.logo,
      gives: t("Messages and comments"),
      fields: {
        appId: {
          label: t("App ID"),
          where: t("My apps, your app"),
          url: TIKTOK_BUSINESS_APPS,
          inputMode: "numeric",
        },
        appSecret: {
          label: t("Secret"),
          where: t("My apps, your app"),
          url: TIKTOK_BUSINESS_APPS,
        },
      },
    },
    shopee: {
      label: PLATFORM_META.SHOPEE.label,
      logo: PLATFORM_META.SHOPEE.logo,
      gives: t("Buyer chats"),
      fields: {
        partnerId: {
          label: t("Partner ID"),
          where: t("App list, your app"),
          url: SHOPEE_APPS,
          placeholder: "2001234",
          inputMode: "numeric",
        },
        partnerKey: {
          label: t("Partner key"),
          where: t("App list, your app"),
          url: SHOPEE_APPS,
        },
        environment: {
          label: t("Which pair is it?"),
          options: [
            { value: "live", label: t("Live") },
            { value: "sandbox", label: t("Test") },
          ],
        },
      },
    },
    "tiktok-shop": {
      label: PLATFORM_META.TIKTOK_SHOP.label,
      logo: PLATFORM_META.TIKTOK_SHOP.logo,
      gives: t("Buyer chats"),
      fields: {
        serviceId: {
          label: t("Service ID"),
          where: t("App & Service, under the app's name"),
          url: TIKTOK_APPS,
          inputMode: "numeric",
        },
        appKey: {
          label: t("App key"),
          where: t("App & Service, your app"),
          url: TIKTOK_APPS,
        },
        appSecret: {
          label: t("App secret"),
          where: t("App & Service, your app"),
          url: TIKTOK_APPS,
        },
      },
    },
    store: {
      label: t("Your store"),
      logo: "solar:shop-2-linear",
      gives: t("Products and orders"),
      fields: {
        url: {
          label: t("Address"),
          where: t("For whoever built it"),
          url: STORE_GUIDE,
          placeholder: "https://shop.example.com/api/palaloe",
          inputMode: "url",
        },
        key: {
          label: t("Key"),
          where: t("For whoever built it"),
          url: STORE_GUIDE,
          hint: t("Whatever your store checks it with."),
        },
      },
    },
    storage: {
      label: t("Photos and files"),
      logo: "solar:gallery-minimalistic-linear",
      gives: t("On this server, or in your bucket"),
      presets: [
        {
          id: "r2",
          label: "Cloudflare R2",
          values: { region: "auto" },
          matches: ({ endpoint = "" }) =>
            endpoint.includes("cloudflarestorage"),
          fields: {
            bucket: {
              where: t("R2, Overview"),
              url: "https://dash.cloudflare.com/?to=/:account/r2/overview",
            },
            endpoint: {
              where: t("Manage API tokens"),
              url: "https://dash.cloudflare.com/?to=/:account/r2/api-tokens",
              placeholder: "https://….r2.cloudflarestorage.com",
              hint: t(
                "With read and write of objects. The page shows this and the next two once.",
              ),
            },
            accessKeyId: {
              where: t("Manage API tokens"),
              url: "https://dash.cloudflare.com/?to=/:account/r2/api-tokens",
            },
            secretAccessKey: {
              where: t("Manage API tokens"),
              url: "https://dash.cloudflare.com/?to=/:account/r2/api-tokens",
            },
            publicUrl: {
              where: t("The bucket's Settings"),
              url: "https://dash.cloudflare.com/?to=/:account/r2/overview",
              placeholder: "https://files.example.com",
              hint: t("Under Custom domains, or Public development URL."),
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
              where: t("S3, Buckets"),
              url: "https://console.aws.amazon.com/s3/buckets",
            },
            region: { placeholder: "ap-southeast-3" },
            endpoint: {
              placeholder: "https://s3.ap-southeast-3.amazonaws.com",
            },
            accessKeyId: {
              where: t("IAM, Users"),
              url: "https://console.aws.amazon.com/iam/home#/users",
            },
            secretAccessKey: {
              where: t("IAM, Users"),
              url: "https://console.aws.amazon.com/iam/home#/users",
            },
            publicUrl: {
              placeholder: "https://….s3.ap-southeast-3.amazonaws.com",
            },
          },
        },
        {
          id: "other",
          label: t("Other"),
          values: {},
          matches: ({ endpoint }) => Boolean(endpoint),
          fields: {},
        },
      ],
      fields: {
        bucket: { label: t("Bucket"), placeholder: "palaloe" },
        endpoint: {
          label: t("Address"),
          placeholder: "https://s3.example.com",
          inputMode: "url",
        },
        region: { label: t("Region"), placeholder: "auto" },
        accessKeyId: { label: t("Access key ID") },
        secretAccessKey: { label: t("Secret access key") },
        publicUrl: {
          label: t("Public address"),
          placeholder: "https://files.example.com",
          hint: t("WhatsApp and Instagram fetch files there."),
          inputMode: "url",
        },
      },
    },
    email: {
      label: t("Password resets"),
      logo: "solar:key-minimalistic-square-linear",
      gives: t("The mail server they're sent from"),
      presets: [
        {
          id: "gmail",
          label: "Gmail",
          values: { host: "smtp.gmail.com", port: "587" },
          matches: ({ host }) => host === "smtp.gmail.com",
          fields: {
            user: {
              label: t("Gmail address"),
              placeholder: "yourshop@gmail.com",
              needed: true,
            },
            password: {
              label: t("App password"),
              where: t("Google Account, App passwords"),
              url: "https://myaccount.google.com/apppasswords",
              hint: t("Not your own password. Needs 2-Step Verification."),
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
              label: t("API key"),
              where: t("API keys"),
              url: "https://resend.com/api-keys",
              needed: true,
            },
            from: {
              where: t("Domains"),
              url: "https://resend.com/domains",
              hint: t("At a domain you verified there."),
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
              label: t("API token"),
              where: t("API tokens"),
              url: "https://mailtrap.io/api-tokens",
              needed: true,
            },
            from: {
              where: t("Sending Domains"),
              url: "https://mailtrap.io/sending/domains",
              hint: t("At a domain you verified there."),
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
              label: t("Login"),
              where: t("SMTP & API"),
              url: "https://app.brevo.com/settings/keys/smtp",
              needed: true,
            },
            password: {
              label: t("SMTP key"),
              where: t("SMTP & API"),
              url: "https://app.brevo.com/settings/keys/smtp",
              needed: true,
            },
          },
        },
        {
          id: "other",
          label: t("Other"),
          values: { port: "587" },
          matches: ({ host }) => Boolean(host),
          fields: {},
        },
      ],
      fields: {
        host: { label: t("Server"), placeholder: "smtp.example.com" },
        port: { label: t("Port"), placeholder: "587", inputMode: "numeric" },
        user: { label: t("User") },
        password: { label: t("Password") },
        from: {
          label: t("Sent from"),
          placeholder: t("Your shop <hello@example.com>"),
        },
      },
    },
  }),
);

/** Where an address of ours has to be pasted, by its name there. */
export type TPasteAt = { where: string; url: string };

export const PASTE_AT = inWords(
  (): Record<
    "shopee" | "tiktok" | "tiktok-shop",
    { redirect: TPasteAt; webhook?: TPasteAt }
  > => ({
    // Its webhook is set for them, once the app has its keys.
    tiktok: {
      redirect: {
        where: t("Your app, TikTok account holder redirect URL"),
        url: TIKTOK_BUSINESS_APPS,
      },
    },
    shopee: {
      redirect: {
        where: t("App list, your app, Redirect URL domain"),
        url: SHOPEE_APPS,
      },
      webhook: { where: t("Push mechanism, Set push"), url: SHOPEE_APPS },
    },
    "tiktok-shop": {
      redirect: {
        where: t("App & Service, your app, Redirect URL"),
        url: TIKTOK_APPS,
      },
      webhook: {
        where: t("App & Service, your app, Webhook URL"),
        url: TIKTOK_APPS,
      },
    },
  }),
);

/** Channels have their own place; these are what the rest of the app can use. */
export const EXTRA_CONNECTIONS = ["store", "storage", "email"] as const;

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
