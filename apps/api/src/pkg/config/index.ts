import { z } from "zod";

/**
 * The environment, checked once when the process starts. A missing or
 * malformed variable stops it with the variable's name, rather than failing
 * on the first request that needs it. Read `env`, never `process.env`.
 *
 * The keys of outside services can be pasted in the app instead, which is what
 * most installs do: read those through $pkg/connections, not from here.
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

    /**
     * What the first page asks for, so nobody who finds a new install before
     * its owner does can take it. Unset, one is made and written to the log.
     */
    SETUP_CODE: optional.refine(
      // What sameCode compares: "--------" would let in everybody.
      (code) =>
        code === undefined || code.replace(/[^a-z0-9]/gi, "").length >= 8,
      "at least 8 letters or digits"
    ),

    /** The panel that started it (deploy/dokploy), so the app knows how to update. */
    INSTALLED_ON: optional,

    // Password reset emails, over SMTP. Off until MAIL_HOST is set.
    MAIL_HOST: optional,
    MAIL_PORT: port(587),
    MAIL_USER: optional,
    MAIL_PASSWORD: optional,
    /** e.g. Palaloe <no-reply@example.com> */
    MAIL_FROM: optional,

    /**
     * The folder attachments and template headers are kept in, unless there is
     * a bucket for them.
     */
    FILES_DIR: optional,
    // Any S3-compatible bucket instead (MinIO, Cloudflare R2, AWS S3), once
    // S3_ENDPOINT is set.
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
     * The inbox: WhatsApp Cloud API and Instagram API with Instagram Login. A
     * channel is on once its ID and token are both set, and needs the secret
     * Meta signs its webhooks with.
     */
    META_GRAPH_API_VERSION: z
      .string()
      .trim()
      .regex(/^v\d+\.\d+$/, 'a Graph API version, e.g. "v27.0"')
      .default("v27.0"),
    /** Meta app secret: signs WhatsApp webhooks (X-Hub-Signature-256). */
    META_APP_SECRET: optional,
    /**
     * What Meta's webhook form repeats. Unset, it follows from the install's own
     * key, and the app shows it.
     */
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
    /** The program behind numbers linked by QR code ($pkg/whatsapp-web). */
    WHATSAPP_WEB_ENGINE: optional,
    /** Where ClamAV listens, once the owner turns it on ($pkg/known). */
    CLAMAV_HOST: optional.pipe(z.string().default("clamav:3310")),
    /** The Instagram professional account ID (`entry.id` in its webhooks). */
    INSTAGRAM_ACCOUNT_ID: optional,
    /** Of a system user (Unified login, "EA…") or of the account (Instagram Login, "IG…"). */
    INSTAGRAM_ACCESS_TOKEN: optional,
    INSTAGRAM_USERNAME: optional,
    /** Instagram Login only: when its webhooks are not signed with META_APP_SECRET. */
    INSTAGRAM_APP_SECRET: optional,

    /**
     * OpenAI for the AI, for those who keep keys on the server. Everyone else
     * connects a provider in the app (AI settings), whose key wins over this.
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
     * 32 random bytes, base64: `openssl rand -base64 32`. Encrypts the keys
     * pasted in the app and the marketplaces' shop tokens; without it they are
     * locked with a key made from the database password.
     */
    SECRETS_KEY: optional.pipe(
      z
        .string()
        .refine(
          (value) => Buffer.from(value, "base64").length === 32,
          "must be 32 random bytes in base64 — generate one with `openssl rand -base64 32`"
        )
        .optional()
    ),
    /**
     * Our own proxy with ports 80 and 443 (compose.server.yaml), which gets the
     * certificate for a domain set in the app. Unset, another one does that.
     */
    PROXY_HOST: optional,
    /** This API's public origin; webhook URLs (and Shopee's push signature) are built on it. */
    API_PUBLIC_URL: optionalUrl,
    /**
     * Marketplace buyer chat. These are the app's; the shops are connected from
     * the Accounts page, by signing in as the seller.
     */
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
    /** An app of TikTok's API for Business, with Business Messaging. */
    TIKTOK_APP_ID: optional,
    TIKTOK_APP_SECRET: optional,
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
    // visibly set, and WhatsApp without the app's secret would never accept a
    // message.
    together(["WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN"]);
    together(["INSTAGRAM_ACCOUNT_ID", "INSTAGRAM_ACCESS_TOKEN"]);
    together(["SHOPEE_PARTNER_ID", "SHOPEE_PARTNER_KEY"]);
    together(["TIKTOK_APP_ID", "TIKTOK_APP_SECRET"]);
    together([
      "TIKTOK_SHOP_APP_KEY",
      "TIKTOK_SHOP_APP_SECRET",
      "TIKTOK_SHOP_SERVICE_ID",
    ]);
    if (value.WHATSAPP_PHONE_NUMBER_ID) {
      require("META_APP_SECRET", "required once WHATSAPP_PHONE_NUMBER_ID is set: webhooks are verified with it");
    }
    if (value.INSTAGRAM_ACCOUNT_ID && !value.META_APP_SECRET) {
      require("INSTAGRAM_APP_SECRET", "this or META_APP_SECRET is required once INSTAGRAM_ACCOUNT_ID is set");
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
