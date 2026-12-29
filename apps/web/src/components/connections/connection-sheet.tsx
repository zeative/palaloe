"use client";

import {
  type TConnection,
  type TConnectionView,
  type TConnections,
  type TOnboarding,
  hasAccounts,
} from "@palaloe/contracts";
import Link from "next/link";
import { useState } from "react";
import {
  type MarketplacePlatform,
  useGetMarketplaceStatus,
} from "@/app/(protected)/accounts/_api";
import { WhoPicksUp } from "@/components/calls/who-picks-up";
import { MailTrust } from "@/components/connections/mail-trust";
import { ErrorState } from "@/components/error-state";
import { ConnectionForm } from "@/components/connections/connection-form";
import {
  LinkNumber,
  LinkedNumber,
  TakesSwitch,
} from "@/components/connections/link-number";
import { CopyBlock, CopyValue } from "@/components/copy";
import { Icon } from "@/components/icon";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { REPOSITORY } from "@/constants/brand";
import {
  CONNECTION_GUIDE,
  META_PAGES,
  PASTE_AT,
} from "@/constants/connections";
import { CHANNEL_PLATFORM, PLATFORM_META } from "@/constants/platforms";
import { useChannels } from "@/services/channels";
import { blank, connectionOf, useConnections } from "@/services/connections";
import { useOnboarding } from "@/services/onboarding";
import { useAuth, useMay } from "@/stores/auth";
import { useSite } from "@/stores/site";

export const DOCS = `${REPOSITORY}/blob/main/docs`;

const Text = ({ children }: { children: React.ReactNode }) => (
  <p className="text-muted-foreground">{children}</p>
);

const Out = ({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="text-foreground font-medium underline underline-offset-4"
  >
    {children}
  </a>
);

const Said = ({ children }: { children: React.ReactNode }) => (
  <span className="text-foreground font-medium">{children}</span>
);

/** A webhook that can never be called is the usual reason nothing arrives. */
export function Unreachable() {
  return (
    <p className="bg-warning-soft text-warning flex items-start gap-2 rounded-lg px-3 py-2 text-xs">
      <Icon
        icon="solar:danger-triangle-linear"
        className="mt-0.5 size-3.5 shrink-0"
        aria-hidden
      />
      <span>
        No message can reach this server yet: it has no public address.{" "}
        <Link
          href="/domain"
          className="font-medium underline underline-offset-4"
        >
          Give it a domain
        </Link>
        , or{" "}
        <a
          href={`${DOCS}/channels.md#trying-it-on-your-own-computer`}
          target="_blank"
          rel="noreferrer"
          className="font-medium underline underline-offset-4"
        >
          try it on your own computer
        </a>
        .
      </span>
    </p>
  );
}

function Steps({ children }: { children: React.ReactNode }) {
  return <ol className="flex flex-col gap-7">{children}</ol>;
}

/** Its number until it is done, then a tick: what is left is what is read. */
function Step({
  n,
  title,
  done,
  children,
}: {
  n: number;
  title: string;
  done?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span
        className="grid size-6 shrink-0 place-items-center"
        aria-hidden={!done}
      >
        {done ? (
          <>
            <StatusGlyph shape="done" className="size-5" />
            <span className="sr-only">Done</span>
          </>
        ) : (
          <span className="bg-background shadow-key text-muted-foreground grid size-6 place-items-center rounded-md border text-xs font-semibold tabular-nums">
            {n}
          </span>
        )}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 pt-0.5 text-sm">
        <h3 className="font-semibold">{title}</h3>
        {children}
      </div>
    </li>
  );
}

// --- Meta -------------------------------------------------------------------

/**
 * What Meta's webhook form asks for, and the page it is on. It stays in sight
 * once it is done: whoever looks after the app may need it again.
 */
function MetaWebhook({
  channel,
  connections,
  connection,
  reachable,
}: {
  channel: "whatsapp" | "instagram";
  connections: TConnections;
  connection: TConnectionView;
  reachable: boolean;
}) {
  const { url, verifyToken } = connections.metaWebhook;
  if (!reachable) return <Unreachable />;
  const pasteAt =
    channel === "whatsapp"
      ? {
          where: "WhatsApp, Configuration",
          url: META_PAGES.whatsappWebhook(connection.values),
        }
      : {
          where: "Instagram, API setup, Configure webhooks",
          url: META_PAGES.instagramSetup(connection.values),
        };
  return (
    <>
      <Text>
        {connection.heard ? (
          "Meta delivers them to this address."
        ) : connection.on ? (
          <>
            Paste both at Meta, save, then switch on <Said>messages</Said>.
          </>
        ) : (
          "Filled in at Meta for you, once it has the keys."
        )}
      </Text>
      {url ? (
        <CopyValue label="Callback URL" value={url} pasteAt={pasteAt} />
      ) : null}
      {verifyToken ? (
        <CopyValue label="Verify token" value={verifyToken} pasteAt={pasteAt} />
      ) : null}
    </>
  );
}

function MetaSteps({
  id,
  connections,
  connection,
  onboarding,
  onConnected,
}: {
  id: "whatsapp" | "instagram";
  connections: TConnections;
  connection: TConnectionView;
  onboarding: TOnboarding;
  onConnected: (id: string) => void;
}) {
  const others = connections.entries.filter(
    ({ service, source }) => service === id && source === "app",
  );
  const { appearance } = useSite();
  const hasPolicy = appearance.operatorName && appearance.operatorEmail;
  return (
    <Steps>
      <Step n={1} title="Make an app at Meta" done={connection.on}>
        {connection.on ? null : id === "whatsapp" ? (
          <Text>
            <Out href={META_PAGES.createApp}>Create an app</Out> and choose{" "}
            <Said>Connect with customers through WhatsApp</Said>. Then{" "}
            <Out href={META_PAGES.numbers}>add your number</Out>: one the
            WhatsApp app isn&apos;t using.
          </Text>
        ) : (
          <Text>
            <Out href={META_PAGES.createApp}>Create an app</Out>, add{" "}
            <Said>Instagram</Said>, open{" "}
            <Said>API setup with Unified login</Said> and{" "}
            <Said>Create new configuration</Said>. Your account has to be a
            professional one.
          </Text>
        )}
      </Step>
      <Step
        n={2}
        title="Paste its keys"
        done={connection.on && !connection.problem}
      >
        <ConnectionForm
          key={connection.id}
          connection={connection}
          like={others}
          onConnected={onConnected}
        />
      </Step>
      <Step n={3} title="Have messages sent here" done={connection.heard}>
        <MetaWebhook
          channel={id}
          connections={connections}
          connection={connection}
          reachable={onboarding.reachable}
        />
      </Step>
      <Step n={4} title="Write to yourself">
        <Text>
          {id === "whatsapp" ? "From your own phone." : "From another account."}
        </Text>
        <Text>
          Nothing? <Said>Publish</Said> the app at Meta. It asks for a privacy
          policy:{" "}
          {hasPolicy ? (
            <Link
              href="/privacy-policy"
              target="_blank"
              className="text-foreground font-medium underline underline-offset-4"
            >
              yours is here
            </Link>
          ) : (
            <Link
              href="/appearance"
              className="text-foreground font-medium underline underline-offset-4"
            >
              make yours here
            </Link>
          )}
          .
        </Text>
      </Step>
    </Steps>
  );
}

// --- Marketplaces -------------------------------------------------------------

const MARKETPLACE_APP = {
  tiktok: {
    href: "https://business-api.tiktok.com/portal/apps",
    site: "TikTok for Business",
    kind: "an app with TikTok Accounts and Business Messaging",
    signIn: "Sign in with your account",
    another: "Add another account",
  },
  shopee: {
    href: "https://open.shopee.com",
    site: "Shopee Open Platform",
    kind: "a “Seller In House System” app with the Chat API approved",
    signIn: "Sign in as the seller",
    another: "Add another shop",
  },
  "tiktok-shop": {
    href: "https://partner.tiktokshop.com",
    site: "TikTok Shop Partner Center",
    kind: "an app with the customer service scope",
    signIn: "Sign in as the seller",
    another: "Add another shop",
  },
} as const;

type TConnect = {
  /** Sends the seller to the marketplace to say yes. */
  onConnect: (platform: MarketplacePlatform) => void;
  connecting: boolean;
};

function MarketplaceSteps({
  id,
  connection,
  onboarding,
  onConnect,
  connecting,
}: {
  id: "shopee" | "tiktok" | "tiktok-shop";
  connection: TConnectionView;
  onboarding: TOnboarding;
} & TConnect) {
  const { name } = useSite();
  const { data: marketplaces } = useGetMarketplaceStatus();
  const { data: channels } = useChannels();
  const platform = CHANNEL_PLATFORM[id] as MarketplacePlatform;
  const info = marketplaces?.[platform];
  const app = MARKETPLACE_APP[id];
  const signedIn = channels?.some(
    ({ type, connected }) => connected && type === platform,
  );
  return (
    <Steps>
      <Step n={1} title="Make your own app" done={connection.on}>
        {connection.on ? null : (
          <Text>
            On <Out href={app.href}>{app.site}</Out>, create {app.kind}. Their
            approval can take a while.
          </Text>
        )}
      </Step>
      <Step n={2} title="Paste its keys" done={connection.on}>
        <ConnectionForm connection={connection} />
      </Step>
      <Step n={3} title={`Tell the app where ${name} is`} done={signedIn}>
        {onboarding.reachable ? null : <Unreachable />}
        {info?.redirectUrl ? (
          <CopyValue
            label="Redirect URL"
            value={info.redirectUrl}
            pasteAt={PASTE_AT[id].redirect}
          />
        ) : null}
        {info?.webhookUrl && PASTE_AT[id].webhook ? (
          <CopyValue
            label="Webhook URL"
            value={info.webhookUrl}
            pasteAt={PASTE_AT[id].webhook}
          />
        ) : null}
      </Step>
      <Step n={4} title={app.signIn} done={signedIn}>
        {info?.configured ? (
          <Button
            size="sm"
            variant={signedIn ? "outline" : "default"}
            className="w-fit"
            isLoading={connecting}
            onClick={() => onConnect(platform)}
          >
            {signedIn ? app.another : "Sign in"}
          </Button>
        ) : (
          <Text>Once it has its keys.</Text>
        )}
      </Step>
    </Steps>
  );
}

// --- Everything else --------------------------------------------------------

function StorageCors() {
  const rule = `[
  {
    "AllowedOrigins": ["${window.location.origin}"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"]
  }
]`;
  return (
    <>
      <Text>
        In the bucket&apos;s settings, paste this as its <Said>CORS</Said>{" "}
        policy. Without it, browsers refuse to upload.
      </Text>
      <CopyBlock label="the CORS policy" value={rule} />
    </>
  );
}

function ExtraSteps({
  id,
  connection,
  onConnected,
}: {
  id: "store" | "storage" | "email" | "mailbox" | "discord";
  connection: TConnectionView;
  onConnected?: (id: string) => void;
}) {
  const { user } = useAuth();
  const { data: channels } = useChannels();
  const form = (
    <ConnectionForm connection={connection} onConnected={onConnected} />
  );
  if (id === "mailbox") {
    const channel = channels?.find(
      ({ externalChannelId }) =>
        connection.id === `mailbox:${externalChannelId}`,
    );
    return (
      <div className="flex flex-col gap-5">
        {form}
        {channel ? (
          <TakesSwitch
            channel={channel}
            takes="automatic"
            icon="solar:mailbox-linear"
          >
            Newsletters and notifications
          </TakesSwitch>
        ) : null}
        {channel ? <MailTrust address={channel.externalChannelId} /> : null}
      </div>
    );
  }
  if (id === "discord") {
    const channel = channels?.find(
      ({ externalChannelId }) =>
        connection.id === `discord:${externalChannelId}`,
    );
    return (
      <Steps>
        <Step n={1} title="Paste the token of a bot" done={connection.on}>
          {form}
        </Step>
        <Step n={2} title="Add it to your server">
          {connection.inviteUrl ? (
            <div className="flex flex-col gap-3">
              <Button asChild variant="outline" size="sm" className="w-fit">
                <a href={connection.inviteUrl} target="_blank" rel="noreferrer">
                  <Icon icon={PLATFORM_META.DISCORD.logo} aria-hidden />
                  Choose a server
                </a>
              </Button>
              {channel ? (
                <TakesSwitch
                  channel={channel}
                  takes="groups"
                  icon="solar:hashtag-linear"
                >
                  Channels of the server
                </TakesSwitch>
              ) : null}
            </div>
          ) : (
            <Text>
              Its members can write to it then, and you see its channels.
            </Text>
          )}
        </Step>
      </Steps>
    );
  }
  if (id === "storage")
    return (
      <Steps>
        <Step
          n={1}
          title="Make a bucket and paste its keys"
          done={connection.on}
        >
          {form}
        </Step>
        <Step n={2} title="Let browsers upload to it">
          <StorageCors />
        </Step>
      </Steps>
    );
  if (id === "store")
    return (
      <Steps>
        <Step n={1} title="Have your store answer" done={connection.on}>
          {connection.on ? null : (
            <Text>
              Whoever built it adds two addresses:{" "}
              <Out href={`${DOCS}/store-connection.md`}>send them this</Out>.
            </Text>
          )}
        </Step>
        <Step n={2} title="Paste where, and its key" done={connection.on}>
          {form}
        </Step>
      </Steps>
    );
  return (
    <div className="flex flex-col gap-4 text-sm">
      {form}
      <p className="text-subtle-foreground text-xs">
        Connecting sends a test to {user.email}.
      </p>
    </div>
  );
}

const LIMITS: Partial<Record<TConnection, string>> = {
  shopee: "Replies go through Seller Centre, and Shopee allows no AI replies.",
};

// --- WhatsApp, either way -------------------------------------------------------

const WAYS = [
  {
    service: "whatsapp-web",
    icon: "brand:whatsapp-qr",
    title: "Scan a QR code",
    about: "Chats only. Takes a minute.",
  },
  {
    service: "whatsapp",
    icon: "brand:whatsapp-meta",
    title: "Through Meta",
    about: "With campaigns. Takes an hour or so.",
  },
] as const;

function WhichWay({ onPick }: { onPick: (service: TConnection) => void }) {
  return (
    <ul className="flex flex-col gap-2">
      {WAYS.map(({ service, icon, title, about }) => (
        <li key={service}>
          <button
            type="button"
            onClick={() => onPick(service)}
            className="shadow-key hover:bg-accent/60 focus-visible:ring-ring/50 flex w-full items-center gap-4 rounded-xl border px-4 py-4 text-left transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none"
          >
            <Icon icon={icon} className="size-7 shrink-0" aria-hidden />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-semibold">{title}</span>
              <span className="text-muted-foreground text-xs text-pretty">
                {about}
              </span>
            </span>
            <Icon
              icon="solar:alt-arrow-right-linear"
              className="text-subtle-foreground size-4 shrink-0"
              aria-hidden
            />
          </button>
        </li>
      ))}
    </ul>
  );
}

// --- The sheet ------------------------------------------------------------------

/** What it is open for: a service to add, or one there is already. */
export type TOpenConnection = {
  service: TConnection;
  /** Which account, by its connection's id. */
  id?: string;
  /** For WhatsApp: the way was chosen. */
  way?: true;
};

/** One service: how to connect it, step by step, and its keys. */
export function ConnectionSheet({
  open,
  onOpen,
  onClose,
  ...connect
}: {
  open: TOpenConnection | null;
  /** Something else in the same sheet. */
  onOpen: (next: TOpenConnection) => void;
  onClose: () => void;
} & TConnect) {
  // Kept while the sheet slides out, so it does not go blank first.
  const [shown, setShown] = useState(open);
  if (open && open !== shown) setShown(open);
  const guide = shown ? CONNECTION_GUIDE[shown.service] : null;
  const { data: connections } = useConnections();
  const isChosen =
    shown?.way && !shown.id && connections?.canLink && isWhatsapp(shown);

  return (
    <Sheet open={open !== null} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        tall
        aria-describedby={undefined}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-lg"
      >
        <header className="flex h-12 shrink-0 items-center gap-1 border-b pr-12 pl-5 max-md:h-14">
          {isChosen ? (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Back to the two ways"
              className="-ml-1.5"
              onClick={() => onOpen({ service: "whatsapp" })}
            >
              <Icon
                icon="solar:alt-arrow-left-linear"
                className="size-4"
                aria-hidden
              />
            </Button>
          ) : null}
          <SheetTitle className="flex min-w-0 items-center gap-2 text-sm">
            {guide ? (
              <Icon icon={guide.logo} className="size-4 shrink-0" aria-hidden />
            ) : null}
            <span className="truncate">
              {(shown?.id &&
                shown.id !== shown.service &&
                connectionOf(connections, shown.id)?.name) ||
                guide?.label}
            </span>
          </SheetTitle>
        </header>
        <div className="custom-scrollbar flex-1 overflow-y-auto px-5 py-5">
          {shown ? (
            <Body
              key={`${shown.service} ${shown.id ?? ""}`}
              shown={shown}
              onOpen={onOpen}
              onClose={onClose}
              {...connect}
            />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

const isWhatsapp = ({ service }: TOpenConnection) =>
  service === "whatsapp" || service === "whatsapp-web";

function Body({
  shown,
  onOpen,
  onClose,
  ...connect
}: {
  shown: TOpenConnection;
  onOpen: (next: TOpenConnection) => void;
  onClose: () => void;
} & TConnect) {
  const { service, id } = shown;
  const may = useMay();
  // Meta comes by while this is open, and a seller comes back.
  const {
    data: connections,
    isError,
    refetch,
  } = useConnections({ live: true });
  const { data: onboarding } = useOnboarding({ live: true });
  const { data: channels } = useChannels();
  const [again, setAgain] = useState(false);

  if (!may("connections", "edit"))
    return (
      <p className="text-muted-foreground flex items-center gap-2 text-sm">
        <Icon
          icon="solar:lock-keyhole-minimalistic-linear"
          className="size-4 shrink-0"
          aria-hidden
        />
        Your role cannot see or change these keys.
      </p>
    );
  if (isError && !connections)
    return (
      <ErrorState
        title="Couldn't load the keys"
        onRetry={() => void refetch()}
      />
    );
  if (!connections || !onboarding)
    return (
      <div className="flex flex-col gap-5" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
    );
  const connection =
    connectionOf(connections, id ?? (hasAccounts(service) ? "" : service)) ??
    blank(service);
  // An account that is not in the list was taken out, here or in another tab.
  const isGone = id !== undefined && connection.id !== id;
  const limit = LIMITS[service];
  const channel = channels?.find(
    ({ externalChannelId }) =>
      connection.id === `${service}:${externalChannelId}`,
  );
  const linked = (made: string) => {
    setAgain(false);
    onOpen({ service: "whatsapp-web", id: made });
  };

  if (isWhatsapp(shown) && !id && !shown.way && connections.canLink)
    return <WhichWay onPick={(way) => onOpen({ service: way, way: true })} />;
  if (isGone)
    return (
      <p className="text-muted-foreground text-sm">
        This account is no longer connected.
      </p>
    );
  if (service === "whatsapp-web")
    return connection.on && !again ? (
      <LinkedNumber
        connection={connection}
        onLinkAgain={() => setAgain(true)}
        onGone={onClose}
      />
    ) : (
      <LinkNumber onLinked={linked} />
    );
  return (
    <div className="flex flex-col gap-6">
      {connections.canKeep ? null : (
        <p className="bg-destructive-soft text-destructive rounded-lg px-3 py-2 text-xs">
          This server can&apos;t lock a key away yet. Set{" "}
          <code className="font-mono">SECRETS_KEY</code> on it first.
        </p>
      )}
      {limit ? (
        <p className="bg-muted text-muted-foreground flex items-start gap-2 rounded-lg px-3 py-2 text-xs">
          <Icon
            icon="solar:info-circle-linear"
            className="mt-0.5 size-3.5 shrink-0"
            aria-hidden
          />
          {limit}
        </p>
      ) : null}
      {service === "whatsapp" && channel ? (
        <WhoPicksUp channel={channel} />
      ) : null}
      {service === "whatsapp" || service === "instagram" ? (
        <MetaSteps
          id={service}
          connections={connections}
          connection={connection}
          onboarding={onboarding}
          onConnected={(made) => onOpen({ service, id: made })}
        />
      ) : service === "shopee" ||
        service === "tiktok" ||
        service === "tiktok-shop" ? (
        <MarketplaceSteps
          id={service}
          connection={connection}
          onboarding={onboarding}
          {...connect}
        />
      ) : (
        <ExtraSteps
          id={service}
          connection={connection}
          // One among several: what else it can do is on its own page.
          onConnected={
            hasAccounts(service)
              ? (made) => onOpen({ service, id: made })
              : undefined
          }
        />
      )}
    </div>
  );
}
