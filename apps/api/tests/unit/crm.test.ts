import { describe, expect, test } from "bun:test";
import {
  crmCreateContactSchema,
  crmSendMessageSchema,
} from "@palaloe/contracts";
import {
  contactListQuerySchema,
  conversationListQuerySchema,
} from "$modules/crm/crm.validation";
import { withReaction } from "$modules/crm/reaction";
import { envSchema } from "$pkg/config";

/** The CRM's pure rules: no router and no database are loaded here. */

describe("CRM query parsing", () => {
  test("the inbox list clamps paging and keeps its filters", () => {
    const query = conversationListQuerySchema.parse({
      status: "ESCALATED",
      search: "  budi ",
      page: "2",
      rows: "100000",
    });
    expect(query.status).toBe("ESCALATED");
    expect(query.search).toBe("budi");
    expect(query.page).toBe(2);
    expect(query.rows).toBeLessThanOrEqual(100);
  });

  test("an unknown status is refused", () => {
    expect(
      conversationListQuerySchema.safeParse({ status: "DELETED" }).success
    ).toBe(false);
  });

  test("the contact list reads the CRM's JSON filters into plain values", () => {
    const query = contactListQuerySchema.parse({
      searchFilters: JSON.stringify({ name: "ani", noWhatsapp: "ani" }),
      filters: JSON.stringify({
        category: "WHATSAPP",
        stage: { not: "a string" },
        tags: "vip, reseller",
      }),
    });
    expect(query.search).toBe("ani");
    expect(query.category).toBe("WHATSAPP");
    // Anything but a string is dropped, never passed to Prisma.
    expect(query.stage).toBeUndefined();
    expect(query.tags).toEqual(["vip", "reseller"]);
    expect(query.orderKey).toBe("lastUpdated");
  });

  test("contact filters that are not a JSON object are refused", () => {
    expect(contactListQuerySchema.safeParse({ filters: "[1,2]" }).success).toBe(
      false
    );
    expect(contactListQuerySchema.safeParse({ filters: "{oops" }).success).toBe(
      false
    );
  });
});

describe("CRM request bodies", () => {
  test("a reply needs text or an attachment", () => {
    expect(crmSendMessageSchema.safeParse({}).success).toBe(false);
    expect(crmSendMessageSchema.safeParse({ content: "Halo" }).success).toBe(
      true
    );
  });

  test("an attachment must say what it is", () => {
    expect(
      crmSendMessageSchema.safeParse({
        mediaUrl: "https://cdn.example.com/a.jpg",
      }).success
    ).toBe(false);
    expect(
      crmSendMessageSchema.safeParse({
        mediaUrl: "https://cdn.example.com/a.jpg",
        mediaType: "image",
      }).success
    ).toBe(true);
  });

  test("an attachment URL must be https", () => {
    expect(
      crmSendMessageSchema.safeParse({
        mediaUrl: "http://cdn.example.com/a.jpg",
        mediaType: "image",
      }).success
    ).toBe(false);
  });

  test("a WhatsApp contact is stored with a normalised number", () => {
    const parsed = crmCreateContactSchema.parse({
      name: "Budi",
      category: "WHATSAPP",
      noWhatsapp: "0812-3456-7890",
    });
    expect(parsed.noWhatsapp).toBe("6281234567890");
  });

  test("a WhatsApp contact needs a number", () => {
    expect(
      crmCreateContactSchema.safeParse({ name: "Budi", category: "WHATSAPP" })
        .success
    ).toBe(false);
  });
});

describe("reactions", () => {
  test("one reaction per sender: a new one replaces the old", () => {
    const first = withReaction(null, "c1", "👍");
    const second = withReaction(first, "c1", "❤️");
    expect(second).toEqual([{ emoji: "❤️", senderId: "c1" }]);
  });

  test("an empty emoji takes the reaction back and keeps the others", () => {
    const both = withReaction(withReaction([], "c1", "👍"), "business", "🙏");
    expect(withReaction(both, "c1", "")).toEqual([
      { emoji: "🙏", senderId: "business" },
    ]);
  });
});

describe("Meta environment", () => {
  const base = {
    DATABASE_URL: "postgres://user:pass@127.0.0.1:5432/db",
  };

  test("a WhatsApp number without its token is refused", () => {
    expect(
      envSchema.safeParse({ ...base, WHATSAPP_PHONE_NUMBER_ID: "1" }).success
    ).toBe(false);
  });

  test("a channel needs the webhook verify token and app secret", () => {
    const whatsapp = {
      ...base,
      WHATSAPP_PHONE_NUMBER_ID: "1",
      WHATSAPP_ACCESS_TOKEN: "t",
    };
    expect(envSchema.safeParse(whatsapp).success).toBe(false);
    expect(
      envSchema.safeParse({
        ...whatsapp,
        META_WEBHOOK_VERIFY_TOKEN: "v",
        META_APP_SECRET: "s",
      }).success
    ).toBe(true);
  });

  test("Instagram accepts its own app secret", () => {
    expect(
      envSchema.safeParse({
        ...base,
        INSTAGRAM_ACCOUNT_ID: "1",
        INSTAGRAM_ACCESS_TOKEN: "t",
        META_WEBHOOK_VERIFY_TOKEN: "v",
        INSTAGRAM_APP_SECRET: "s",
      }).success
    ).toBe(true);
  });
});
