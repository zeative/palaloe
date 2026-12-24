import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { apiUrl } from "@palaloe/contracts";
import {
  buildSystemPrompt,
  DEFAULT_PERSONA,
  splitForPlatform,
} from "$modules/crm/ai-prompt";
import * as MarketplaceService from "$modules/crm/marketplace.service";
import { envSchema } from "$pkg/config";
import * as Secrets from "$pkg/secrets";
import * as Shopee from "$pkg/shopee";
import * as TiktokShop from "$pkg/tiktok-shop";
import { createApp } from "../../src/server";

/**
 * Shopee and Tokopedia & Shop chats: request and webhook signatures against
 * the vectors in the marketplaces' own documentation, token encryption, the
 * environment rules, and the routes with no marketplace configured (as in
 * tests, and on a server nobody has given credentials yet).
 *
 * Every case is async, like tests/crm-routes.test.ts: in a file that loads
 * the server, Bun times out plain synchronous tests.
 */

const hmac = (key: string, base: string) =>
  createHmac("sha256", key).update(base).digest("hex");

describe("TikTok Shop signatures", () => {
  // Partner Center, "Sign your API request": the worked example.
  test("request signature matches the documented example", async () => {
    expect(
      TiktokShop.signRequest({
        appSecret: "e59af819cc",
        path: "/authorization/202309/shops",
        query: { app_key: "29a39d", timestamp: "1623812664" },
      })
    ).toBe("b596b73e0cc6de07ac26f036364178ab16b0a907af13d43f0a0cd2345f582dc8");
  });

  test("sign and access_token are left out, the rest sorted, the body appended", async () => {
    const body = JSON.stringify({ type: "TEXT" });
    expect(
      TiktokShop.signRequest({
        appSecret: "s",
        path: "/p",
        query: { timestamp: "2", app_key: "k", sign: "x", access_token: "t" },
        body,
      })
    ).toBe(hmac("s", `s/papp_keyktimestamp2${body}s`));
  });

  // Partner Center, "Webhook signature verification": the worked example.
  test("webhook signature matches the documented example", async () => {
    const body =
      '{"type":1,"tts_notification_id":"7380066284010030890","shop_id":"7495540735365777507","timestamp":1718305585,"data":{"is_on_hold_order":true,"order_id":"576653688135258178","order_status":"UNPAID","update_time":1718305585}}';
    expect(TiktokShop.webhookSignature("abcdef", "123", body)).toBe(
      "5dec0f11ec2f6783b8deee53c9ffbf8d024302f7c7e7fa55a35d17629031ac05"
    );
  });

  test("nothing verifies while the app is not configured", async () => {
    expect(TiktokShop.verifyWebhookSignature("{}", "anything")).toBe(false);
  });
});

describe("Shopee signatures", () => {
  // Open Platform, "API calls / Signature": the documented base string for
  // a shop-level call is partner_id, path, timestamp, access_token, shop_id.
  test("shop request signature signs the documented base string", async () => {
    const sign = Shopee.signRequest({
      partnerId: "2001887",
      partnerKey: "partner-key",
      path: "/api/v2/shop/get_shop_info",
      timestamp: 1655714431,
      accessToken: "59777174636562737266615546704c6d",
      shopId: "14701711",
    });
    expect(sign).toBe(
      hmac(
        "partner-key",
        "2001887/api/v2/shop/get_shop_info165571443159777174636562737266615546704c6d14701711"
      )
    );
  });

  test("public calls sign partner_id, path and timestamp only", async () => {
    expect(
      Shopee.signRequest({
        partnerId: "1",
        partnerKey: "k",
        path: "/api/v2/auth/token/get",
        timestamp: 10,
      })
    ).toBe(hmac("k", "1/api/v2/auth/token/get10"));
  });

  test("push signature covers the callback URL and the raw body", async () => {
    const url = "https://api.example.com/crm/webhooks/shopee";
    const body = '{"code":10}';
    expect(Shopee.pushSignature("k", url, body)).toBe(
      hmac("k", `${url}|${body}`)
    );
  });

  test("nothing verifies while the app is not configured", async () => {
    expect(Shopee.verifyPushSignature("https://x", "{}", "anything")).toBe(
      false
    );
  });

  test("chat sending stays off until the Chat API reference is confirmed", async () => {
    await expect(
      Shopee.sendText(
        { accessToken: "t", shopId: "1" },
        { toUserId: "2", conversationId: "3", text: "hi" }
      )
    ).rejects.toBeInstanceOf(Shopee.ShopeeChatApiPendingError);
  });
});

describe("token encryption", () => {
  test("round-trips and never stores the plain value", async () => {
    const sealed = Secrets.encrypt("access-token-123");
    expect(sealed.startsWith("v1:")).toBe(true);
    expect(sealed).not.toContain("access-token-123");
    expect(Secrets.decrypt(sealed)).toBe("access-token-123");
  });

  test("each value gets its own IV", async () => {
    expect(Secrets.encrypt("same")).not.toBe(Secrets.encrypt("same"));
  });

  test("a tampered value does not decrypt", async () => {
    const [version, iv, tag, body] = Secrets.encrypt("secret").split(":");
    const flipped = Buffer.from(body as string, "base64");
    flipped[0] = (flipped[0] ?? 0) ^ 1;
    expect(() =>
      Secrets.decrypt([version, iv, tag, flipped.toString("base64")].join(":"))
    ).toThrow();
  });
});

describe("marketplace environment", () => {
  const valid = {
    DATABASE_URL: "postgres://user:pass@127.0.0.1:5432/db",
  };
  const shared = {
    SECRETS_KEY: "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=",
    WEB_URL: "https://crm.example.com",
    API_PUBLIC_URL: "https://api.example.com",
  };

  test("is optional", async () => {
    expect(envSchema.safeParse(valid).success).toBe(true);
  });

  test("half a Shopee app is refused", async () => {
    expect(
      envSchema.safeParse({ ...valid, ...shared, SHOPEE_PARTNER_ID: "123" })
        .success
    ).toBe(false);
  });

  test("an app without the encryption key and public URLs is refused", async () => {
    expect(
      envSchema.safeParse({
        ...valid,
        TIKTOK_SHOP_APP_KEY: "k",
        TIKTOK_SHOP_APP_SECRET: "s",
        TIKTOK_SHOP_SERVICE_ID: "1",
      }).success
    ).toBe(false);
  });

  test("a complete app is accepted", async () => {
    expect(
      envSchema.safeParse({
        ...valid,
        ...shared,
        SHOPEE_PARTNER_ID: "123",
        SHOPEE_PARTNER_KEY: "key",
        TIKTOK_SHOP_APP_KEY: "k",
        TIKTOK_SHOP_APP_SECRET: "s",
        TIKTOK_SHOP_SERVICE_ID: "1",
      }).success
    ).toBe(true);
  });

  test("an encryption key that is not 32 bytes is refused", async () => {
    expect(
      envSchema.safeParse({ ...valid, SECRETS_KEY: "c2hvcnQ=" }).success
    ).toBe(false);
  });
});

describe("marketplace status without credentials", () => {
  test("both are off and say what is missing", async () => {
    const res = MarketplaceService.status();
    if (!res.ok) throw new Error(res.message);
    const { data } = res;
    expect(data.SHOPEE.configured).toBe(false);
    expect(data.SHOPEE.missing).toContain("SHOPEE_PARTNER_KEY");
    expect(data.SHOPEE.aiReplies).toBe(false);
    expect(data.TIKTOK_SHOP.configured).toBe(false);
    expect(data.TIKTOK_SHOP.missing).toContain("TIKTOK_SHOP_APP_SECRET");
  });

  test("Shopee replies are blocked with a reason", async () => {
    expect(
      MarketplaceService.replyBlocker("SHOPEE", { status: "ACTIVE" })
    ).toContain("Seller Centre");
  });
});

describe("marketplace routes", () => {
  const app = createApp();

  test("webhooks are closed until the app is configured", async () => {
    for (const url of [
      apiUrl.crm.shopeeWebhook,
      apiUrl.crm.tiktokShopWebhook,
    ]) {
      const res = await app.request(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "x" },
        body: "{}",
      });
      expect(res.status).toBe(404);
    }
  });

  test("the admin endpoints need a session", async () => {
    const res = await app.request(apiUrl.crm.marketplaceStatus);
    expect(res.status).toBe(401);
    const connect = await app.request(apiUrl.crm.marketplaceConnect, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platform: "SHOPEE", state: "s", code: "c" }),
    });
    expect(connect.status).toBe(401);
  });
});

describe("AI on marketplace chats", () => {
  test("the buyer is kept on the marketplace", async () => {
    const prompt = buildSystemPrompt({
      persona: DEFAULT_PERSONA,
      platform: "TIKTOK_SHOP",
      customerName: null,
      passages: [],
      toolNames: [],
      now: new Date("2026-12-17T03:00:00Z"),
    });
    expect(prompt).toContain("Tokopedia & Shop");
    expect(prompt).toContain(
      "Never ask or invite the buyer to continue outside the marketplace"
    );
    expect(prompt).not.toContain("TikTok Shop");
  });

  test("long answers are split under the chat's limit", async () => {
    const text = Array.from({ length: 30 }, () => "x".repeat(150)).join("\n\n");
    const parts = splitForPlatform(text, "TIKTOK_SHOP");
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(part.length).toBeLessThanOrEqual(2000);
  });
});
