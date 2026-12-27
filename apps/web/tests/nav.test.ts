import { expect, test } from "bun:test";
import {
  SETTINGS_AREA,
  phoneBack,
  tabOf,
} from "../src/app/(protected)/_constants/nav";

test("every channel's chats are in the inbox's tab", () => {
  for (const path of ["/inbox", "/whatsapp", "/tiktok-shop"])
    expect(tabOf(path)?.id).toBe("inbox");
  expect(tabOf("/contacts")?.id).toBe("contacts");
  expect(tabOf("/whatsapp/contacts")).toBeNull();
});

test("a tab has no arrow back, and what is under it has one", () => {
  expect(phoneBack("/inbox")).toBeNull();
  expect(phoneBack("/dashboard")).toBeNull();
  expect(phoneBack("/menu")).toBeNull();
  expect(phoneBack("/whatsapp/campaigns")).toEqual({
    href: "/whatsapp",
    label: "WhatsApp",
  });
  for (const { url } of SETTINGS_AREA.items)
    expect(phoneBack(url)?.href).toBe("/menu");
});
