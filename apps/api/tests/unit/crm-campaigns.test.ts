import { describe, expect, test } from "bun:test";
import {
  crmCreateBroadcastSchema,
  crmSaveTemplateSchema,
  crmTemplateUploadSchema,
  crmTemplateVariables,
} from "@palaloe/contracts";
import {
  inboxText,
  instagramText,
  positionalBody,
  resolveVariables,
  reviewComponents,
  sendComponents,
  type TTemplateParts,
  toTemplateName,
} from "$modules/crm/template-message";

/** Templates and campaigns, without a database or Meta. */

const template = (parts: Partial<TTemplateParts> = {}): TTemplateParts => ({
  headerType: null,
  headerText: null,
  headerMediaUrl: null,
  headerMediaHandle: null,
  bodyText:
    "Hi {{name}}, your order {{order}} ships {{date}}. Thanks {{name}}!",
  bodyVariables: ["name", "order", "date"],
  bodySample: { name: "Sari", order: "Q-1" },
  footerText: null,
  buttons: [],
  ...parts,
});

describe("template names and variables", () => {
  test("a display name becomes a Meta template name", () => {
    expect(toTemplateName("Promo Ramadan 2026!")).toBe("promo_ramadan_2026");
    expect(toTemplateName("  __Hello--World__ ")).toBe("hello_world");
    expect(toTemplateName("!!!")).toBe("");
  });

  test("variables are listed once, in order of first use", () => {
    expect(crmTemplateVariables("{{b}} {{a}} {{b}}")).toEqual(["b", "a"]);
  });

  test("named variables become Meta's numbered ones in one pass", () => {
    expect(positionalBody("{{2}} then {{1}} then {{2}}", ["2", "1"])).toBe(
      "{{1}} then {{2}} then {{1}}"
    );
  });
});

describe("review components", () => {
  test("body samples fill in, a missing one gets a placeholder", () => {
    const [body] = reviewComponents(template());
    expect(body).toEqual({
      type: "BODY",
      text: "Hi {{1}}, your order {{2}} ships {{3}}. Thanks {{1}}!",
      example: { body_text: [["Sari", "Q-1", "contoh 3"]] },
    });
  });

  test("a media header carries its handle; buttons keep only their own fields", () => {
    const components = reviewComponents(
      template({
        headerType: "IMAGE",
        headerMediaHandle: "4::aGVsbG8",
        footerText: "shop.example",
        buttons: [
          { type: "URL", text: "Shop", url: "https://shop.example" },
          { type: "QUICK_REPLY", text: "Stop" },
        ],
      })
    );
    expect(components[0]).toEqual({
      type: "HEADER",
      format: "IMAGE",
      example: { header_handle: ["4::aGVsbG8"] },
    });
    expect(components.at(-2)).toEqual({ type: "FOOTER", text: "shop.example" });
    expect(components.at(-1)).toEqual({
      type: "BUTTONS",
      buttons: [
        { type: "URL", text: "Shop", url: "https://shop.example" },
        { type: "QUICK_REPLY", text: "Stop" },
      ],
    });
  });

  test("a body without variables has no example", () => {
    const [body] = reviewComponents(
      template({ bodyText: "Hello!", bodyVariables: [] })
    );
    expect(body).toEqual({ type: "BODY", text: "Hello!" });
  });
});

describe("sending", () => {
  test("each variable goes in order, the media header as a link", () => {
    const built = sendComponents(
      template({
        headerType: "VIDEO",
        headerMediaUrl: "https://cdn.shop.example/crm/templates/a.mp4",
      }),
      { name: "Sari", order: "Q-1", date: "today" }
    );
    expect(built).toEqual({
      missing: null,
      components: [
        {
          type: "header",
          parameters: [
            {
              type: "video",
              video: { link: "https://cdn.shop.example/crm/templates/a.mp4" },
            },
          ],
        },
        {
          type: "body",
          parameters: [
            { type: "text", text: "Sari" },
            { type: "text", text: "Q-1" },
            { type: "text", text: "today" },
          ],
        },
      ],
    });
  });

  test("an empty value names the variable instead of sending", () => {
    expect(
      sendComponents(template(), { name: "Sari", order: " ", date: "x" })
    ).toEqual({ components: null, missing: "order" });
  });

  test("contact fields fill variables, anything else is literal", () => {
    expect(
      resolveVariables(
        {
          name: "{{contact.name}}",
          phone: "{{contact.noWhatsapp}}",
          email: "{{contact.email}}",
          promo: "RAMADAN10",
        },
        { name: "Sari", email: null, noWhatsapp: "6281234567890" }
      )
    ).toEqual({
      name: "Sari",
      phone: "6281234567890",
      email: "",
      promo: "RAMADAN10",
    });
  });

  test("the inbox copy carries the markers the CRM turns into a bubble", () => {
    const text = inboxText(
      template({
        headerType: "IMAGE",
        footerText: "shop.example",
        buttons: [{ type: "URL", text: "Shop", url: "https://shop.example" }],
      }),
      { name: "Sari", order: "Q-1" },
      "Promo [Ramadan]"
    );
    expect(text).toBe(
      [
        "[📢 BROADCAST: Promo Ramadan]",
        "",
        "[Media Header: IMAGE]",
        "",
        "Hi Sari, your order Q-1 ships [date]. Thanks Sari!",
        "",
        "_shop.example_",
        "",
        "[ Button: URL | Shop | https://shop.example ]",
      ].join("\n")
    );
  });

  test("Instagram gets plain text with link buttons underneath", () => {
    expect(
      instagramText(
        template({
          bodyText: "Hi {{name}}",
          bodyVariables: ["name"],
          footerText: "shop.example",
          buttons: [
            { type: "QUICK_REPLY", text: "Stop" },
            { type: "URL", text: "Shop", url: "https://shop.example" },
          ],
        }),
        { name: "Sari" }
      )
    ).toBe("Hi Sari\n\nshop.example\n\nShop: https://shop.example");
  });
});

describe("template and campaign bodies", () => {
  const base = {
    displayName: "Order shipped",
    channelId: "01J00000000000000000000000",
    bodyText: "Hi {{name}}",
  };

  test("the server derives the variables and keeps only their samples", () => {
    const parsed = crmSaveTemplateSchema.parse({
      ...base,
      bodyVariables: ["ignored"],
      bodySample: { name: "Sari", stale: "x" },
    });
    expect(parsed.bodyVariables).toEqual(["name"]);
    expect(parsed.bodySample).toEqual({ name: "Sari" });
    expect(parsed.name).toBe("Order shipped");
  });

  test("a text header cannot hold a variable", () => {
    const result = crmSaveTemplateSchema.safeParse({
      ...base,
      headerType: "TEXT",
      headerText: "Hi {{name}}",
    });
    expect(result.success).toBe(false);
  });

  test("a media header needs its file", () => {
    const result = crmSaveTemplateSchema.safeParse({
      ...base,
      headerType: "IMAGE",
    });
    expect(result.success).toBe(false);
  });

  test("a link button needs an http(s) URL", () => {
    const result = crmSaveTemplateSchema.safeParse({
      ...base,
      buttons: [{ type: "URL", text: "Shop", url: "javascript:alert(1)" }],
    });
    expect(result.success).toBe(false);
  });

  test("header uploads are limited by type and size", () => {
    const ok = {
      fileName: "a.png",
      contentType: "image/png",
      size: 1000,
    };
    expect(crmTemplateUploadSchema.safeParse(ok).success).toBe(true);
    expect(
      crmTemplateUploadSchema.safeParse({ ...ok, size: 6 * 1024 * 1024 })
        .success
    ).toBe(false);
    expect(
      crmTemplateUploadSchema.safeParse({ ...ok, contentType: "image/gif" })
        .success
    ).toBe(false);
    expect(
      crmTemplateUploadSchema.safeParse({ ...ok, headerType: "VIDEO" }).success
    ).toBe(false);
  });

  test("a campaign drops fields it does not know and normalises numbers", () => {
    const parsed = crmCreateBroadcastSchema.parse({
      name: "Ramadan",
      channelId: "c",
      templateId: "t",
      filterBatches: ["FREE_CLASS:1"],
      importedContacts: [{ phone: "0812-3456-7890", name: "" }],
    });
    expect("filterBatches" in parsed).toBe(false);
    expect(parsed.importedContacts).toEqual([
      { phone: "6281234567890", name: null },
    ]);
    expect(parsed.variableMapping).toEqual({});
  });
});
