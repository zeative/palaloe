import type { TFeature, TLevel } from "@palaloe/contracts";
import {
  CHANNEL_PLATFORM,
  PLATFORM_META,
  isMarketplaceChannel,
} from "@/constants/platforms";
import { inWords, t } from "@/i18n";
import { CHANNELS, type TChannel } from "@/stores/channel";

export type TNavItem = {
  title: string;
  url: string;
  icon: string;
  /** The same one filled, for where you are. */
  iconOn: string;
  /** What it is listed under, in an area with many pages. */
  group?: string;
  /** What a role has to open for it to be there. Yours: left out. */
  feature?: TFeature;
  /** Seeing it takes this much; "view" when left out. */
  level?: TLevel;
};

/** One icon on the rail. An area with several pages also gets the panel beside it. */
export type TNavArea = {
  id: string;
  title: string;
  icon: string;
  iconOn: string;
  channel?: TChannel;
  /** Its pages are a press apart on the page itself, so there is no panel. */
  isOnePage?: boolean;
  items: TNavItem[];
};

// Thin glyphs for the rail; the channels' own logos appear where one is named.
const CHANNEL_GLYPH: Record<TChannel, Pick<TNavItem, "icon" | "iconOn">> = {
  whatsapp: {
    icon: "tabler:brand-whatsapp",
    iconOn: "tabler:brand-whatsapp-filled",
  },
  instagram: {
    icon: "tabler:brand-instagram",
    iconOn: "tabler:brand-instagram-filled",
  },
  tiktok: {
    icon: "tabler:brand-tiktok",
    iconOn: "tabler:brand-tiktok-filled",
  },
  shopee: { icon: "solar:bag-4-linear", iconOn: "solar:bag-4-bold" },
  "tiktok-shop": {
    icon: "solar:bag-music-2-linear",
    iconOn: "solar:bag-music-2-bold",
  },
  discord: {
    icon: "tabler:brand-discord",
    iconOn: "tabler:brand-discord-filled",
  },
  email: { icon: "solar:letter-linear", iconOn: "solar:letter-bold" },
};

/** Meta has a way for them; elsewhere they would be spam. */
const sendsCampaigns = (channel: TChannel) =>
  channel === "whatsapp" || channel === "instagram";

function channelArea(channel: TChannel): TNavArea {
  const base = `/${channel}`;
  return {
    id: channel,
    title: PLATFORM_META[CHANNEL_PLATFORM[channel]].label,
    ...CHANNEL_GLYPH[channel],
    channel,
    items: [
      {
        title: t("Inbox"),
        url: base,
        feature: "inbox",
        icon: "solar:inbox-linear",
        iconOn: "solar:inbox-bold",
      },
      // Shopee and TikTok Shop forbid unsolicited messages to buyers, so
      // marketplace channels get the inbox only. TikTok has its comments.
      ...(isMarketplaceChannel(channel) || channel === "tiktok"
        ? []
        : [
            {
              title: t("Contacts"),
              url: `${base}/contacts`,
              feature: "contacts" as const,
              icon: "solar:users-group-rounded-linear",
              iconOn: "solar:users-group-rounded-bold",
            },
          ]),
      ...(channel === "instagram" || channel === "tiktok"
        ? [
            {
              title: t("Comments"),
              url: `${base}/comments`,
              feature: "automations" as const,
              icon: "solar:chat-square-like-linear",
              iconOn: "solar:chat-square-like-bold",
            },
          ]
        : []),
      ...(channel === "whatsapp"
        ? [
            {
              title: t("Calls"),
              url: `${base}/calls`,
              feature: "calls" as const,
              icon: "solar:phone-linear",
              iconOn: "solar:phone-bold",
            },
          ]
        : []),
      ...(sendsCampaigns(channel)
        ? [
            {
              title: t("Campaigns"),
              url: `${base}/campaigns`,
              feature: "campaigns" as const,
              icon: "solar:megaphone-linear",
              iconOn: "solar:megaphone-bold",
            },
            {
              title: t("Templates"),
              url: `${base}/templates`,
              feature: "campaigns" as const,
              icon: "solar:panels-top-left-linear",
              iconOn: "solar:panels-top-left-bold",
            },
          ]
        : []),
    ],
  };
}

export const INBOX_AREA = inWords((): TNavArea => ({
  id: "inbox",
  title: t("Inbox"),
  icon: "solar:inbox-linear",
  iconOn: "solar:inbox-bold",
  items: [
    {
      title: t("Inbox"),
      url: "/inbox",
      feature: "inbox",
      icon: "solar:inbox-linear",
      iconOn: "solar:inbox-bold",
    },
  ],
}));

export const CHANNEL_AREAS = inWords((): TNavArea[] =>
  CHANNELS.map(channelArea),
);

// The calendar and AI insights are turned off until the API serves them: their
// pages are 404s, see their layouts.
export const WORKSPACE_AREAS = inWords((): TNavArea[] => [
  {
    id: "contacts",
    title: t("Contacts"),
    icon: "solar:users-group-two-rounded-linear",
    iconOn: "solar:users-group-two-rounded-bold",
    isOnePage: true,
    items: [
      {
        title: t("Contacts"),
        url: "/contacts",
        feature: "contacts",
        icon: "solar:users-group-two-rounded-linear",
        iconOn: "solar:users-group-two-rounded-bold",
      },
      {
        title: t("Companies"),
        url: "/companies",
        feature: "contacts",
        icon: "solar:buildings-2-linear",
        iconOn: "solar:buildings-2-bold",
      },
    ],
  },
  {
    id: "deals",
    title: t("Deals"),
    icon: "solar:hand-money-linear",
    iconOn: "solar:hand-money-bold",
    items: [
      {
        title: t("Deals"),
        url: "/deals",
        feature: "deals",
        icon: "solar:hand-money-linear",
        iconOn: "solar:hand-money-bold",
      },
    ],
  },
  {
    id: "tasks",
    title: t("Tasks"),
    icon: "solar:check-circle-linear",
    iconOn: "solar:check-circle-bold",
    items: [
      {
        title: t("Tasks"),
        url: "/tasks",
        feature: "tasks",
        icon: "solar:check-circle-linear",
        iconOn: "solar:check-circle-bold",
      },
    ],
  },
  {
    id: "automations",
    title: t("Automations"),
    icon: "solar:routing-2-linear",
    iconOn: "solar:routing-2-bold",
    items: [
      {
        title: t("Automations"),
        url: "/automations",
        feature: "automations",
        icon: "solar:routing-2-linear",
        iconOn: "solar:routing-2-bold",
      },
    ],
  },
  {
    id: "dashboard",
    title: t("Dashboard"),
    icon: "solar:chart-2-linear",
    iconOn: "solar:chart-2-bold",
    items: [
      {
        title: t("Dashboard"),
        url: "/dashboard",
        feature: "dashboard",
        icon: "solar:chart-2-linear",
        iconOn: "solar:chart-2-bold",
      },
    ],
  },
  {
    id: "ai",
    title: "AI",
    icon: "solar:sparkles-linear",
    iconOn: "solar:sparkles-bold",
    items: [
      {
        title: t("Agents"),
        url: "/ai-agents",
        feature: "ai",
        icon: "solar:bot-linear",
        iconOn: "solar:bot-bold",
      },
      {
        title: t("Documents"),
        url: "/knowledgebase/documents",
        feature: "knowledge",
        icon: "solar:book-2-linear",
        iconOn: "solar:book-2-bold",
      },
      {
        title: t("FAQs"),
        url: "/knowledgebase/faqs",
        feature: "knowledge",
        icon: "solar:question-circle-linear",
        iconOn: "solar:question-circle-bold",
      },
      {
        title: t("Chats"),
        url: "/ai-chats",
        feature: "ai",
        icon: "solar:chat-round-line-linear",
        iconOn: "solar:chat-round-line-bold",
      },
      {
        title: t("Calls"),
        url: "/ai-calls",
        feature: "ai",
        icon: "solar:phone-linear",
        iconOn: "solar:phone-bold",
      },
      {
        title: t("Tools"),
        url: "/ai-tools",
        feature: "ai",
        icon: "solar:widget-add-linear",
        iconOn: "solar:widget-add-bold",
      },
      {
        title: t("Models"),
        url: "/ai-models",
        feature: "ai",
        icon: "solar:cpu-bolt-linear",
        iconOn: "solar:cpu-bolt-bold",
      },
    ],
  },
  {
    id: "snippets",
    title: t("Snippets"),
    icon: "solar:bolt-linear",
    iconOn: "solar:bolt-bold",
    items: [
      {
        title: t("Snippets"),
        url: "/snippets",
        feature: "snippets",
        icon: "solar:bolt-linear",
        iconOn: "solar:bolt-bold",
      },
    ],
  },
]);

/** On the rail until every step is done or someone hides it (see app-sidebar). */
export const GUIDE_AREA = inWords((): TNavArea => ({
  id: "get-started",
  title: t("Get started"),
  icon: "solar:checklist-minimalistic-linear",
  iconOn: "solar:checklist-minimalistic-bold",
  items: [
    {
      title: t("Get started"),
      url: "/get-started",
      feature: "connections",
      level: "edit",
      icon: "solar:checklist-minimalistic-linear",
      iconOn: "solar:checklist-minimalistic-bold",
    },
  ],
}));

const inGroup = (group: string, ...items: TNavItem[]) =>
  items.map((item) => ({ ...item, group }));

export const SETTINGS_AREA = inWords((): TNavArea => ({
  id: "settings",
  title: t("Settings"),
  icon: "solar:settings-linear",
  iconOn: "solar:settings-bold",
  items: [
    ...inGroup(
      t("Shop"),
      {
        title: t("Connections"),
        url: "/accounts",
        feature: "connections",
        icon: "solar:plug-circle-linear",
        iconOn: "solar:plug-circle-bold",
      },
      {
        title: t("Stages and tags"),
        url: "/labels",
        feature: "labels",
        icon: "solar:tag-linear",
        iconOn: "solar:tag-bold",
      },
      {
        title: t("Deal stages"),
        url: "/deal-stages",
        feature: "labels",
        icon: "solar:hand-money-linear",
        iconOn: "solar:hand-money-bold",
      },
      {
        title: t("Fields"),
        url: "/fields",
        feature: "labels",
        icon: "solar:clipboard-text-linear",
        iconOn: "solar:clipboard-text-bold",
      },
      // Always here, for whoever hid it from the rail.
      ...GUIDE_AREA().items,
    ),
    ...inGroup(
      t("People"),
      {
        title: t("Team"),
        url: "/team",
        feature: "team",
        icon: "solar:users-group-rounded-linear",
        iconOn: "solar:users-group-rounded-bold",
      },
      {
        title: t("Roles"),
        url: "/roles",
        feature: "team",
        icon: "solar:shield-user-linear",
        iconOn: "solar:shield-user-bold",
      },
      {
        title: t("Activity"),
        url: "/activity",
        feature: "app",
        icon: "solar:clock-circle-linear",
        iconOn: "solar:clock-circle-bold",
      },
    ),
    ...inGroup(
      t("App"),
      {
        title: t("Appearance"),
        url: "/appearance",
        feature: "app",
        icon: "solar:palette-round-linear",
        iconOn: "solar:palette-round-bold",
      },
      {
        title: t("Domain"),
        url: "/domain",
        feature: "app",
        icon: "solar:global-linear",
        iconOn: "solar:global-bold",
      },
      {
        title: t("Security"),
        url: "/security",
        feature: "app",
        icon: "solar:shield-check-linear",
        iconOn: "solar:shield-check-bold",
      },
      {
        title: t("Updates"),
        url: "/updates",
        feature: "app",
        icon: "solar:refresh-circle-linear",
        iconOn: "solar:refresh-circle-bold",
      },
    ),
    ...inGroup(
      t("Developers"),
      {
        title: "API",
        url: "/api-keys",
        feature: "connections",
        level: "edit",
        icon: "solar:code-square-linear",
        iconOn: "solar:code-square-bold",
      },
      {
        title: t("Webhooks"),
        url: "/webhooks",
        feature: "connections",
        level: "edit",
        icon: "solar:square-share-line-linear",
        iconOn: "solar:square-share-line-bold",
      },
      // Everyone connects their own.
      {
        title: "MCP",
        url: "/connected-apps",
        icon: "solar:link-minimalistic-2-linear",
        iconOn: "solar:link-minimalistic-2-bold",
      },
    ),
    ...inGroup(
      t("You"),
      {
        title: t("Profile"),
        url: "/profile",
        icon: "solar:user-circle-linear",
        iconOn: "solar:user-circle-bold",
      },
      {
        title: t("Sign-in"),
        url: "/profile/sign-in",
        icon: "solar:key-minimalistic-linear",
        iconOn: "solar:key-minimalistic-bold",
      },
      {
        title: t("Notifications"),
        url: "/profile/notifications",
        icon: "solar:bell-linear",
        iconOn: "solar:bell-bold",
      },
    ),
  ],
}));

/** What a role allows, as useMay has it. */
type TMay = (feature: TFeature, level?: TLevel) => boolean;

export const isOpen = (
  { feature, level }: Pick<TNavItem, "feature" | "level">,
  may: TMay,
) => !feature || may(feature, level);

/** An area with the pages a role opens; null when that is none of them. */
export function openArea(area: TNavArea, may: TMay): TNavArea | null {
  const items = area.items.filter((item) => isOpen(item, may));
  return items.length > 0 ? { ...area, items } : null;
}
export const openAreas = (areas: TNavArea[], may: TMay) =>
  areas.flatMap((area) => openArea(area, may) ?? []);

/** Where someone starts, whose role may not open the inbox. */
export const firstPage = (may: TMay): string =>
  openAreas([INBOX_AREA(), ...WORKSPACE_AREAS(), SETTINGS_AREA()], may)
    .flatMap(({ items }) => items)
    // What everyone has is not what they came for.
    .find(({ feature }) => feature)?.url ?? "/profile";

/** The pages of an area under the names of their groups, in their order. */
export function groupsOf(items: TNavItem[]) {
  const groups: { name?: string; items: TNavItem[] }[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.name === item.group) last.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  }
  return groups;
}

/** The area and page a path belongs to. The longest matching URL wins. */
export function findNav(pathname: string) {
  let best: { area: TNavArea; item: TNavItem } | null = null;
  for (const area of [
    INBOX_AREA(),
    ...CHANNEL_AREAS(),
    ...WORKSPACE_AREAS(),
    // Before the settings, which list its page too: it opens without a panel.
    GUIDE_AREA(),
    SETTINGS_AREA(),
  ]) {
    for (const item of area.items) {
      const matches =
        pathname === item.url || pathname.startsWith(`${item.url}/`);
      if (matches && (!best || item.url.length > best.item.url.length))
        best = { area, item };
    }
  }
  return best;
}

/** Pages that fill the window and bring their own header. */
export const isFullBleedRoute = (pathname: string) =>
  pathname === INBOX_AREA().items[0].url ||
  CHANNELS.some((channel) => pathname === `/${channel}`);

const TAB_IDS = ["contacts", "deals", "tasks"];

/** At the foot of a phone, with the menu (/menu) as the last one. */
export const TAB_AREAS = inWords((): TNavArea[] => [
  INBOX_AREA(),
  ...WORKSPACE_AREAS().filter(({ id }) => TAB_IDS.includes(id)),
]);

/** The tab a path belongs to; every channel's chats are the inbox's. */
export const tabOf = (pathname: string) =>
  isFullBleedRoute(pathname)
    ? INBOX_AREA()
    : (TAB_AREAS().find(({ items }) =>
        items.some(
          ({ url }) => pathname === url || pathname.startsWith(`${url}/`),
        ),
      ) ?? null);

/**
 * Where the arrow at the top of a phone's page goes. A tab has none, a
 * channel's page goes to that channel's chats, and the rest to the menu.
 */
export function phoneBack(pathname: string) {
  if (pathname === "/menu" || tabOf(pathname)) return null;
  const { channel, items, title } = findNav(pathname)?.area ?? SETTINGS_AREA();
  return channel
    ? { href: items[0].url, label: title }
    : { href: "/menu", label: t("Menu") };
}

/** Whether an area lists its pages beside the rail. An inbox puts its chats there. */
export function hasPanel(pathname: string) {
  const area = findNav(pathname)?.area;
  return (
    !!area &&
    !area.isOnePage &&
    area.items.length > 1 &&
    !isFullBleedRoute(pathname)
  );
}
