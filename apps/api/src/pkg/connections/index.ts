import {
  connectionBehind,
  isViaPhone,
  type TAccountConnection,
  type TConnection,
  type TMailService,
} from "@palaloe/contracts";
import { env } from "$pkg/config";
import { derive } from "$pkg/secrets";

/**
 * The keys of every outside service, wherever they came from: pasted in the
 * app (modules/connections loads those here) or set in the environment. One
 * pasted in the app wins, a whole set at a time, so the halves of two accounts
 * never mix. WhatsApp, Instagram and mailboxes have a set for each account.
 *
 * Read them here at the moment of the call, and never keep them: the owner can
 * change one while the server runs.
 */

export type TConnectionKeys = {
  whatsapp: {
    phoneNumberId: string;
    accessToken: string;
    /** The number as customers see it, international digits. */
    displayPhone?: string;
    /** The name customers see on it. */
    displayName?: string;
    /** The WhatsApp Business Account: message templates live on it. */
    accountId?: string;
    /** Header samples of templates are uploaded through the app. */
    appId?: string;
    appSecret?: string;
  };
  "whatsapp-web": {
    /** What the engine knows it by ($pkg/whatsapp-web). */
    deviceId: string;
    /** The number itself, international digits. */
    phone: string;
    displayName?: string;
  };
  instagram: {
    /** The professional account's ID (`entry.id` in its webhooks). */
    accountId: string;
    accessToken: string;
    username?: string;
    appId?: string;
    appSecret?: string;
    /**
     * Whose the token is. With Meta's Unified login, the only one a new app gets:
     * a system user's. Left out: the account's own, from the Instagram Login of an
     * older app. Each is taken at another address.
     */
    login?: "unified";
    /** Instagram Login's: what it may sign its webhooks with. */
    instagramAppSecret?: string;
  };
  facebook: {
    pageId: string;
    /** The Page's own, which runs out as little as what it was made from. */
    accessToken: string;
    pageName?: string;
    appId?: string;
    appSecret?: string;
  };
  threads: {
    profileId: string;
    accessToken: string;
    username: string;
  };
  discord: {
    token: string;
    /** Its user ID, which its messages and mentions go by. */
    botId: string;
    /** What it is added to a server with. */
    appId: string;
    username: string;
  };
  mailbox: {
    address: string;
    /** What customers see next to the address. */
    name?: string;
  } & (
    | {
        via?: undefined;
        password: string;
        /** What it signs in with, where that is not the address. */
        user?: string;
        /** "imap.example.com:993" */
        imap: string;
        smtp: string;
      }
    | {
        /** No mailbox: a service that has the domain ($pkg/mailbox/services). */
        via: TMailService;
        key: string;
        /** Mailtrap: which of its inboxes. */
        inbox?: string;
        /** What the address is forwarded to, when its domain's mail is elsewhere. */
        forwardTo?: string;
      }
  );
  shopee: {
    partnerId: string;
    partnerKey: string;
    environment: "live" | "sandbox";
  };
  tiktok: { appId: string; appSecret: string };
  "tiktok-shop": { serviceId: string; appKey: string; appSecret: string };
  store: { url: string; key: string };
  storage: {
    endpoint: string;
    region?: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
    publicUrl: string;
  };
  email: {
    host: string;
    port: string;
    user?: string;
    password?: string;
    from: string;
  };
};

/** What is known about a service besides its keys. */
export type TConnectionState = {
  name: string | null;
  expiresAt: Date | null;
  problem: string | null;
  /** Nothing gets through until that problem is solved. */
  stopped: boolean;
  heard: boolean;
};

type TSingle = Exclude<TConnection, TAccountConnection>;
type TStored = {
  keys: TConnectionKeys[TConnection];
  state: TConnectionState;
};

/** What an account of each service is told apart by, and its channel is too. */
const ACCOUNT_OF: {
  [K in TAccountConnection]: (keys: TConnectionKeys[K]) => string;
} = {
  whatsapp: (keys) => keys.phoneNumberId,
  "whatsapp-web": (keys) => keys.phone,
  instagram: (keys) => keys.accountId,
  facebook: (keys) => keys.pageId,
  threads: (keys) => keys.profileId,
  discord: (keys) => keys.botId,
  mailbox: (keys) => keys.address,
};

/** "whatsapp:106540352242922"; a service without accounts is just its name. */
export function connectionId<K extends TConnection>(
  service: K,
  keys: TConnectionKeys[K]
): string {
  const account = ACCOUNT_OF[service as TAccountConnection] as
    | ((keys: TConnectionKeys[K]) => string)
    | undefined;
  return account ? `${service}:${account(keys)}` : service;
}

export function parseConnectionId(id: string): {
  service: string;
  account: string | null;
} {
  const at = id.indexOf(":");
  return at < 0
    ? { service: id, account: null }
    : { service: id.slice(0, at), account: id.slice(at + 1) };
}

/** Instagram's own tokens begin with "IG", everything else of Meta's with "EA". */
export const isInstagramLogin = (token: string) => !token.startsWith("EA");

const fromEnvironment: {
  [K in TConnection]: () => TConnectionKeys[K] | null;
} = {
  whatsapp: () =>
    env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_ACCESS_TOKEN
      ? {
          phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
          accessToken: env.WHATSAPP_ACCESS_TOKEN,
          displayPhone: env.WHATSAPP_DISPLAY_PHONE,
          accountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
          appId: env.META_APP_ID,
          appSecret: env.META_APP_SECRET,
        }
      : null,
  instagram: () =>
    env.INSTAGRAM_ACCOUNT_ID && env.INSTAGRAM_ACCESS_TOKEN
      ? {
          accountId: env.INSTAGRAM_ACCOUNT_ID,
          accessToken: env.INSTAGRAM_ACCESS_TOKEN,
          username: env.INSTAGRAM_USERNAME,
          appId: env.META_APP_ID,
          appSecret: env.META_APP_SECRET,
          login: isInstagramLogin(env.INSTAGRAM_ACCESS_TOKEN)
            ? undefined
            : "unified",
          instagramAppSecret: env.INSTAGRAM_APP_SECRET,
        }
      : null,
  shopee: () =>
    env.SHOPEE_PARTNER_ID && env.SHOPEE_PARTNER_KEY
      ? {
          partnerId: env.SHOPEE_PARTNER_ID,
          partnerKey: env.SHOPEE_PARTNER_KEY,
          environment: env.SHOPEE_ENV,
        }
      : null,
  tiktok: () =>
    env.TIKTOK_APP_ID && env.TIKTOK_APP_SECRET
      ? { appId: env.TIKTOK_APP_ID, appSecret: env.TIKTOK_APP_SECRET }
      : null,
  "tiktok-shop": () =>
    env.TIKTOK_SHOP_APP_KEY &&
    env.TIKTOK_SHOP_APP_SECRET &&
    env.TIKTOK_SHOP_SERVICE_ID
      ? {
          serviceId: env.TIKTOK_SHOP_SERVICE_ID,
          appKey: env.TIKTOK_SHOP_APP_KEY,
          appSecret: env.TIKTOK_SHOP_APP_SECRET,
        }
      : null,
  // A phone's yes cannot be written down.
  "whatsapp-web": () => null,
  mailbox: () => null,
  discord: () => null,
  facebook: () => null,
  threads: () => null,
  store: () =>
    env.STORE_API_URL && env.STORE_API_KEY
      ? { url: env.STORE_API_URL, key: env.STORE_API_KEY }
      : null,
  // The schema lets none of these four through without the others.
  storage: () =>
    env.S3_ENDPOINT
      ? {
          endpoint: env.S3_ENDPOINT,
          region: env.S3_REGION,
          bucket: env.S3_BUCKET as string,
          accessKeyId: env.S3_ACCESS_KEY_ID as string,
          secretAccessKey: env.S3_SECRET_ACCESS_KEY as string,
          publicUrl: env.S3_PUBLIC_URL as string,
        }
      : null,
  email: () =>
    env.MAIL_HOST && env.MAIL_FROM
      ? {
          host: env.MAIL_HOST,
          port: String(env.MAIL_PORT),
          user: env.MAIL_USER,
          password: env.MAIL_PASSWORD,
          from: env.MAIL_FROM,
        }
      : null,
};

/** By connection id. */
let pasted: ReadonlyMap<string, TStored> = new Map();

/** Replaces everything pasted in the app with what the database holds now. */
export function usePasted(next: ReadonlyMap<string, TStored>) {
  pasted = next;
}

/** The keys of a service there is one of. */
export function keysOf<K extends TSingle>(service: K) {
  return ((pasted.get(service)?.keys as TConnectionKeys[K]) ??
    fromEnvironment[service]()) as TConnectionKeys[K] | null;
}

export type TAccount<K extends TAccountConnection> = {
  id: string;
  account: string;
  keys: TConnectionKeys[K];
  source: "app" | "server";
};

/** Every account of a service, the ones pasted in the app first. */
export function accountsOf<K extends TAccountConnection>(
  service: K
): TAccount<K>[] {
  const accounts: TAccount<K>[] = [];
  for (const [id, stored] of pasted) {
    const parsed = parseConnectionId(id);
    if (parsed.service !== service || parsed.account === null) continue;
    const keys = stored.keys as TConnectionKeys[K];
    accounts.push({ id, account: parsed.account, keys, source: "app" });
  }
  const keys = fromEnvironment[service]() as TConnectionKeys[K] | null;
  if (keys) {
    const id = connectionId(service, keys);
    if (!pasted.has(id)) {
      const account = ACCOUNT_OF[service](keys as never);
      accounts.push({ id, account, keys, source: "server" });
    }
  }
  return accounts;
}

export const accountOf = <K extends TAccountConnection>(
  service: K,
  account: string
): TConnectionKeys[K] | null =>
  accountsOf(service).find((one) => one.account === account)?.keys ?? null;

export const isOn = (service: TConnection): boolean =>
  service in ACCOUNT_OF
    ? accountsOf(service as TAccountConnection).length > 0
    : keysOf(service as TSingle) !== null;

export function sourceOf(service: TSingle): "app" | "server" | null {
  if (pasted.has(service)) return "app";
  return fromEnvironment[service]() ? "server" : null;
}

/** Null for keys from the environment: nothing is kept about them. */
export const stateOf = (id: string) => pasted.get(id)?.state ?? null;

// --- Channels -----------------------------------------------------------------

/** Whether a channel that is no marketplace shop has an account behind it now. */
export function isLive(channel: {
  type: string;
  externalChannelId: string;
}): boolean {
  const behind = connectionBehind(channel);
  return behind !== null && accountOf(behind.service, behind.account) !== null;
}

/** Why nothing can be sent from such a channel; null: it can. */
export function whyNot(channel: {
  name: string;
  type: string;
  externalChannelId: string;
}): string | null {
  if (!isLive(channel)) return `${channel.name} is not connected`;
  const behind = connectionBehind(channel);
  const state = behind && stateOf(behind.id);
  return state?.stopped ? state.problem : null;
}

/**
 * Why no campaign goes out from it. Stricter: a number linked by its QR code that
 * WhatsApp has a complaint about can still answer, and writes to nobody else.
 */
export function whyNoCampaign(channel: {
  name: string;
  type: string;
  externalChannelId: string;
}): string | null {
  const trouble = whyNot(channel);
  if (trouble || !isViaPhone(channel)) return trouble;
  const behind = connectionBehind(channel);
  return (behind && stateOf(behind.id)?.problem) ?? null;
}

// --- What Meta's webhook is checked with ------------------------------------

/**
 * Every secret Meta may sign with. WhatsApp, Facebook and the Unified login sign with the
 * app's secret, an Instagram Login app with that or with its own Instagram app
 * secret, and every account can be on another app.
 */
export function metaSecrets(): string[] {
  return [
    ...new Set(
      [
        ...accountsOf("whatsapp").map(({ keys }) => keys.appSecret),
        ...accountsOf("instagram").flatMap(({ keys }) => [
          keys.appSecret,
          keys.instagramAppSecret,
        ]),
        ...accountsOf("facebook").map(({ keys }) => keys.appSecret),
        env.META_APP_SECRET,
        env.INSTAGRAM_APP_SECRET,
      ].filter((secret): secret is string => Boolean(secret))
    ),
  ];
}

/**
 * The word Meta has to repeat when the webhook is set up. Nobody has to make
 * one up: it follows from the install's own key, so it is the same each time.
 */
export const metaVerifyToken = (): string | null =>
  env.META_WEBHOOK_VERIFY_TOKEN ?? derive("meta-webhook-verify-token");
