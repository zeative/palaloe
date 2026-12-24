import { z } from "zod";

/**
 * The environment, checked once when the process starts. A missing or
 * malformed variable stops it with the variable's name, rather than failing
 * on the first request that needs it. Read `env`, never `process.env`.
 */

/** An unset variable and an empty one (`MAIL_HOST=`) mean the same. */
const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);
const optionalUrl = optional.pipe(z.url({ protocol: /^https?$/ }).optional());
const number = (fallback: number, max: number, min = 0) =>
  optional
    .transform((value) => (value === undefined ? fallback : Number(value)))
    .pipe(z.number("must be a number").int().min(min).max(max));
const port = (fallback: number) => number(fallback, 65_535, 1);

export const envSchema = z
  .object({
    DATABASE_URL: z
      .string({
        error: "required, e.g. postgres://user:pass@localhost:5432/palaloe",
      })
      .min(1, "required, e.g. postgres://user:pass@localhost:5432/palaloe"),
    PORT: port(8000),
    /** The address it listens on. 127.0.0.1 keeps it to this machine. */
    HOST: optional.pipe(z.string().default("0.0.0.0")),
    /** The least serious lines written to the log. */
    LOG_LEVEL: optional.pipe(
      z.enum(["info", "warn", "error", "silent"]).default("info")
    ),

    /**
     * The web app's public address, e.g. https://inbox.example.com. Password
     * reset emails link to it, marketplaces send sellers back to it, and it
     * is the only origin CORS allows.
     */
    WEB_URL: optionalUrl,

    /**
     * Proxies in front of the API that append to X-Forwarded-For. 0 trusts
     * none of it. Too high, and callers can fake their address and dodge the
     * sign-in limit.
     */
    TRUST_PROXY_HOPS: number(0, 10),

    /**
     * The first owner, created when the database has nobody in it. Ignored
     * afterwards: change the password in the app.
     */
    OWNER_EMAIL: optional.pipe(z.email().optional()),
    OWNER_PASSWORD: optional.pipe(
      z.string().min(8, "at least 8 characters").optional()
    ),

    // Password reset emails, over SMTP. Off until MAIL_HOST is set.
    MAIL_HOST: optional,
    MAIL_PORT: port(587),
    MAIL_USER: optional,
    MAIL_PASSWORD: optional,
    /** e.g. Palaloe <no-reply@example.com> */
    MAIL_FROM: optional,

    // Attachments and template headers, in any S3-compatible bucket (MinIO,
    // Cloudflare R2, AWS S3). Off until S3_ENDPOINT is set.
    /** With its scheme, e.g. http://localhost:9000 */
    S3_ENDPOINT: optionalUrl,
    S3_REGION: optional.pipe(z.string().default("auto")),
    S3_BUCKET: optional,
    S3_ACCESS_KEY_ID: optional,
    S3_SECRET_ACCESS_KEY: optional,
    /** Where the bucket is served from publicly: Meta fetches files there. */
    S3_PUBLIC_URL: optional.pipe(
      z
        .url({
          protocol: /^https$/,
          error: "must be https: Meta and browsers fetch files there",
        })
        .optional()
    ),

    /**
     * The shop's own system, so the AI can look up products and orders and
     * the inbox can show a customer's orders. Palaloe calls two endpoints on
     * it: docs/store-connection.md.
     */
    STORE_API_URL: optionalUrl,
    /** Sent to the store as a bearer token. */
    STORE_API_KEY: optional,

    /**
     * The inbox: WhatsApp Cloud API and Instagram API with Instagram Login.
     * Off until configured; a channel is on once its ID and token are both
     * set, and every channel then needs the webhook verify token and the
     * secret Meta signs its webhooks with.
     */
    META_GRAPH_API_VERSION: z
      .string()
      .trim()
      .regex(/^v\d+\.\d+$/, 'a Graph API version, e.g. "v27.0"')
      .default("v27.0"),
    /** Meta app secret: signs WhatsApp webhooks (X-Hub-Signature-256). */
    META_APP_SECRET: optional,
    /** Any string of your choosing, typed again into the App Dashboard. */
    META_WEBHOOK_VERIFY_TOKEN: optional,
    WHATSAPP_PHONE_NUMBER_ID: optional,
    /** A system user access token with whatsapp_business_messaging. */
    WHATSAPP_ACCESS_TOKEN: optional,
    /** The business number as shown to customers, international digits. */
    WHATSAPP_DISPLAY_PHONE: optional,
    /**
     * The WhatsApp Business Account the number belongs to. Message
     * templates live on it: without it they can be drafted, not submitted.
     */
    WHATSAPP_BUSINESS_ACCOUNT_ID: optional,
    /**
     * The Meta app's ID. A template with an image, video or document header
     * needs a sample uploaded through the app before Meta reviews it.
     */
    META_APP_ID: optional,
    /** The Instagram professional account ID (`entry.id` in its webhooks). */
    INSTAGRAM_ACCOUNT_ID: optional,
    /** An Instagram User access token with instagram_business_manage_messages. */
    INSTAGRAM_ACCESS_TOKEN: optional,
    INSTAGRAM_USERNAME: optional,
    /** Instagram app secret, when Instagram webhooks are not signed with META_APP_SECRET. */
    INSTAGRAM_APP_SECRET: optional,

    /**
     * OpenAI API key for the AI: auto-replies, drafts and the knowledge base.
     * Without it the AI stays off and knowledge entries wait unindexed.
     */
    OPENAI_API_KEY: optional,
    /** A gateway that speaks OpenAI's API and serves the same models. */
    OPENAI_BASE_URL: optional.pipe(
      z.url({ protocol: /^https?$/ }).default("https://api.openai.com/v1")
    ),
    /**
     * Embedding model for the knowledge base. Changing it re-embeds every
     * entry (reindex-all), since vectors of two models do not compare.
     */
    OPENAI_EMBEDDING_MODEL: optional.pipe(
      z.string().default("text-embedding-3-small")
    ),

    /**
     * Marketplace buyer chat: Shopee and TikTok Shop (shown as
     * "Tokopedia & Shop"). Off until the app credentials are set. Shops are
     * then connected from the Accounts page (OAuth), and their per-shop tokens are kept
     * in the database, encrypted with SECRETS_KEY.
     */
    /** 32 random bytes, base64: `openssl rand -base64 32`. */
    SECRETS_KEY: optional.pipe(
      z
        .string()
        .refine(
          (value) => Buffer.from(value, "base64").length === 32,
          "must be 32 random bytes in base64 — generate one with `openssl rand -base64 32`"
        )
        .optional()
    ),
    /** This API's public origin; webhook URLs (and Shopee's push signature) are built on it. */
    API_PUBLIC_URL: optionalUrl,
    /** Shopee Open Platform app ("Seller In House System", with Chat API approved). */
    SHOPEE_PARTNER_ID: optional.pipe(
      z
        .string()
        .regex(/^\d{1,20}$/, "the numeric partner_id from the Shopee Console")
        .optional()
    ),
    SHOPEE_PARTNER_KEY: optional,
    /** "sandbox" uses Shopee's test hosts and the Test partner_id/key. */
    SHOPEE_ENV: z.enum(["live", "sandbox"]).default("live"),
    /** TikTok Shop Partner Center app with the customer service scope. */
    TIKTOK_SHOP_APP_KEY: optional,
    TIKTOK_SHOP_APP_SECRET: optional,
    /** The app's service ID, used to build the seller authorization link. */
    TIKTOK_SHOP_SERVICE_ID: optional,
  })
  .superRefine((value, ctx) => {
    const require = (key: keyof typeof value, message: string) => {
      if (!value[key]) {
        ctx.addIssue({ code: "custom", path: [key], message });
      }
    };

    /** Half a set of credentials would look like the feature is simply off. */
    const together = (keys: (keyof typeof value)[]) => {
      if (!keys.some((key) => value[key])) return;
      for (const key of keys) {
        const others = keys.filter((other) => other !== key).join(", ");
        require(key, `required together with ${others}`);
      }
    };
    together(["OWNER_EMAIL", "OWNER_PASSWORD"]);
    together(["MAIL_HOST", "MAIL_FROM"]);
    together(["STORE_API_URL", "STORE_API_KEY"]);
    together([
      "S3_ENDPOINT",
      "S3_BUCKET",
      "S3_ACCESS_KEY_ID",
      "S3_SECRET_ACCESS_KEY",
      "S3_PUBLIC_URL",
    ]);

    // Half a channel would answer "not configured" while its variables are
    // visibly set, and a channel without the webhook secrets would accept
    // unsigned messages or never be verified by Meta.
    const channels = [
      ["WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN"],
      ["INSTAGRAM_ACCOUNT_ID", "INSTAGRAM_ACCESS_TOKEN"],
    ] as const;
    for (const pair of channels) {
      if (pair.some((key) => value[key])) {
        for (const key of pair) {
          require(key, `required once ${pair.join(" or ")} is set`);
        }
        require("META_WEBHOOK_VERIFY_TOKEN", "required once a WhatsApp or Instagram channel is configured");
      }
    }
    if (value.WHATSAPP_PHONE_NUMBER_ID) {
      require("META_APP_SECRET", "required once WHATSAPP_PHONE_NUMBER_ID is set — webhooks are verified with it");
    }
    if (
      value.INSTAGRAM_ACCOUNT_ID &&
      !value.META_APP_SECRET &&
      !value.INSTAGRAM_APP_SECRET
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["INSTAGRAM_APP_SECRET"],
        message:
          "INSTAGRAM_APP_SECRET or META_APP_SECRET is required once INSTAGRAM_ACCOUNT_ID is set",
      });
    }

    // A marketplace app without its pair, or without the key that encrypts
    // shop tokens and the URLs the OAuth redirect and webhooks are built on,
    // would show "connect" and then fail halfway through it.
    const marketplaces = [
      ["SHOPEE_PARTNER_ID", "SHOPEE_PARTNER_KEY"],
      [
        "TIKTOK_SHOP_APP_KEY",
        "TIKTOK_SHOP_APP_SECRET",
        "TIKTOK_SHOP_SERVICE_ID",
      ],
    ] as const;
    for (const group of marketplaces) {
      if (group.some((key) => value[key])) {
        for (const key of group) {
          require(key, `required once ${group.join(" or ")} is set`);
        }
        require("SECRETS_KEY", "required once a marketplace app is configured — shop tokens are encrypted with it");
        require("WEB_URL", "required once a marketplace app is configured — sellers are sent back to it");
        require("API_PUBLIC_URL", "required once a marketplace app is configured — webhook URLs are built on it");
      }
    }
  });

export type Env = z.output<typeof envSchema>;

function read(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map(
    (issue) => `  ${issue.path.join(".")}: ${issue.message}`
  );
  throw new Error(
    `The environment is not complete:\n${problems.join("\n")}\nSee apps/api/.env.example.`
  );
}

export const env = read();

export const isMailerConfigured = () => Boolean(env.MAIL_HOST);

/** A reset email needs a mailer, and a web app to link to. */
export const isPasswordResetConfigured = () =>
  isMailerConfigured() && Boolean(env.WEB_URL);

export const isStorageConfigured = () => Boolean(env.S3_ENDPOINT);

/** Whether the shop's own products and orders can be looked up. */
export const isStoreConfigured = () => Boolean(env.STORE_API_URL);

export const isWhatsappConfigured = () =>
  Boolean(env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_ACCESS_TOKEN);

export const isInstagramConfigured = () =>
  Boolean(env.INSTAGRAM_ACCOUNT_ID && env.INSTAGRAM_ACCESS_TOKEN);

/** Whether the AI (auto-replies, drafts, knowledge base) can reach OpenAI. */
export const isAiConfigured = () => Boolean(env.OPENAI_API_KEY);

/** Whether WhatsApp templates can be submitted to and synced from Meta. */
export const isWhatsappTemplatesConfigured = () =>
  isWhatsappConfigured() && Boolean(env.WHATSAPP_BUSINESS_ACCOUNT_ID);

/** Whether Shopee shops can be connected and their chats received. */
export const isShopeeConfigured = () =>
  Boolean(env.SHOPEE_PARTNER_ID && env.SHOPEE_PARTNER_KEY);

/** Whether TikTok Shop (shown as "Tokopedia & Shop") shops can be connected. */
export const isTiktokShopConfigured = () =>
  Boolean(
    env.TIKTOK_SHOP_APP_KEY &&
      env.TIKTOK_SHOP_APP_SECRET &&
      env.TIKTOK_SHOP_SERVICE_ID
  );
