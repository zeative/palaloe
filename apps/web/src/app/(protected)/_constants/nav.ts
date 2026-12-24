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
};

/** One icon on the rail. An area with several pages also gets the panel beside it. */
export type TNavArea = {
  id: string;
  title: string;
  icon: string;
  channel?: TChannel;
  items: TNavItem[];
};

// Thin glyphs for the rail; the channels' own logos appear where one is named.
const CHANNEL_GLYPH: Record<TChannel, string> = {
  whatsapp: "tabler:brand-whatsapp",
  instagram: "tabler:brand-instagram",
  shopee: "lucide:shopping-bag",
  "tiktok-shop": "tabler:brand-tiktok",
};

function channelArea(channel: TChannel): TNavArea {
  const base = `/${channel}`;
  return {
    id: channel,
    title: PLATFORM_META[CHANNEL_PLATFORM[channel]].label,
    icon: CHANNEL_GLYPH[channel],
    channel,
    items: [
      { title: "Inbox", url: base, icon: "lucide:inbox" },
      // Shopee and Tokopedia & Shop forbid unsolicited messages to buyers, so
      // marketplace channels get the inbox only.
      ...(isMarketplaceChannel(channel)
        ? []
        : [
            {
              title: "Campaigns",
              url: `${base}/campaigns`,
              icon: "lucide:megaphone",
            },
            {
              title: "Templates",
              url: `${base}/templates`,
              icon: "lucide:layout-template",
            },
            {
              title: "Contacts",
              url: `${base}/contacts`,
              icon: "lucide:users",
            },
          ]),
    ],
  };
}

export const INBOX_AREA: TNavArea = {
  id: "inbox",
  title: "Inbox",
  icon: "lucide:inbox",
  items: [{ title: "Inbox", url: "/inbox", icon: "lucide:inbox" }],
};

export const CHANNEL_AREAS: TNavArea[] = CHANNELS.map(channelArea);

// Calls, calendar, MCP keys, AI insights and Instagram comment automations are
// turned off until the API serves them: their pages are 404s, see their
// layouts.
export const WORKSPACE_AREAS: TNavArea[] = [
  {
    id: "dashboard",
    title: "Dashboard",
    icon: "lucide:chart-no-axes-column",
    items: [
      {
        title: "Dashboard",
        url: "/dashboard",
        icon: "lucide:chart-no-axes-column",
      },
    ],
  },
  {
    id: "ai",
    title: "AI and knowledge",
    icon: "lucide:sparkles",
    items: [
      { title: "AI agents", url: "/ai-agents", icon: "lucide:bot" },
      {
        title: "AI configuration",
        url: "/ai-configuration",
        icon: "lucide:sliders-horizontal",
      },
      {
        title: "Documents",
        url: "/knowledgebase/documents",
        icon: "lucide:book-open",
      },
      {
        title: "FAQs",
        url: "/knowledgebase/faqs",
        icon: "lucide:circle-help",
      },
    ],
  },
  {
    id: "snippets",
    title: "Snippets",
    icon: "lucide:zap",
    items: [{ title: "Snippets", url: "/snippets", icon: "lucide:zap" }],
  },
];

export const SETTINGS_AREA: TNavArea = {
  id: "settings",
  title: "Settings",
  icon: "lucide:settings",
  items: [
    {
      title: "Accounts",
      url: "/accounts",
      icon: "lucide:plug",
    },
    { title: "Team", url: "/team", icon: "lucide:users-round" },
    { title: "Profile", url: "/profile", icon: "lucide:circle-user-round" },
    {
      title: "Password",
      url: "/change-password",
      icon: "lucide:key-round",
    },
  ],
};

/** The area and page a path belongs to. The longest matching URL wins. */
export function findNav(pathname: string) {
  let best: { area: TNavArea; item: TNavItem } | null = null;
  for (const area of [
    INBOX_AREA,
    ...CHANNEL_AREAS,
    ...WORKSPACE_AREAS,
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
