import {
  graphRequest,
  graphUrl,
  INSTAGRAM_GRAPH,
  instagramUrl,
  MetaApiError,
} from ".";

/**
 * What it takes to connect an account at Meta, with keys that are not in use
 * yet: whether they are right, what they open, and having its messages sent
 * here. The callback address can be set for the owner, but for Instagram Login's:
 * that one is only in Meta's own dashboard.
 */

const ids = (value: string) => encodeURIComponent(value);
const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;

/** An app speaks for itself with its ID and secret. */
const appToken = (appId: string, appSecret: string) => `${appId}|${appSecret}`;

/** Throws MetaApiError when the ID and the secret do not belong together. */
export async function checkApp(appId: string, appSecret: string) {
  await graphRequest(
    `${graphUrl(ids(appId))}?fields=id,name`,
    appToken(appId, appSecret),
    { method: "GET" }
  );
}

export type TMetaToken = {
  valid: boolean;
  /** Meta's words for why it is not. */
  reason: string | null;
  appId: string | null;
  scopes: string[];
  /** Null: it does not run out. */
  expiresAt: Date | null;
};

/** What a token is good for. Throws when the app's own keys are wrong. */
export async function inspectToken(
  appId: string,
  appSecret: string,
  token: string
): Promise<TMetaToken> {
  const query = new URLSearchParams({ input_token: token });
  const json = await graphRequest(
    `${graphUrl("debug_token")}?${query}`,
    appToken(appId, appSecret),
    { method: "GET" }
  );
  const data = (json.data ?? {}) as Record<string, unknown>;
  const error = (data.error ?? {}) as Record<string, unknown>;
  const ends = Number(data.expires_at);
  return {
    valid: data.is_valid === true,
    reason: text(error.message),
    appId: data.app_id ? String(data.app_id) : null,
    scopes: Array.isArray(data.scopes) ? data.scopes.map(String) : [],
    // 0 stands for never.
    expiresAt: Number.isFinite(ends) && ends > 0 ? new Date(ends * 1000) : null,
  };
}

export type TWhatsappNumber = {
  id: string;
  phone: string;
  name: string | null;
  /** CONNECTED once it can send; PENDING until it is registered. */
  status: string | null;
};

/** The numbers of a WhatsApp Business Account. */
export async function listNumbers(
  accountId: string,
  token: string
): Promise<TWhatsappNumber[]> {
  const json = await graphRequest(
    `${graphUrl(`${ids(accountId)}/phone_numbers`)}?fields=id,display_phone_number,verified_name,status&limit=100`,
    token,
    { method: "GET" }
  );
  const rows = Array.isArray(json.data)
    ? (json.data as Record<string, unknown>[])
    : [];
  return rows.flatMap((row) =>
    row.id
      ? [
          {
            id: String(row.id),
            phone: text(row.display_phone_number) ?? "",
            name: text(row.verified_name),
            status: text(row.status),
          },
        ]
      : []
  );
}

/** Has the account's events sent to the token's app; without it none come. */
export async function listenToWhatsapp(accountId: string, token: string) {
  await graphRequest(graphUrl(`${ids(accountId)}/subscribed_apps`), token, {
    method: "POST",
  });
}

export async function stopListeningToWhatsapp(
  accountId: string,
  token: string
) {
  await graphRequest(graphUrl(`${ids(accountId)}/subscribed_apps`), token, {
    method: "DELETE",
  });
}

/**
 * Switches a verified number on for the API, which nothing in Meta's own pages
 * does. The PIN becomes the number's, or has to be the one it has.
 */
export async function registerNumber(
  numberId: string,
  pin: string,
  token: string
) {
  await graphRequest(graphUrl(`${ids(numberId)}/register`), token, {
    method: "POST",
    body: { messaging_product: "whatsapp", pin },
  });
}

/** What Palaloe reads of each, and the least it can do with. */
export const EVENTS = {
  whatsapp: {
    object: "whatsapp_business_account",
    fields: ["messages", "calls"],
    least: ["messages"],
  },
  instagram: {
    object: "instagram",
    fields: ["messages", "message_reactions", "comments"],
    least: ["messages", "message_reactions"],
  },
  facebook: {
    object: "page",
    fields: [
      "messages",
      "message_echoes",
      "message_reactions",
      "message_edits",
      "message_reads",
      "messaging_postbacks",
      "feed",
    ],
    least: ["messages", "message_echoes", "message_reactions"],
  },
} as const;
export type TDelivered = keyof typeof EVENTS;

/** Where an app has these events delivered now, if anywhere. */
export async function callbackOf(
  service: TDelivered,
  appId: string,
  appSecret: string
): Promise<{ url: string; fields: string[] } | null> {
  const json = await graphRequest(
    graphUrl(`${ids(appId)}/subscriptions`),
    appToken(appId, appSecret),
    { method: "GET" }
  );
  const rows = Array.isArray(json.data)
    ? (json.data as Record<string, unknown>[])
    : [];
  const row = rows.find(
    ({ object, active }) =>
      object === EVENTS[service].object && active !== false
  );
  const url = text(row?.callback_url);
  if (!url) return null;
  // Each is a name, or a name with the version it is sent in.
  const fields = Array.isArray(row?.fields) ? row.fields : [];
  return {
    url,
    fields: fields.map((field) =>
      String((field as { name?: unknown })?.name ?? field)
    ),
  };
}

/** Meta calls the address at once, and refuses it when the word is not echoed. */
export async function setCallback(
  service: TDelivered,
  appId: string,
  appSecret: string,
  callback: { url: string; verifyToken: string }
) {
  const { object, fields: all, least } = EVENTS[service];
  const subscribe = (fields: readonly string[]) =>
    graphRequest(
      graphUrl(`${ids(appId)}/subscriptions`),
      appToken(appId, appSecret),
      {
        method: "POST",
        body: {
          object,
          callback_url: callback.url,
          verify_token: callback.verifyToken,
          fields: fields.join(","),
          include_values: true,
        },
      }
    );
  // An app that may not have all of it still gets its messages.
  await subscribe(all).catch(() => subscribe(least));
}

export type TInstagramAccount = { id: string; username: string | null };

/** The accounts a token of the Unified login opens. */
export async function instagramAccounts(
  token: string
): Promise<TInstagramAccount[]> {
  const json = await graphRequest(
    instagramUrl(
      "unified",
      "me/assigned_instagram_accounts?fields=id,username&limit=100"
    ),
    token,
    { method: "GET" }
  );
  const rows = Array.isArray(json.data)
    ? (json.data as Record<string, unknown>[])
    : [];
  return rows.flatMap((row) =>
    row.id ? [{ id: String(row.id), username: text(row.username) }] : []
  );
}

/** Whose token of Instagram Login this is. */
export async function instagramAccount(
  token: string
): Promise<TInstagramAccount> {
  const json = await graphRequest(
    instagramUrl(undefined, "me?fields=user_id,username"),
    token,
    { method: "GET" }
  );
  // Documented as a list of one, answered as the object itself.
  const row = (Array.isArray(json.data) ? json.data[0] : json) as Record<
    string,
    unknown
  >;
  if (!row?.user_id) {
    throw new MetaApiError("Instagram did not say whose token this is", 502);
  }
  return { id: String(row.user_id), username: text(row.username) };
}

export type TPage = { id: string; name: string | null; token: string };

/** The Pages a token opens, each with a token of its own; or the one it is of. */
export async function pages(token: string): Promise<TPage[]> {
  const asRows = (json: Record<string, unknown>) =>
    (Array.isArray(json.data) ? json.data : []) as Record<string, unknown>[];
  try {
    const query = new URLSearchParams({
      fields: "id,name,access_token",
      limit: "100",
    });
    const json = await graphRequest(graphUrl(`me/accounts?${query}`), token, {
      method: "GET",
    });
    return asRows(json).flatMap((row) => {
      const own = text(row.access_token);
      return row.id && own
        ? [{ id: String(row.id), name: text(row.name), token: own }]
        : [];
    });
  } catch (error) {
    // A Page has no Pages: asked with its own token, "me" is the Page itself.
    if (!(error instanceof MetaApiError) || error.code !== 100) throw error;
    const me = await graphRequest(graphUrl("me?fields=id,name"), token, {
      method: "GET",
    });
    return me.id ? [{ id: String(me.id), name: text(me.name), token }] : [];
  }
}

/** One that lasts, for one that does not: of a Page it then has no end. */
export async function lasting(
  appId: string,
  appSecret: string,
  token: string
): Promise<string> {
  const query = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: token,
  });
  const json = await graphRequest(
    `${graphUrl("oauth/access_token")}?${query}`,
    token,
    { method: "GET" }
  );
  return text(json.access_token) ?? token;
}

/** With its comments as well, for a token that may hear of those. */
export async function listenToPage(pageId: string, token: string) {
  const { fields, least } = EVENTS.facebook;
  const subscribe = (names: readonly string[]) =>
    graphRequest(
      graphUrl(
        `${ids(pageId)}/subscribed_apps?${new URLSearchParams({ subscribed_fields: names.join(",") })}`
      ),
      token,
      { method: "POST" }
    );
  await subscribe(fields).catch(() => subscribe(least));
}

export async function stopListeningToPage(pageId: string, token: string) {
  await graphRequest(graphUrl(`${ids(pageId)}/subscribed_apps`), token, {
    method: "DELETE",
  });
}

/** With its comments as well, for a token that may read those. */
export async function listenToInstagram(
  {
    accountId,
    accessToken,
    login,
  }: { accountId: string; accessToken: string; login?: "unified" },
  { comments = false } = {}
) {
  const { fields, least } = EVENTS.instagram;
  const query = new URLSearchParams({
    subscribed_fields: (comments ? fields : least).join(","),
  });
  await graphRequest(
    instagramUrl(login, `${ids(accountId)}/subscribed_apps?${query}`),
    accessToken,
    { method: "POST" }
  );
}

/** Another 60 days for a token that is at least a day old. */
export async function renewInstagramToken(
  token: string
): Promise<{ token: string; expiresAt: Date }> {
  const query = new URLSearchParams({
    grant_type: "ig_refresh_token",
    access_token: token,
  });
  const json = await graphRequest(
    `${INSTAGRAM_GRAPH}/refresh_access_token?${query}`,
    token,
    { method: "GET" }
  );
  const renewed = text(json.access_token);
  const seconds = Number(json.expires_in);
  if (!renewed || !Number.isFinite(seconds) || seconds <= 0) {
    throw new MetaApiError("Instagram returned no new token", 502);
  }
  return { token: renewed, expiresAt: new Date(Date.now() + seconds * 1000) };
}
