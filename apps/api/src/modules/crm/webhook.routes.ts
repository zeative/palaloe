import { apiPaths } from "@palaloe/contracts";
import { type Context, Hono } from "hono";
import { refuse } from "$lib/http";
import { storable } from "$lib/storable";
import * as Connections from "$modules/connections/service";
import * as Domain from "$modules/domain/service";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import * as Shopee from "$pkg/shopee";
import * as Storage from "$pkg/storage";
import * as Tiktok from "$pkg/tiktok";
import * as TiktokShop from "$pkg/tiktok-shop";
import * as WhatsappWeb from "$pkg/whatsapp-web";
import * as Marketplace from "./marketplace.service";
import { fileKey, serveFile } from "./serve-file";
import * as TiktokService from "./tiktok.service";
import * as WebhookService from "./webhook.service";
import * as WhatsappWebService from "./whatsapp-web.service";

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
router.get(paths.metaWebhook, async (c) => {
  const challenge = c.req.query("hub.challenge");
  if (
    c.req.query("hub.mode") !== "subscribe" ||
    !challenge ||
    !Meta.isValidVerifyToken(c.req.query("hub.verify_token"))
  ) {
    return refuse(c, 403, "Webhook verification failed");
  }
  // It does not say for which app or account: every one that waits may be it.
  await Connections.metaCameBy().catch((error) =>
    log.error("Meta's visit was not noted", { error })
  );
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
    payload = storable(JSON.parse(raw));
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
  if (!Shopee.isShopeeConfigured() || !callbackUrl) return c.body(null, 404);
  return receivePush(
    c,
    (raw, signature) => Shopee.verifyPushSignature(callbackUrl, raw, signature),
    Marketplace.handleShopeePush
  );
});

router.post(paths.tiktokShopWebhook, (c) => {
  if (!TiktokShop.isTiktokShopConfigured()) return c.body(null, 404);
  return receivePush(
    c,
    TiktokShop.verifyWebhookSignature,
    Marketplace.handleTiktokWebhook
  );
});

router.post(paths.tiktokWebhook, async (c) => {
  if (!Tiktok.isTiktokConfigured()) return c.body(null, 404);
  const raw = await c.req.text();
  if (raw.length > MAX_PUSH_BYTES) return c.body(null, 413);
  if (!Tiktok.verifyWebhookSignature(raw, c.req.header("tiktok-signature"))) {
    return c.body(null, 401);
  }
  void TiktokService.handle(raw);
  return c.body(null, 200);
});

/**
 * Numbers linked by QR code, from the engine beside us. A message that could
 * not be stored is answered 500: the engine then sends it again.
 */
router.post(paths.whatsappWebWebhook, async (c) => {
  const raw = await c.req.text();
  if (!WhatsappWeb.isRunning()) return c.body(null, 404);
  if (!WhatsappWeb.isGenuine(raw, c.req.raw.headers)) return c.body(null, 401);
  try {
    await WhatsappWebService.handle(storable(JSON.parse(raw)));
  } catch (error) {
    log.error("A WhatsApp event was not processed", { error });
    return c.body(null, 500);
  }
  return c.body(null, 200);
});

/**
 * Proves that this install is what answers at a domain. It is asked here because
 * this path has to lead to the API for messages to come in at all.
 */
router.get(paths.hello, (c) => {
  c.header("Cache-Control", "no-store");
  return c.text(Domain.hello(c.req.query("nonce") ?? ""));
});

/**
 * A file on this server, for a platform that fetches it itself: Instagram, and
 * Meta for the picture on a campaign. Whoever has the link, for a day.
 */
router.get(paths.fileLink, (c) => {
  const { until, sign } = c.req.query();
  const file = Storage.behindLink(fileKey(c), until, sign);
  return file ? serveFile(c, file) : c.body(null, 404);
});

export default router;
