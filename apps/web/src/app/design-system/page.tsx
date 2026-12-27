import { AppIcon, BrandMark, Logo } from "@/components/brand";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { APP_NAME } from "@/constants/brand";
import { PLATFORM_META, type TPlatform } from "@/constants/platforms";
import { cn } from "@/utils/classname";
import { Icon } from "@/components/icon";
import type { Metadata } from "next";
import Link from "next/link";
import type * as React from "react";
import { InboxSample } from "./_components/inbox-sample";
import { PageSample } from "./_components/page-sample";
import { ThemeToggle } from "./_components/theme-toggle";

// The living half of DESIGN.md: every swatch and component here is the real
// token or component, so this page is wrong only when the code is.

export const metadata: Metadata = {
  title: "Design system",
  robots: { index: false, follow: false },
};

const SECTIONS = [
  ["logo", "Logo"],
  ["colour", "Colour"],
  ["type", "Type"],
  ["shape", "Shape and depth"],
  ["surfaces", "Surfaces"],
  ["components", "Components"],
  ["pages", "Pages"],
  ["inbox", "Inbox patterns"],
  ["icons", "Icons"],
] as const;

type TSwatch = { token: string; use: string };

const COLOURS: { group: string; note: string; swatches: TSwatch[] }[] = [
  {
    group: "Surfaces",
    note: "Neutral, a touch warm. Each step is one layer closer to the content.",
    swatches: [
      { token: "rail", use: "Icon rail, far left" },
      { token: "sidebar", use: "Side panel, conversation list" },
      { token: "background", use: "Content" },
      { token: "card", use: "Cards, composer" },
      { token: "muted", use: "Segmented controls, wells" },
      { token: "accent", use: "Hover" },
    ],
  },
  {
    group: "Ink and lines",
    note: "Three text steps. Subtle text is for placeholders and timestamps only.",
    swatches: [
      { token: "foreground", use: "Text, primary buttons" },
      { token: "muted-foreground", use: "Secondary text" },
      { token: "subtle-foreground", use: "Placeholders, timestamps" },
      { token: "border", use: "Dividers, card edges" },
      { token: "input", use: "Field borders" },
      { token: "ring", use: "Focus" },
    ],
  },
  {
    group: "Brand",
    note: "Saffron marks three things: unread counts, the AI, and the logo. Never a button.",
    swatches: [
      { token: "brand", use: "Unread pill, logo tile" },
      { token: "brand-soft", use: "AI tint" },
      { token: "brand-text", use: "AI labels, unread time" },
    ],
  },
  {
    group: "Status",
    note: "Solid for the text colour, soft for the fill behind it.",
    swatches: [
      { token: "success", use: "Delivered, connected" },
      { token: "success-soft", use: "" },
      { token: "warning", use: "Expiring, needs a look" },
      { token: "warning-soft", use: "" },
      { token: "info", use: "Read receipts, links" },
      { token: "info-soft", use: "" },
      { token: "destructive", use: "Failed, delete" },
      { token: "destructive-soft", use: "" },
    ],
  },
  {
    group: "Channels",
    note: "Identity only: a dot or a small badge, never a large fill.",
    swatches: [
      { token: "channel-whatsapp", use: "WhatsApp" },
      { token: "channel-instagram", use: "Instagram" },
      { token: "channel-shopee", use: "Shopee" },
      { token: "channel-tiktok", use: "TikTok Shop" },
    ],
  },
  {
    group: "Charts",
    note: "A colour stands for who, on every chart.",
    swatches: [
      { token: "chart-customers", use: "Customers" },
      { token: "chart-ai", use: "The AI" },
      { token: "chart-team", use: "The team" },
    ],
  },
];

const TYPE: {
  name: string;
  className: string;
  spec: string;
  sample: string;
}[] = [
  {
    name: "Display",
    className: "font-display text-display font-extrabold",
    spec: "Figtree 800 · 36/40 · −3%",
    sample: "Every buyer chat, answered.",
  },
  {
    name: "Page title",
    className:
      "font-display text-[0.9375rem] leading-6 font-bold tracking-[-0.012em]",
    spec: "Figtree 700 · 15/24 · −1.2%",
    sample: "Campaigns",
  },
  {
    name: "Figure",
    className:
      "font-display text-[1.625rem] leading-8 font-bold tracking-[-0.025em] tabular-nums",
    spec: "Figtree 700 · 26/32 · −2.5%",
    sample: "1,204",
  },
  {
    name: "Title 2",
    className: "text-h2 font-semibold",
    spec: "Inter 600 · 18/23 · −1%",
    sample: "Connect a WhatsApp number",
  },
  {
    name: "Title 3",
    className: "text-h3 font-semibold",
    spec: "Inter 600 · 15/20",
    sample: "Delivery and returns",
  },
  {
    name: "Body",
    className: "text-sm",
    spec: "Inter 400 · 13/20",
    sample: "Yes, size M is back as of today. Want me to hold one for you?",
  },
  {
    name: "Small",
    className: "text-xs text-muted-foreground",
    spec: "Inter 400 · 12/16",
    sample: "WhatsApp · 2 past orders",
  },
  {
    name: "Tiny",
    className: "text-2xs font-medium text-subtle-foreground",
    spec: "Inter 500 · 11/16",
    sample: "10:43",
  },
];

const ICONS = [
  ["solar:inbox-linear", "Inbox"],
  ["solar:chat-round-linear", "Chats"],
  ["solar:users-group-rounded-linear", "Contacts"],
  ["solar:sparkles-linear", "AI"],
  ["solar:book-2-linear", "Knowledge base"],
  ["solar:megaphone-linear", "Broadcasts"],
  ["solar:quote-linear", "Snippets"],
  ["solar:calendar-minimalistic-linear", "Calendar"],
  ["solar:graph-linear", "Insights"],
  ["solar:widget-5-linear", "Dashboard"],
  ["solar:settings-linear", "Settings"],
  ["solar:magnifier-linear", "Search"],
  ["solar:pen-new-square-linear", "New chat"],
  ["solar:paperclip-linear", "Attach"],
  ["solar:check-read-linear", "Read"],
  ["solar:transfer-horizontal-linear", "Hand-off"],
] as const;

const PLATFORMS: TPlatform[] = [
  "WHATSAPP",
  "INSTAGRAM",
  "SHOPEE",
  "TIKTOK_SHOP",
  "EMAIL",
];

function Section({
  id,
  title,
  lead,
  children,
}: {
  id: string;
  title: string;
  lead: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-20 border-t pt-10"
    >
      <div className="mb-6 flex max-w-2xl flex-col gap-1.5">
        <h2 id={`${id}-title`} className="font-display text-h1 font-bold">
          {title}
        </h2>
        <p className="text-muted-foreground text-sm text-pretty">{lead}</p>
      </div>
      {children}
    </section>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-subtle-foreground mb-3 text-xs font-medium">
      {children}
    </h3>
  );
}

function Swatch({ token, use }: TSwatch) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div
        className="ring-foreground/10 h-14 rounded-lg ring-1 ring-inset"
        style={{ background: `var(--${token})` }}
      />
      <div className="min-w-0">
        <p className="truncate font-mono text-xs">--{token}</p>
        {use ? (
          <p className="text-muted-foreground truncate text-xs">{use}</p>
        ) : null}
      </div>
    </div>
  );
}

export default function DesignSystemPage() {
  return (
    <div className="bg-background min-h-dvh">
      <header className="bg-background/85 sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-6">
          <Link
            href="/"
            aria-label={`${APP_NAME} home`}
            className="focus-visible:ring-ring/50 rounded-md focus-visible:ring-2 focus-visible:outline-none"
          >
            <Logo height={20} label="" className="text-foreground" />
          </Link>
          <span className="text-muted-foreground text-sm">Design system</span>
          <nav
            aria-label="Sections"
            className="ml-auto hidden items-center gap-1 lg:flex"
          >
            {SECTIONS.map(([id, title]) => (
              <a
                key={id}
                href={`#${id}`}
                className="text-muted-foreground hover:bg-accent hover:text-foreground rounded-md px-2 py-1 text-xs font-medium transition-colors"
              >
                {title}
              </a>
            ))}
          </nav>
          <div className="ml-auto lg:ml-2">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-14 px-6 pt-12 pb-24">
        <div className="flex max-w-2xl flex-col gap-3">
          <Badge variant="brand" className="w-fit">
            <Icon icon="solar:palette-round-linear" aria-hidden />
            Design system
          </Badge>
          <h1 className="font-display text-display font-extrabold text-balance">
            Calm, compact, and quick to answer.
          </h1>
          <p className="text-muted-foreground text-sm text-pretty">
            The tokens and components {APP_NAME} is built from. Everything below
            is rendered by the app itself, so switch the theme to check both.
            The reasoning behind each choice is in{" "}
            <code className="bg-muted rounded px-1 py-0.5 font-mono text-xs">
              DESIGN.md
            </code>
            .
          </p>
        </div>

        <Section
          id="logo"
          title="Logo"
          lead="A lowercase p whose bowl is a speech bubble. Use the files in /brand as they are: no recolouring beyond the pairs shown, no outlines, no effects."
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex h-36 items-center justify-center rounded-xl bg-white ring-1 ring-black/8">
              <Logo height={34} className="text-[#1a1a18]" />
            </div>
            <div className="flex h-36 items-center justify-center rounded-xl bg-[#141416]">
              <Logo
                height={34}
                className="text-[#ededef]"
                markClassName="text-brand"
              />
            </div>
            <div className="bg-muted flex h-36 items-center justify-center gap-6 rounded-xl">
              <AppIcon size={64} label={`${APP_NAME} app icon`} />
              <span className="grid size-16 place-items-center rounded-[18px] bg-[#141416]">
                <BrandMark size={42} className="text-brand" />
              </span>
            </div>
            <div className="bg-muted flex h-36 items-end justify-center gap-5 rounded-xl pb-8">
              {[16, 24, 32, 48].map((size) => (
                <div key={size} className="flex flex-col items-center gap-2">
                  <BrandMark size={size} className="text-foreground" />
                  <span className="text-2xs text-subtle-foreground tabular-nums">
                    {size}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
            <p className="text-muted-foreground">
              <span className="text-foreground font-medium">Clear space.</span>{" "}
              Keep the height of the mark’s bowl free on every side.
            </p>
            <p className="text-muted-foreground">
              <span className="text-foreground font-medium">
                Smallest size.
              </span>{" "}
              The logo at 80px wide; below that, the mark alone (16px at least).
            </p>
            <p className="text-muted-foreground">
              <span className="text-foreground font-medium">Files.</span>{" "}
              {[
                ["palaloe-logo.svg", "logo"],
                ["palaloe-logo-inverse.svg", "inverse"],
                ["palaloe-mark.svg", "mark"],
                ["palaloe-app-icon.svg", "app icon"],
              ].map(([file, label], i) => (
                <span key={file}>
                  {i > 0 ? ", " : null}
                  <a
                    href={`/brand/${file}`}
                    download
                    className="text-foreground underline underline-offset-4"
                  >
                    {label}
                  </a>
                </span>
              ))}
              .
            </p>
          </div>
        </Section>

        <Section
          id="colour"
          title="Colour"
          lead="Warm neutrals carry the interface; actions are ink. The one brand colour, saffron, is kept for what needs noticing."
        >
          <div className="flex flex-col gap-8">
            {COLOURS.map((group) => (
              <div key={group.group}>
                <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h3 className="text-h3 font-semibold">{group.group}</h3>
                  <p className="text-muted-foreground text-xs">{group.note}</p>
                </div>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
                  {group.swatches.map((swatch) => (
                    <Swatch key={swatch.token} {...swatch} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Section>

        <Section
          id="type"
          title="Type"
          lead="Inter for the interface, read at 13px. Figtree, the wordmark’s face, sets page titles and nothing smaller."
        >
          <div className="divide-y rounded-xl border">
            {TYPE.map((row) => (
              <div
                key={row.name}
                className="grid items-baseline gap-2 px-5 py-4 sm:grid-cols-[9rem_1fr_12rem]"
              >
                <span className="text-muted-foreground text-xs font-medium">
                  {row.name}
                </span>
                <span className={cn("min-w-0 text-pretty", row.className)}>
                  {row.sample}
                </span>
                <span className="text-2xs text-subtle-foreground font-mono sm:text-right">
                  {row.spec}
                </span>
              </div>
            ))}
          </div>
        </Section>

        <Section
          id="shape"
          title="Shape and depth"
          lead="Soft corners on an 8px base and shadows you notice only when they are gone. Borders do most of the separating."
        >
          <div className="grid gap-8 lg:grid-cols-2">
            <div>
              <Eyebrow>Radius</Eyebrow>
              <div className="flex flex-wrap items-end gap-4">
                {[
                  ["sm", "rounded-sm", "4 · badges"],
                  ["md", "rounded-md", "6 · controls"],
                  ["lg", "rounded-lg", "8 · menus"],
                  ["xl", "rounded-xl", "12 · cards"],
                  ["2xl", "rounded-2xl", "16 · sheets"],
                ].map(([name, cls, use]) => (
                  <div key={name} className="flex flex-col items-center gap-2">
                    <div
                      className={cn(
                        "border-foreground/70 bg-muted size-16 border-2",
                        cls,
                      )}
                    />
                    <span className="text-2xs text-muted-foreground">
                      {use}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <Eyebrow>Elevation</Eyebrow>
              <div className="bg-muted flex flex-wrap gap-5 rounded-xl p-5">
                {[
                  ["shadow-card", "Card · resting"],
                  ["shadow-lift", "Lift · selected tab"],
                  ["shadow-elevated", "Elevated · menus, dialogs"],
                ].map(([cls, use]) => (
                  <div
                    key={cls}
                    className={cn(
                      "bg-card flex h-20 w-36 items-end rounded-lg p-3",
                      cls,
                    )}
                  >
                    <span className="text-2xs text-muted-foreground">
                      {use}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Section>

        <Section
          id="surfaces"
          title="Surfaces"
          lead="A white sheet on one quiet ground. What can be pressed stands a hair off it; dots are where something goes."
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["bg-sidebar", "bg-sidebar", "The ground"],
              ["bg-background shadow-panel", "shadow-panel", "The page"],
              [
                "bg-background border-input shadow-key border",
                "shadow-key",
                "Opens or changes something",
              ],
              [
                "texture-dots bg-sidebar",
                "texture-dots",
                "Something goes here, or is only shown",
              ],
            ].map(([cls, name, use]) => (
              <div key={name} className="flex flex-col gap-2">
                <div className={cn("h-24 rounded-xl", cls)} />
                <div>
                  <p className="font-mono text-xs">{name}</p>
                  <p className="text-muted-foreground text-xs">{use}</p>
                </div>
              </div>
            ))}
          </div>
        </Section>

        <Section
          id="components"
          title="Components"
          lead="shadcn/ui primitives, tuned for a dense working day: 36px in forms, 32px in bars, 28px in rows."
        >
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Buttons</CardTitle>
                <CardDescription>
                  One primary action per view. Brand is for AI actions only.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Button>
                    <Icon icon="solar:check-linear" aria-hidden />
                    Resolve
                  </Button>
                  <Button variant="outline">Assign</Button>
                  <Button variant="secondary">Snooze</Button>
                  <Button variant="ghost">Cancel</Button>
                  <Button variant="brand">
                    <Icon icon="solar:sparkles-linear" aria-hidden />
                    Draft with AI
                  </Button>
                  <Button variant="destructive">Delete</Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="lg">Large</Button>
                  <Button>Default</Button>
                  <Button size="sm">Small</Button>
                  <Button size="xs">Tiny</Button>
                  <Button size="icon" variant="outline" aria-label="Search">
                    <Icon icon="solar:magnifier-linear" aria-hidden />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label="More">
                    <Icon icon="solar:menu-dots-bold" aria-hidden />
                  </Button>
                  <Button isLoading>Saving</Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Fields</CardTitle>
                <CardDescription>
                  Labels above, help below, errors in words.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="ds-name">Agent name</Label>
                  <Input id="ds-name" placeholder="e.g. Sales assistant" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="ds-email">Email</Label>
                  <Input
                    id="ds-email"
                    defaultValue="rina@"
                    aria-invalid
                    aria-describedby="ds-email-error"
                  />
                  <p id="ds-email-error" className="text-destructive text-xs">
                    Enter a valid email, like name@company.com
                  </p>
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="ds-greeting">Greeting</Label>
                  <Textarea
                    id="ds-greeting"
                    rows={2}
                    placeholder="Hi {name}, thanks for reaching out!"
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Selection</CardTitle>
                <CardDescription>
                  Segmented tabs for views, switches for settings that apply at
                  once.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-5">
                <Tabs defaultValue="mine">
                  <TabsList>
                    <TabsTrigger value="mine">
                      Mine{" "}
                      <span className="text-subtle-foreground tabular-nums">
                        3
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="unassigned">
                      Unassigned{" "}
                      <span className="text-subtle-foreground tabular-nums">
                        2
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="all">All</TabsTrigger>
                  </TabsList>
                </Tabs>
                <div className="flex flex-wrap items-center gap-6">
                  <div className="flex items-center gap-2">
                    <Switch id="ds-ai" defaultChecked />
                    <Label htmlFor="ds-ai">AI replies</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox id="ds-notify" defaultChecked />
                    <Label htmlFor="ds-notify">Notify me on hand-off</Label>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Badges</CardTitle>
                <CardDescription>
                  Soft fills for status; text always says what the colour means.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Badge variant="success">
                  <Icon icon="solar:check-linear" aria-hidden />
                  Delivered
                </Badge>
                <Badge variant="warning">Window closes in 2h</Badge>
                <Badge variant="info">Read</Badge>
                <Badge variant="danger">Failed</Badge>
                <Badge variant="brand">
                  <Icon icon="solar:sparkles-linear" aria-hidden />
                  AI
                </Badge>
                <Badge variant="secondary">VIP</Badge>
                <Badge variant="outline">Reseller</Badge>
                <Badge>New</Badge>
              </CardContent>
            </Card>
          </div>
        </Section>

        <Section
          id="pages"
          title="Pages"
          lead="One bar with the page's name, then content from edge to edge: rows with hairlines between them, not cards."
        >
          <PageSample />
        </Section>

        <Section
          id="inbox"
          title="Inbox patterns"
          lead="The screen agents live in. Flat messages, no bubbles. A chat waiting on you is bold and says for how long, and the AI signs its own messages."
        >
          <InboxSample />
        </Section>

        <Section
          id="icons"
          title="Icons"
          lead="Solar: Linear everywhere, Bold for where you are and what is done, Bold Duotone where a page is empty. Channels keep their own logos."
        >
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
            {ICONS.map(([name, use]) => (
              <div
                key={name}
                className="ring-border flex flex-col items-center gap-2 rounded-lg px-1 py-3 text-center ring-1"
              >
                <Icon icon={name} className="size-[18px]" aria-hidden />
                <span className="text-2xs text-muted-foreground">{use}</span>
              </div>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {PLATFORMS.map((platform) => (
              <span
                key={platform}
                className="ring-border inline-flex h-8 items-center gap-2 rounded-lg px-2.5 text-sm ring-1"
              >
                <Icon
                  icon={PLATFORM_META[platform].logo}
                  className="size-4"
                  aria-hidden
                />
                {PLATFORM_META[platform].label}
              </span>
            ))}
          </div>
        </Section>
      </main>
    </div>
  );
}
