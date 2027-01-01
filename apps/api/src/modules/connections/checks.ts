import type {
  TConnection,
  TConnectionFieldName,
  TConnectionQuestion,
  TMailService,
} from "@palaloe/contracts";
import { isInstagramLogin, type TConnectionKeys } from "$pkg/connections";
import * as Discord from "$pkg/discord";
import { installName } from "$pkg/install";
import { log } from "$pkg/logger";
import * as Mailbox from "$pkg/mailbox";
import * as Servers from "$pkg/mailbox/servers";
import { SERVICES, ServiceError, ServiceRefused } from "$pkg/mailbox/services";
import { sendMail } from "$pkg/mailer";
import { MetaApiError } from "$pkg/meta";
import * as Meta from "$pkg/meta/setup";
import * as Shopee from "$pkg/shopee";
import * as Storage from "$pkg/storage";
import * as Store from "$pkg/store";
import * as Threads from "$pkg/threads";
import * as Tiktok from "$pkg/tiktok";

/**
 * Whether what the owner pasted works, asked of the service itself, one check
 * per service. Every refusal says which field to look at and what to do about
 * it, for someone who has never seen an API.
 */

type TValues<K extends TConnection> = Partial<
  Record<TConnectionFieldName<K>, string>
>;

/** What the check found out on the way. */
export type TPassed<K extends TConnection> = {
  keys: TConnectionKeys[K];
  name: string | null;
  expiresAt?: Date | null;
  /** It is kept, but something still has to be done. */
  problem?: string | null;
};

/** Not kept: this is why, at this field. */
export class Refused extends Error {
  constructor(
    message: string,
    readonly field?: string
  ) {
    super(message);
  }
}

export type TCheck<K extends TConnection> = (
  values: TValues<K>,
  about: {
    /** Who is asking, for a test email. */
    email: string;
    /** The account being changed; null while adding one. */
    account: string | null;
    /** The ones there are already, so none is added twice. */
    taken: string[];
  }
) => Promise<TPassed<K> | { ask: TConnectionQuestion }>;

/** The required fields are known to be there when a check runs. */
const given = (value: string | undefined) => value as string;

const isTimeout = (error: unknown) =>
  error instanceof Error && error.name === "TimeoutError";

/** Turns what a call to Meta threw into words, at the field it is about. */
async function asking<T>(
  field: string,
  what: string,
  call: () => Promise<T>
): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof MetaApiError) {
      throw new Refused(`${what} Meta says: ${error.message}`, field);
    }
    throw new Refused(
      isTimeout(error)
        ? "Meta did not answer in time. Try again."
        : "Meta could not be reached from this server"
    );
  }
}

/** What Meta refuses a new number for, in its own codes. */
const REGISTRATION: Record<number, { field: string; message: string }> = {
  133005: {
    field: "pin",
    message:
      "This number has another PIN already. Change it in WhatsApp Manager if nobody knows it.",
  },
  133006: {
    field: "accountId",
    message: "Verify this number in WhatsApp Manager first, then come back",
  },
};

async function register(numberId: string, pin: string, token: string) {
  try {
    await Meta.registerNumber(numberId, pin, token);
  } catch (error) {
    const known =
      error instanceof MetaApiError && REGISTRATION[error.code ?? 0];
    if (known) throw new Refused(known.message, known.field);
    await asking("pin", "The number was not switched on.", () => {
      throw error;
    });
  }
}

/** A number that is there, but was never switched on for the API. */
const ASLEEP = new Set(["PENDING", "DISCONNECTED"]);

const WRONG_APP = "This isn't the secret of that app ID.";
const NEEDS = {
  whatsapp: ["whatsapp_business_messaging", "whatsapp_business_management"],
  instagram: ["instagram_basic", "instagram_manage_messages"],
  facebook: ["pages_messaging", "pages_manage_metadata"],
  threads: [
    "threads_basic",
    "threads_read_replies",
    "threads_manage_replies",
    "threads_content_publish",
  ],
};

/** The keys belong together, and the token may do what it is for. */
async function rightToken(
  appId: string,
  appSecret: string,
  accessToken: string,
  needs: string[]
) {
  const token = await asking("appSecret", WRONG_APP, () =>
    Meta.inspectToken(appId, appSecret, accessToken)
  );
  if (!token.valid) {
    throw new Refused(
      `This token doesn't work${token.reason ? `. Meta says: ${token.reason}` : ""}`,
      "accessToken"
    );
  }
  if (token.appId && token.appId !== appId) {
    throw new Refused(
      "This token was made for another app. Pick this one when you generate it.",
      "accessToken"
    );
  }
  const missing = needs.filter((scope) => !token.scopes.includes(scope));
  if (missing.length > 0) {
    throw new Refused(
      `Generate the token again with ${missing.join(" and ")} ticked`,
      "accessToken"
    );
  }
  return token;
}

const whatsapp: TCheck<"whatsapp"> = async (values, { account, taken }) => {
  const appId = given(values.appId);
  const appSecret = given(values.appSecret);
  const accessToken = given(values.accessToken);
  const accountId = given(values.accountId);
  const token = await rightToken(appId, appSecret, accessToken, NEEDS.whatsapp);

  const all = await asking(
    "accountId",
    "This token can't open that WhatsApp account.",
    () => Meta.listNumbers(accountId, accessToken)
  ).catch((error: Refused) => {
    // The other ID on Meta's page: it opens, and has no numbers in it.
    throw error.message.includes("nonexisting field (phone_numbers)")
      ? new Refused(
          "This is the ID of a number. Paste the Messaging account ID: Meta shows both.",
          "accountId"
        )
      : error;
  });
  if (all.length === 0) {
    throw new Refused(
      "This WhatsApp account has no number yet. Add one first.",
      "accountId"
    );
  }
  const numbers = all.filter(({ id }) =>
    account ? id === account : !taken.includes(id)
  );
  if (numbers.length === 0) {
    throw new Refused(
      account
        ? "This number is not in that WhatsApp account"
        : "Every number of this WhatsApp account is connected already",
      "accountId"
    );
  }
  const number =
    numbers.length === 1
      ? numbers[0]
      : numbers.find(({ id }) => id === values.phoneNumberId);
  if (!number) {
    return {
      ask: {
        field: "phoneNumberId",
        options: numbers.map(({ id, phone, name }) => ({
          value: id,
          label: [phone, name].filter(Boolean).join(", ") || id,
        })),
      },
    };
  }

  if (number.status && ASLEEP.has(number.status)) {
    if (!values.pin) return { ask: { field: "pin", options: [] } };
    await register(number.id, values.pin, accessToken);
  }
  await asking("accountId", "Messages from this account can't be read.", () =>
    Meta.listenToWhatsapp(accountId, accessToken)
  );
  const displayPhone = number.phone.replace(/\D/g, "") || undefined;
  return {
    keys: {
      phoneNumberId: number.id,
      accessToken,
      displayPhone,
      displayName: number.name ?? undefined,
      accountId,
      appId,
      appSecret,
    },
    name: [number.name, number.phone].filter(Boolean).join(", ") || null,
    expiresAt: token.expiresAt,
  };
};

/** Nothing is lost when this fails: it is tried again once the webhook is there. */
export async function listenOrSay(
  keys: TConnectionKeys["instagram"]
): Promise<string | null> {
  try {
    // A token without comments still gets its messages.
    await Meta.listenToInstagram(keys, { comments: true }).catch(() =>
      Meta.listenToInstagram(keys)
    );
    return null;
  } catch (error) {
    log.warn("Instagram's messages are not sent here yet", { error });
    return "Instagram isn't sending messages here yet. Set the webhook, then check again.";
  }
}

/** Meta gives a new app only its Unified login; an older one may be on Instagram Login. */
const instagram: TCheck<"instagram"> = (values, about) =>
  isInstagramLogin(given(values.accessToken))
    ? withInstagramLogin(values, about)
    : withUnifiedLogin(values, about);

const withUnifiedLogin: TCheck<"instagram"> = async (values, about) => {
  const appId = given(values.appId);
  const appSecret = given(values.appSecret);
  const accessToken = given(values.accessToken);
  const token = await rightToken(
    appId,
    appSecret,
    accessToken,
    NEEDS.instagram
  );
  const all = await asking(
    "accessToken",
    "This token can't say which accounts it opens.",
    () => Meta.instagramAccounts(accessToken)
  );
  if (all.length === 0) {
    throw new Refused(
      "This token opens no Instagram account. Generate it again, and choose yours on the way.",
      "accessToken"
    );
  }
  const accounts = all.filter(({ id }) =>
    about.account ? id === about.account : !about.taken.includes(id)
  );
  const names = all.map(({ id, username }) => `@${username ?? id}`).join(", ");
  if (accounts.length === 0) {
    throw new Refused(
      about.account
        ? `This token is for ${names}. Add that one as another account.`
        : `Connected already: ${names}`,
      "accessToken"
    );
  }
  const account =
    accounts.length === 1
      ? accounts[0]
      : accounts.find(({ id }) => id === values.instagramId);
  if (!account) {
    return {
      ask: {
        field: "instagramId",
        options: accounts.map(({ id, username }) => ({
          value: id,
          label: username ? `@${username}` : id,
        })),
      },
    };
  }
  const keys: TConnectionKeys["instagram"] = {
    accountId: account.id,
    accessToken,
    username: account.username ?? undefined,
    appId,
    appSecret,
    login: "unified",
  };
  return {
    keys,
    name: account.username ? `@${account.username}` : null,
    expiresAt: token.expiresAt,
    problem: await listenOrSay(keys),
  };
};

const withInstagramLogin: TCheck<"instagram"> = async (values, about) => {
  const appId = given(values.appId);
  const appSecret = given(values.appSecret);
  const accessToken = given(values.accessToken);
  await asking("appSecret", WRONG_APP, () => Meta.checkApp(appId, appSecret));
  const account = await asking("accessToken", "This token doesn't work.", () =>
    Meta.instagramAccount(accessToken)
  );
  if (about.account && account.id !== about.account) {
    throw new Refused(
      `This token is @${account.username}'s. Add that one as another account.`,
      "accessToken"
    );
  }
  if (!about.account && about.taken.includes(account.id)) {
    throw new Refused(
      `@${account.username} is connected already`,
      "accessToken"
    );
  }
  // Its webhooks may be signed with this one, which only such an app has.
  if (!values.instagramAppSecret) {
    return { ask: { field: "instagramAppSecret", options: [] } };
  }
  const keys: TConnectionKeys["instagram"] = {
    accountId: account.id,
    accessToken,
    username: account.username ?? undefined,
    appId,
    appSecret,
    instagramAppSecret: values.instagramAppSecret,
  };
  return {
    keys,
    name: account.username ? `@${account.username}` : null,
    problem: await listenOrSay(keys),
  };
};

const facebook: TCheck<"facebook"> = async (values, about) => {
  const appId = given(values.appId);
  const appSecret = given(values.appSecret);
  const pasted = given(values.accessToken);
  const token = await rightToken(appId, appSecret, pasted, NEEDS.facebook);
  // One made in Meta's Explorer is good for an hour. What is made of it lasts.
  const accessToken = token.expiresAt
    ? await Meta.lasting(appId, appSecret, pasted).catch(() => pasted)
    : pasted;
  const all = await asking(
    "accessToken",
    "This token can't say which Pages it opens.",
    () => Meta.pages(accessToken)
  );
  if (all.length === 0) {
    throw new Refused(
      "This token opens no Page. Generate it again, and choose yours on the way.",
      "accessToken"
    );
  }
  const pages = all.filter(({ id }) =>
    about.account ? id === about.account : !about.taken.includes(id)
  );
  const names = all.map(({ id, name }) => name ?? id).join(", ");
  if (pages.length === 0) {
    throw new Refused(
      about.account
        ? `This token is for ${names}. Add that one as another account.`
        : `Connected already: ${names}`,
      "accessToken"
    );
  }
  const page =
    pages.length === 1
      ? pages[0]
      : pages.find(({ id }) => id === values.pageId);
  if (!page) {
    return {
      ask: {
        field: "pageId",
        options: pages.map(({ id, name }) => ({
          value: id,
          label: name ?? id,
        })),
      },
    };
  }
  await asking("accessToken", "Messages to this Page can't be read.", () =>
    Meta.listenToPage(page.id, page.token)
  );
  const own = await Meta.inspectToken(appId, appSecret, page.token).catch(
    () => null
  );
  return {
    keys: {
      pageId: page.id,
      accessToken: page.token,
      pageName: page.name ?? undefined,
      appId,
      appSecret,
    },
    name: page.name,
    expiresAt: own ? own.expiresAt : token.expiresAt,
  };
};

/** Nothing is set up there: what is new is asked for, from here. */
const threads: TCheck<"threads"> = async (values, about) => {
  const accessToken = given(values.accessToken);
  const profile = await asking("accessToken", "This token doesn't work.", () =>
    Threads.whoIs(accessToken)
  );
  if (about.account && about.account !== profile.id) {
    throw new Refused(
      `This token is @${profile.username}'s. Add that one as another account.`,
      "accessToken"
    );
  }
  if (!about.account && about.taken.includes(profile.id)) {
    throw new Refused(
      `@${profile.username} is connected already`,
      "accessToken"
    );
  }
  // It only says so of a tester's own token. Of any other, its first call will.
  const { scopes, expiresAt } = await Threads.inspect(accessToken).catch(
    () => ({ scopes: null, expiresAt: null })
  );
  const missing = scopes
    ? NEEDS.threads.filter((scope) => !scopes.includes(scope))
    : [];
  if (missing.length > 0) {
    throw new Refused(
      `Generate the token again with ${missing.join(" and ")} added`,
      "accessToken"
    );
  }
  return {
    keys: { profileId: profile.id, accessToken, username: profile.username },
    name: `@${profile.username}`,
    expiresAt,
  };
};

/** Shopee's codes for keys that are wrong, rather than anything else. */
const SHOPEE_KEYS = /sign|partner/i;

const shopee: TCheck<"shopee"> = async (values) => {
  const keys: TConnectionKeys["shopee"] = {
    partnerId: given(values.partnerId),
    partnerKey: given(values.partnerKey),
    environment: values.environment === "sandbox" ? "sandbox" : "live",
  };
  try {
    // The one call an app can make for itself, without a shop.
    await Shopee.getLostPushMessages(keys);
  } catch (error) {
    if (!(error instanceof Shopee.ShopeeApiError)) {
      throw new Refused("Shopee could not be reached from this server");
    }
    const about = `${error.code ?? ""} ${error.message}`;
    if (SHOPEE_KEYS.test(about)) {
      throw new Refused(
        `Shopee refused this ID and key. It says: ${error.message}`,
        "partnerKey"
      );
    }
    // The keys were right; the app may just not be allowed to ask this.
    log.warn("Shopee refused the check for another reason", { about });
  }
  return { keys, name: `App ${keys.partnerId}` };
};

const tiktok: TCheck<"tiktok"> = async (values) => {
  const keys = {
    appId: given(values.appId),
    appSecret: given(values.appSecret),
  };
  try {
    await Tiktok.callback(keys);
  } catch (error) {
    throw error instanceof Tiktok.TiktokApiError
      ? new Refused(
          `TikTok refused this ID and secret. It says: ${error.message}`,
          "appSecret"
        )
      : new Refused("TikTok could not be reached from this server");
  }
  return { keys, name: `App ${keys.appId}` };
};

/** Nothing can be asked without a seller: signing in as one is the check. */
const tiktokShop: TCheck<"tiktok-shop"> = async (values) => ({
  keys: {
    serviceId: given(values.serviceId),
    appKey: given(values.appKey),
    appSecret: given(values.appSecret),
  },
  name: `App ${values.appKey}`,
});

const store: TCheck<"store"> = async (values) => {
  const keys = { url: given(values.url), key: given(values.key) };
  try {
    await Store.searchProducts("a", 1, keys);
  } catch (error) {
    throw new Refused(
      error instanceof Error ? error.message : "The store could not be reached",
      error instanceof Error && /HTTP 40[13]/.test(error.message)
        ? "key"
        : "url"
    );
  }
  return { keys, name: new URL(keys.url).host };
};

/** Bun's words for an address where nothing takes files. */
const NOBODY_THERE = /TLS|Connection|Socket|resolve|ENOTFOUND|ECONN/i;

const storage: TCheck<"storage"> = async (values) => {
  const keys: TConnectionKeys["storage"] = {
    endpoint: given(values.endpoint),
    region: values.region,
    bucket: given(values.bucket),
    accessKeyId: given(values.accessKeyId),
    secretAccessKey: given(values.secretAccessKey),
    publicUrl: given(values.publicUrl),
  };
  const checked = await Storage.check(keys);
  if (!checked.ok) {
    if (checked.at === "write" && NOBODY_THERE.test(checked.reason)) {
      throw new Refused("No storage answers at this address", "endpoint");
    }
    throw checked.at === "write"
      ? new Refused(
          `A test file couldn't be saved in the bucket (${checked.reason})`,
          /bucket/i.test(checked.reason) ? "bucket" : "secretAccessKey"
        )
      : new Refused(
          `The test file was saved, but can't be opened at this address: ${checked.reason}`,
          "publicUrl"
        );
  }
  return { keys, name: keys.bucket };
};

const email: TCheck<"email"> = async (values, about) => {
  const keys: TConnectionKeys["email"] = {
    host: given(values.host),
    port: given(values.port),
    user: values.user,
    password: values.password,
    from: given(values.from),
  };
  try {
    await sendMail(
      {
        to: about.email,
        subject: `${await installName()} can send email`,
        text: "It works: password reset links will arrive like this one.",
        html: "<p>It works: password reset links will arrive like this one.</p>",
      },
      keys
    );
  } catch (error) {
    const { code, message } = error as { code?: string; message?: string };
    if (code === "EAUTH") {
      throw new Refused(
        "The server refused this user and password",
        "password"
      );
    }
    if (["ECONNECTION", "ETIMEDOUT", "EDNS", "ESOCKET"].includes(code ?? "")) {
      throw new Refused("No mail server answers at this address", "host");
    }
    throw new Refused(
      `The mail server says: ${message ?? "no"}`.slice(0, 300),
      code === "EENVELOPE" ? "from" : undefined
    );
  }
  return { keys, name: keys.from.replace(/^.*<(.+)>\s*$/, "$1") };
};

/** One without a mailbox: whether the service has its domain. */
async function atService(
  values: TValues<"mailbox">
): Promise<TConnectionKeys["mailbox"]> {
  const via = values.via as TMailService;
  const address = given(values.address);
  const { key } = values;
  if (!key) throw new Refused("Fill this in", "key");
  try {
    return {
      address,
      name: values.name || undefined,
      via,
      key,
      ...(await SERVICES[via].prepare(key, address)),
    };
  } catch (error) {
    if (error instanceof ServiceRefused) {
      throw new Refused(error.message, error.field);
    }
    throw new Refused(
      error instanceof ServiceError
        ? error.message
        : `${SERVICES[via].name} could not be reached from this server`
    );
  }
}

const mailbox: TCheck<"mailbox"> = async (values, about) => {
  const address = given(values.address);
  if (!about.account && about.taken.includes(address)) {
    throw new Refused("This address is connected already", "address");
  }
  const { via } = values;
  if (via) return { keys: await atService(values), name: address };
  if (!values.password) throw new Refused("Fill this in", "password");
  let { imap, smtp } = values;
  if (!imap || !smtp) {
    const found = await Servers.find(address);
    if (found.kind === "microsoft") {
      throw new Refused(
        "Microsoft lets no app in with a password any more. Forward this address to another mailbox, and connect that one.",
        "address"
      );
    }
    if (found.kind === "unknown") {
      const server = address.replace(/^.*@/, "mail.");
      throw new Refused(
        `Its mail server was not found. It is often called ${server}.`,
        "imap"
      );
    }
    imap ||= found.servers.imap;
    smtp ||= found.servers.smtp;
  }
  const keys: Mailbox.TOwnKeys = {
    address,
    password: values.password,
    name: values.name || undefined,
    user: values.user || undefined,
    imap,
    smtp,
  };
  const provider = Servers.providerAt(imap);
  const trying = async (field: "imap" | "smtp", run: () => Promise<void>) => {
    try {
      await run();
    } catch (error) {
      if (error instanceof Mailbox.MailboxRefused) {
        throw new Refused(
          provider?.appPassword
            ? `${provider.name} wants an app password here, not your own. Make one at ${provider.appPassword}.`
            : "The mail server refused this address and password",
          "password"
        );
      }
      throw new Refused(
        error instanceof Error ? error.message : "It did not answer",
        field
      );
    }
  };
  await trying("imap", () => Mailbox.tryReading(keys));
  await trying("smtp", () => Mailbox.trySending(keys));
  return { keys, name: address };
};

/** Says no when the bot may not read what people write, and it cannot be let. */
const discord: TCheck<"discord"> = async (values, about) => {
  const token = given(values.token).replace(/^Bot(?=\S{20})/i, "");
  const asked = async <T>(ask: () => Promise<T>): Promise<T> => {
    try {
      return await ask();
    } catch (error) {
      const isRefused =
        error instanceof Discord.DiscordError && error.status === 401;
      throw new Refused(
        isRefused
          ? "Discord doesn't take this token. Press Reset Token on the Bot page, and copy the new one."
          : error instanceof Error
            ? error.message
            : "Discord could not be reached",
        isRefused ? "token" : undefined
      );
    }
  };
  let bot = await asked(() => Discord.whoIs(token));
  if (!about.account && about.taken.includes(bot.id)) {
    throw new Refused("This bot is connected already", "token");
  }
  if (about.account && about.account !== bot.id) {
    throw new Refused("This token is of another bot", "token");
  }
  if (!bot.readsMessages) {
    // Nobody has to look for that switch, as long as Discord lets us.
    await Discord.letRead(token).catch(() => undefined);
    bot = await asked(() => Discord.whoIs(token));
  }
  if (!bot.readsMessages) {
    throw new Refused(
      "Switch on Message Content Intent on the Bot page first, or it can't read what people write",
      "token"
    );
  }
  const { id: botId, appId, username } = bot;
  return { keys: { token, botId, appId, username }, name: username };
};

/** There is nothing to paste for it: links.ts asks the phone. */
const whatsappWeb: TCheck<"whatsapp-web"> = async () => {
  throw new Refused("This one is linked by its QR code");
};

export const CHECKS: { [K in TConnection]: TCheck<K> } = {
  whatsapp,
  "whatsapp-web": whatsappWeb,
  instagram,
  facebook,
  threads,
  discord,
  mailbox,
  shopee,
  tiktok,
  "tiktok-shop": tiktokShop,
  store,
  storage,
  email,
};
