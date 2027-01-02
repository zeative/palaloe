import { expect, test } from "bun:test";
import {
  DEFAULT_ROLES,
  type TFeature,
  type TLevel,
  can,
} from "@palaloe/contracts";
import {
  byPlatform,
  type TChannelEntry,
} from "../src/app/(protected)/_components/channel-entries";
import {
  CHANNEL_AREAS,
  INBOX_AREA,
  SETTINGS_AREA,
  WORKSPACE_AREAS,
  firstPage,
  hasPanel,
  openAreas,
  phoneBack,
  tabOf,
} from "../src/app/(protected)/_constants/nav";

test("every channel's chats are in the inbox's tab", () => {
  for (const path of ["/inbox", "/whatsapp", "/tiktok-shop"])
    expect(tabOf(path)?.id).toBe("inbox");
  expect(tabOf("/contacts")?.id).toBe("contacts");
  expect(tabOf("/companies/01J")?.id).toBe("contacts");
  expect(tabOf("/deals/01J")?.id).toBe("deals");
  expect(tabOf("/whatsapp/contacts")).toBeNull();
});

test("a tab has no arrow back, and what is under it has one", () => {
  expect(phoneBack("/inbox")).toBeNull();
  expect(phoneBack("/deals")).toBeNull();
  // Not among the tabs, so the menu is where it was opened from.
  expect(phoneBack("/dashboard")?.href).toBe("/menu");
  expect(phoneBack("/deal-stages")?.href).toBe("/menu");
  expect(phoneBack("/menu")).toBeNull();
  expect(phoneBack("/whatsapp/campaigns")).toEqual({
    href: "/whatsapp",
    label: "WhatsApp",
  });
  for (const { url } of SETTINGS_AREA().items)
    expect(phoneBack(url)?.href).toBe("/menu");
});

test("companies are a press from the people, not a panel away", () => {
  expect(hasPanel("/contacts")).toBe(false);
  expect(hasPanel("/companies")).toBe(false);
  expect(hasPanel("/fields")).toBe(true);
});

const roleMay = (id: string) => {
  const { access } = DEFAULT_ROLES.find((role) => role.id === id)!;
  return (feature: TFeature, level: TLevel = "view") =>
    can(access, feature, level);
};

test("the rail has what a role opens", () => {
  const areas = [INBOX_AREA(), ...WORKSPACE_AREAS(), SETTINGS_AREA()];
  const names = (id: string) =>
    openAreas(areas, roleMay(id)).map(({ title }) => title);
  expect(names("OWNER")).toEqual(areas.map(({ title }) => title));
  expect(names("AGENT")).toEqual([
    "Inbox",
    "Contacts",
    "Deals",
    "Tasks",
    "AI",
    "Snippets",
    "Settings",
  ]);
  // Your own pages are there whatever the role.
  const [settings] = openAreas([SETTINGS_AREA()], roleMay("TRAINER"));
  expect(settings?.items.map(({ title }) => title)).toEqual([
    "MCP",
    "Profile",
    "Sign-in",
    "Notifications",
  ]);
});

test("everyone has somewhere to start", () => {
  expect(firstPage(roleMay("AGENT"))).toBe("/inbox");
  expect(firstPage((feature) => feature === "knowledge")).toBe(
    "/knowledgebase/documents",
  );
  expect(firstPage(() => false)).toBe("/profile");
});

test("a platform is one logo, however many accounts it has", () => {
  const entry = (channel: string, key: string): TChannelEntry => {
    const area = CHANNEL_AREAS().find(({ id }) => id === channel)!;
    return {
      key,
      area,
      href: `/${channel}?account=${key}`,
      logo: area.icon,
      title: key,
      accountId: key,
      isOff: false,
      active: false,
      isLast: false,
    };
  };
  const platforms = byPlatform([
    entry("whatsapp", "a"),
    entry("whatsapp", "b"),
    entry("whatsapp", "c"),
    entry("discord", "d"),
  ]);
  expect(
    platforms.map(({ area, entries }) => [
      area.id,
      entries.map(({ key }) => key),
    ]),
  ).toEqual([
    ["whatsapp", ["a", "b", "c"]],
    ["discord", ["d"]],
  ]);
});
