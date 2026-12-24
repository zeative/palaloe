import { apiPaths } from "@palaloe/contracts";
import { type Context, Hono } from "hono";
import { refuse } from "$lib/http";
import { isShopeeConfigured, isTiktokShopConfigured } from "$pkg/config";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import * as Shopee from "$pkg/shopee";
import * as TiktokShop from "$pkg/tiktok-shop";
import * as Marketplace from "./marketplace.service";
import * as WebhookService from "./webhook.service";

/**
 * Where the platforms push messages. Public: each request is authenticated by
 * the platform's signature over the raw body, before anything is parsed. No
 * rate limit, because a campaign's receipts arrive in bursts and refusing them
 * only makes the platform send them again.
 */

const paths = apiPaths.crm;
/** Marketplace events are small; anything bigger is not theirs. */
const MAX_PUSH_BYTES = 512 * 1024;
const router = new Hono();

/** Meta's handshake when the webhook is set up: echo its challenge. */
router.get(paths.metaWebhook, (c) => {
  if (!Meta.isMetaWebhookConfigured()) return refuse(c, 404, "Not found");
  const challenge = c.req.query("hub.challenge");
  if (
    c.req.query("hub.mode") !== "subscribe" ||
    !challenge ||
    !Meta.isValidVerifyToken(c.req.query("hub.verify_token"))
  ) {
    return refuse(c, 403, "Webhook verification failed");
  }
  return c.text(challenge);
});

/**
 * WhatsApp and Instagram events. A signed payload is always answered 200, even
 * when one of its events could not be stored: Meta would otherwise redeliver
 * the whole batch. The failure is logged.
 */
router.post(paths.metaWebhook, async (c) => {
  if (!Meta.isMetaWebhookConfigured()) return refuse(c, 404, "Not found");
  const raw = await c.req.text();
  if (!Meta.isValidMetaSignature(raw, c.req.header("x-hub-signature-256"))) {
    return refuse(c, 401, "Invalid signature");
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return refuse(c, 400, "The request body is not valid JSON");
  }
  try {
    await WebhookService.handle(payload);
  } catch (error) {
    log.error("A Meta webhook batch was not processed", { error });
  }
  return c.text("EVENT_RECEIVED");
});

/**
 * The marketplaces retry anything slow or non-empty, so a push is answered at
 * once and processed after.
 */
async function receivePush(
  c: Context,
  isGenuine: (raw: string, signature: string | undefined) => boolean,
  process: (raw: string) => Promise<unknown>
) {
  const raw = await c.req.text();
  if (raw.length > MAX_PUSH_BYTES) return c.body(null, 413);
  if (!isGenuine(raw, c.req.header("authorization"))) return c.body(null, 401);
  process(raw).catch((error) =>
    log.error("A marketplace push was not processed", { error })
  );
  return c.body(null, 200);
}

router.post(paths.shopeeWebhook, (c) => {
  const callbackUrl = Marketplace.webhookUrl("SHOPEE");
  if (!isShopeeConfigured() || !callbackUrl) return c.body(null, 404);
  return receivePush(
    c,
    (raw, signature) => Shopee.verifyPushSignature(callbackUrl, raw, signature),
    Marketplace.handleShopeePush
  );
});

router.post(paths.tiktokShopWebhook, (c) => {
  if (!isTiktokShopConfigured()) return c.body(null, 404);
  return receivePush(
    c,
    TiktokShop.verifyWebhookSignature,
    Marketplace.handleTiktokWebhook
  );
});

export default router;
