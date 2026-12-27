import {
  apiPaths,
  crmMarketplaceAuthorizeSchema,
  crmMarketplaceConnectSchema,
} from "@palaloe/contracts";
import { type Context, Hono } from "hono";
import { callerOf, only } from "$lib/access";
import { bodyOf, send, withBody } from "$lib/http";
import * as Marketplace from "./marketplace.service";

/** Connecting Shopee and TikTok Shop shops through the seller's consent. */

const paths = apiPaths.crm;
const router = new Hono();

const channelId = (c: Context) => c.req.param("channelId") as string;

router.get(paths.marketplaceStatus, (c) => send(c, Marketplace.status()));
router.post(
  paths.marketplaceAuthorizeUrl,
  only("OWNER"),
  withBody(crmMarketplaceAuthorizeSchema),
  (c) => {
    const { platform } = bodyOf(c, crmMarketplaceAuthorizeSchema);
    // The link carries a one-time state: no cache may hand it out again.
    c.header("Cache-Control", "no-store");
    return send(c, Marketplace.authorizeUrl(platform, callerOf(c).id));
  }
);
router.post(
  paths.marketplaceConnect,
  only("OWNER"),
  withBody(crmMarketplaceConnectSchema),
  async (c) =>
    send(
      c,
      await Marketplace.connect(
        bodyOf(c, crmMarketplaceConnectSchema),
        callerOf(c).id
      ),
      "Shop connected"
    )
);
router.post(paths.marketplaceShopSync, async (c) =>
  send(c, await Marketplace.sync(channelId(c)), "Shop chats synced")
);
router.delete(paths.marketplaceShop, only("OWNER"), async (c) =>
  send(c, await Marketplace.disconnect(channelId(c)), "Shop disconnected")
);

export default router;
