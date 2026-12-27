import {
  CHANNEL_PLATFORM,
  PLATFORM_META,
  isMarketplaceChannel,
} from "@/constants/platforms";
import { CHANNELS, type TChannel } from "@/stores/channel";

export type TNavItem = {
  title: string;
  url: string;
  icon: string;
  /** The same one filled, for where you are. */
  iconOn: string;
};

/** One icon on the rail. An area with several pages also gets the panel beside it. */
export type TNavArea = {
  id: string;
  title: string;
  icon: string;
  iconOn: string;
  channel?: TChannel;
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
  shopee: { icon: "solar:bag-4-linear", iconOn: "solar:bag-4-bold" },
  "tiktok-shop": {
    icon: "tabler:brand-tiktok",
    iconOn: "tabler:brand-tiktok-filled",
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
        title: "Inbox",
        url: base,
        icon: "solar:inbox-linear",
        iconOn: "solar:inbox-bold",
      },
      // Shopee and TikTok Shop forbid unsolicited messages to buyers, so
      // marketplace channels get the inbox only.
      ...(isMarketplaceChannel(channel)
        ? []
        : [
            {
              title: "Contacts",
              url: `${base}/contacts`,
              icon: "solar:users-group-rounded-linear",
              iconOn: "solar:users-group-rounded-bold",
            },
          ]),
      ...(channel === "instagram"
        ? [
            {
              title: "Comments",
              url: `${base}/comments`,
              icon: "solar:chat-square-like-linear",
              iconOn: "solar:chat-square-like-bold",
            },
          ]
        : []),
      ...(channel === "whatsapp"
        ? [
            {
              title: "Calls",
              url: `${base}/calls`,
              icon: "solar:phone-linear",
              iconOn: "solar:phone-bold",
            },
          ]
        : []),
      ...(sendsCampaigns(channel)
        ? [
            {
              title: "Campaigns",
              url: `${base}/campaigns`,
              icon: "solar:megaphone-linear",
              iconOn: "solar:megaphone-bold",
            },
            {
              title: "Templates",
              url: `${base}/templates`,
              icon: "solar:panels-top-left-linear",
              iconOn: "solar:panels-top-left-bold",
            },
          ]
        : []),
    ],
  };
}

/** Where a channel's accounts are, from any of its pages. Its place is under Settings. */
export const ACCOUNTS_ITEM: TNavItem = {
  title: "Accounts",
  url: "/accounts",
  icon: "solar:plug-circle-linear",
  iconOn: "solar:plug-circle-bold",
};

export const INBOX_AREA: TNavArea = {
  id: "inbox",
  title: "Inbox",
  icon: "solar:inbox-linear",
  iconOn: "solar:inbox-bold",
  items: [
    {
      title: "Inbox",
      url: "/inbox",
      icon: "solar:inbox-linear",
      iconOn: "solar:inbox-bold",
    },
  ],
};

export const CHANNEL_AREAS: TNavArea[] = CHANNELS.map(channelArea);

// The calendar, MCP keys and AI insights are turned off until the API serves
// them: their pages are 404s, see their layouts.
export const WORKSPACE_AREAS: TNavArea[] = [
  {
    id: "contacts",
    title: "Contacts",
    icon: "solar:users-group-two-rounded-linear",
    iconOn: "solar:users-group-two-rounded-bold",
    items: [
      {
        title: "Contacts",
        url: "/contacts",
        icon: "solar:users-group-two-rounded-linear",
        iconOn: "solar:users-group-two-rounded-bold",
      },
    ],
  },
  {
    id: "dashboard",
    title: "Dashboard",
    icon: "solar:chart-2-linear",
    iconOn: "solar:chart-2-bold",
    items: [
      {
        title: "Dashboard",
        url: "/dashboard",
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
        title: "Agents",
        url: "/ai-agents",
        icon: "solar:bot-linear",
        iconOn: "solar:bot-bold",
      },
      {
        title: "Provider and model",
        url: "/ai-configuration",
        icon: "solar:cpu-bolt-linear",
        iconOn: "solar:cpu-bolt-bold",
      },
      {
        title: "Documents",
        url: "/knowledgebase/documents",
        icon: "solar:book-2-linear",
        iconOn: "solar:book-2-bold",
      },
      {
        title: "FAQs",
        url: "/knowledgebase/faqs",
        icon: "solar:question-circle-linear",
        iconOn: "solar:question-circle-bold",
      },
    ],
  },
  {
    id: "snippets",
    title: "Snippets",
    icon: "solar:bolt-linear",
    iconOn: "solar:bolt-bold",
    items: [
      {
        title: "Snippets",
        url: "/snippets",
        icon: "solar:bolt-linear",
        iconOn: "solar:bolt-bold",
      },
    ],
  },
];

/** On the rail until every step is done or someone hides it (see app-sidebar). */
export const GUIDE_AREA: TNavArea = {
  id: "get-started",
  title: "Get started",
  icon: "solar:checklist-minimalistic-linear",
  iconOn: "solar:checklist-minimalistic-bold",
  items: [
    {
      title: "Get started",
      url: "/get-started",
      icon: "solar:checklist-minimalistic-linear",
      iconOn: "solar:checklist-minimalistic-bold",
    },
  ],
};

export const SETTINGS_AREA: TNavArea = {
  id: "settings",
  title: "Settings",
  icon: "solar:settings-linear",
  iconOn: "solar:settings-bold",
  items: [
    {
      title: "Connections",
      url: "/accounts",
      icon: "solar:plug-circle-linear",
      iconOn: "solar:plug-circle-bold",
    },
    {
      title: "Team",
      url: "/team",
      icon: "solar:users-group-rounded-linear",
      iconOn: "solar:users-group-rounded-bold",
    },
    {
      title: "Appearance",
      url: "/appearance",
      icon: "solar:palette-round-linear",
      iconOn: "solar:palette-round-bold",
    },
    {
      title: "Domain",
      url: "/domain",
      icon: "solar:global-linear",
      iconOn: "solar:global-bold",
    },
    {
      title: "Profile",
      url: "/profile",
      icon: "solar:user-circle-linear",
      iconOn: "solar:user-circle-bold",
    },
    {
      title: "Password",
      url: "/change-password",
      icon: "solar:key-minimalistic-linear",
      iconOn: "solar:key-minimalistic-bold",
    },
    // Always here, for whoever hid it from the rail.
    ...GUIDE_AREA.items,
  ],
};

/** The area and page a path belongs to. The longest matching URL wins. */
export function findNav(pathname: string) {
  let best: { area: TNavArea; item: TNavItem } | null = null;
  for (const area of [
    INBOX_AREA,
    ...CHANNEL_AREAS,
    ...WORKSPACE_AREAS,
    // Before the settings, which list its page too: it opens without a panel.
    GUIDE_AREA,
    SETTINGS_AREA,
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
  pathname === INBOX_AREA.items[0].url ||
  CHANNELS.some((channel) => pathname === `/${channel}`);

/** Whether an area lists its pages beside the rail. An inbox puts its chats there. */
export const hasPanel = (pathname: string) =>
  (findNav(pathname)?.area.items.length ?? 0) > 1 &&
  !isFullBleedRoute(pathname);
