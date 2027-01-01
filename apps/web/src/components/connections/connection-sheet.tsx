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
import { inWords, t, tx } from "@/i18n";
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

/** The other site's words, in a sentence of ours. */
const theirs = (text: string) => <Said>{text}</Said>;
const to = (href: string) =>
  function Linked(text: string) {
    return <Out href={href}>{text}</Out>;
  };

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
        {tx(
          "No message can reach this server yet: it has no public address. <link>Give it a domain</link>, or <own>try it on your own computer</own>.",
          {
            link: (text) => (
              <Link
                href="/domain"
                className="font-medium underline underline-offset-4"
              >
                {text}
              </Link>
            ),
            own: (text) => (
              <a
                href={`${DOCS}/channels.md#trying-it-on-your-own-computer`}
                target="_blank"
                rel="noreferrer"
                className="font-medium underline underline-offset-4"
              >
                {text}
              </a>
            ),
          },
        )}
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
            <span className="sr-only">{t("Done")}</span>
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
  channel: "whatsapp" | "instagram" | "facebook";
  connections: TConnections;
  connection: TConnectionView;
  reachable: boolean;
}) {
  const { url, verifyToken } = connections.metaWebhook;
  if (!reachable) return <Unreachable />;
  const pasteAt =
    channel === "whatsapp"
      ? {
          where: t("WhatsApp, Configuration"),
          url: META_PAGES.whatsappWebhook(connection.values),
        }
      : channel === "facebook"
        ? {
            where: t("Use cases, Messenger, API Setup, Configure webhooks"),
            url: META_PAGES.cases(connection.values),
          }
        : {
            where: t("Instagram, API setup, Configure webhooks"),
            url: META_PAGES.instagramSetup(connection.values),
          };
  return (
    <>
      <Text>
        {connection.heard
          ? t("Meta delivers them to this address.")
          : connection.on
            ? tx("Paste both at Meta, save, then switch on <b>messages</b>.", {
                b: theirs,
              })
            : t("Filled in at Meta for you, once it has the keys.")}
      </Text>
      {url ? (
        <CopyValue label={t("Callback URL")} value={url} pasteAt={pasteAt} />
      ) : null}
      {verifyToken ? (
        <CopyValue
          label={t("Verify token")}
          value={verifyToken}
          pasteAt={pasteAt}
        />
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
  id: "whatsapp" | "instagram" | "facebook";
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
      <Step n={1} title={t("Make an app at Meta")} done={connection.on}>
        {connection.on ? null : id === "whatsapp" ? (
          <Text>
            {tx(
              "<app>Create an app</app> and choose <b>Connect with customers through WhatsApp</b>. Then <number>add your number</number>: one the WhatsApp app isn't using.",
              {
                app: to(META_PAGES.createApp),
                b: theirs,
                number: to(META_PAGES.numbers),
              },
            )}
          </Text>
        ) : id === "facebook" ? (
          <Text>
            {tx(
              "<app>Create an app</app> and choose <b>Engage with customers on Messenger from Meta</b>. Open <b>API Setup</b> and connect your Page.",
              { app: to(META_PAGES.createApp), b: theirs },
            )}
          </Text>
        ) : (
          <Text>
            {tx(
              "<app>Create an app</app>, add <b>Instagram</b>, open <b>API setup with Unified login</b> and <b>Create new configuration</b>. Your account has to be a professional one.",
              { app: to(META_PAGES.createApp), b: theirs },
            )}
          </Text>
        )}
      </Step>
      <Step
        n={2}
        title={t("Paste its keys")}
        done={connection.on && !connection.problem}
      >
        <ConnectionForm
          key={connection.id}
          connection={connection}
          like={others}
          onConnected={onConnected}
        />
      </Step>
      <Step n={3} title={t("Have messages sent here")} done={connection.heard}>
        <MetaWebhook
          channel={id}
          connections={connections}
          connection={connection}
          reachable={onboarding.reachable}
        />
      </Step>
      <Step n={4} title={t("Write to yourself")}>
        <Text>
          {id === "whatsapp"
            ? t("From your own phone.")
            : t("From another account.")}
        </Text>
        {id === "facebook" ? (
          <Text>
            {tx(
              "Until Meta has reviewed <b>pages_messaging</b>, only people with a role in your app get through.",
              { b: theirs },
            )}
          </Text>
        ) : null}
        <Text>
          {tx(
            hasPolicy
              ? t(
                  "Nothing? <b>Publish</b> the app at Meta. It asks for a privacy policy: <policy>yours is here</policy>.",
                )
              : t(
                  "Nothing? <b>Publish</b> the app at Meta. It asks for a privacy policy: <policy>make yours here</policy>.",
                ),
            {
              b: theirs,
              policy: (text) => (
                <Link
                  href={hasPolicy ? "/privacy-policy" : "/appearance"}
                  target={hasPolicy ? "_blank" : undefined}
                  className="text-foreground font-medium underline underline-offset-4"
                >
                  {text}
                </Link>
              ),
            },
          )}
        </Text>
      </Step>
    </Steps>
  );
}

// --- Marketplaces -------------------------------------------------------------

const MARKETPLACE_APP = inWords(
  () =>
    ({
      tiktok: {
        href: "https://business-api.tiktok.com/portal/apps",
        site: "TikTok for Business",
        kind: t("an app with TikTok Accounts and Business Messaging"),
        signIn: t("Sign in with your account"),
        another: t("Add another account"),
      },
      shopee: {
        href: "https://open.shopee.com",
        site: "Shopee Open Platform",
        kind: t("a “Seller In House System” app with the Chat API approved"),
        signIn: t("Sign in as the seller"),
        another: t("Add another shop"),
      },
      "tiktok-shop": {
        href: "https://partner.tiktokshop.com",
        site: "TikTok Shop Partner Center",
        kind: t("an app with the customer service scope"),
        signIn: t("Sign in as the seller"),
        another: t("Add another shop"),
      },
    }) as const,
);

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
  const app = MARKETPLACE_APP()[id];
  const signedIn = channels?.some(
    ({ type, connected }) => connected && type === platform,
  );
  return (
    <Steps>
      <Step n={1} title={t("Make your own app")} done={connection.on}>
        {connection.on ? null : (
          <Text>
            {tx("On {site}, create {kind}. Their approval can take a while.", {
              site: <Out href={app.href}>{app.site}</Out>,
              kind: app.kind,
            })}
          </Text>
        )}
      </Step>
      <Step n={2} title={t("Paste its keys")} done={connection.on}>
        <ConnectionForm connection={connection} />
      </Step>
      <Step
        n={3}
        title={t("Tell the app where {name} is", { name })}
        done={signedIn}
      >
        {onboarding.reachable ? null : <Unreachable />}
        {info?.redirectUrl ? (
          <CopyValue
            label={t("Redirect URL")}
            value={info.redirectUrl}
            pasteAt={PASTE_AT()[id].redirect}
          />
        ) : null}
        {info?.webhookUrl && PASTE_AT()[id].webhook ? (
          <CopyValue
            label={t("Webhook URL")}
            value={info.webhookUrl}
            pasteAt={PASTE_AT()[id].webhook}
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
            {signedIn ? app.another : t("Sign in")}
          </Button>
        ) : (
          <Text>{t("Once it has its keys.")}</Text>
        )}
      </Step>
    </Steps>
  );
}

// --- Everything else --------------------------------------------------------

function StorageCors() {
  const rule = JSON.stringify(
    [
      {
        AllowedOrigins: [window.location.origin],
        AllowedMethods: ["PUT"],
        AllowedHeaders: ["Content-Type"],
      },
    ],
    null,
    2,
  );
  return (
    <>
      <Text>
        {tx(
          "In the bucket's settings, paste this as its <b>CORS</b> policy. Without it, browsers refuse to upload.",
          { b: theirs },
        )}
      </Text>
      <CopyBlock label={t("the CORS policy")} value={rule} />
    </>
  );
}

function ExtraSteps({
  id,
  connection,
  onConnected,
}: {
  id: "store" | "storage" | "email" | "mailbox" | "discord" | "threads";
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
            {t("Newsletters and notifications")}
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
        <Step n={1} title={t("Paste the token of a bot")} done={connection.on}>
          {form}
        </Step>
        <Step n={2} title={t("Add it to your server")}>
          {connection.inviteUrl ? (
            <div className="flex flex-col gap-3">
              <Button asChild variant="outline" size="sm" className="w-fit">
                <a href={connection.inviteUrl} target="_blank" rel="noreferrer">
                  <Icon icon={PLATFORM_META.DISCORD.logo} aria-hidden />
                  {t("Choose a server")}
                </a>
              </Button>
              {channel ? (
                <TakesSwitch
                  channel={channel}
                  takes="groups"
                  icon="solar:hashtag-linear"
                >
                  {t("Channels of the server")}
                </TakesSwitch>
              ) : null}
            </div>
          ) : (
            <Text>
              {t("Its members can write to it then, and you see its channels.")}
            </Text>
          )}
        </Step>
      </Steps>
    );
  }
  if (id === "threads")
    return (
      <Steps>
        <Step n={1} title={t("Make an app at Meta")} done={connection.on}>
          {connection.on ? null : (
            <Text>
              {tx(
                "<app>Create an app</app> and choose <b>Access the Threads API</b>. Add your profile under <b>App roles</b> as a <b>Threads Tester</b>, and say yes in Threads under <b>Website permissions</b>.",
                { app: to(META_PAGES.createApp), b: theirs },
              )}
            </Text>
          )}
        </Step>
        <Step
          n={2}
          title={t("Paste its token")}
          done={connection.on && !connection.problem}
        >
          {form}
        </Step>
        <Step n={3} title={t("Reply to a post of yours")}>
          <Text>{t("From another profile. It is here within a minute.")}</Text>
        </Step>
      </Steps>
    );
  if (id === "storage")
    return (
      <Steps>
        <Step
          n={1}
          title={t("Make a bucket and paste its keys")}
          done={connection.on}
        >
          {form}
        </Step>
        <Step n={2} title={t("Let browsers upload to it")}>
          <StorageCors />
        </Step>
      </Steps>
    );
  if (id === "store")
    return (
      <Steps>
        <Step n={1} title={t("Have your store answer")} done={connection.on}>
          {connection.on ? null : (
            <Text>
              {tx(
                "Whoever built it adds two addresses: <guide>send them this</guide>.",
                {
                  guide: to(`${DOCS}/store-connection.md`),
                },
              )}
            </Text>
          )}
        </Step>
        <Step n={2} title={t("Paste where, and its key")} done={connection.on}>
          {form}
        </Step>
      </Steps>
    );
  return (
    <div className="flex flex-col gap-4 text-sm">
      {form}
      <p className="text-subtle-foreground text-xs">
        {t("Connecting sends a test to {email}.", { email: user.email })}
      </p>
    </div>
  );
}

const LIMITS = inWords((): Partial<Record<TConnection, string>> => ({
  shopee: t(
    "Replies go through Seller Centre, and Shopee allows no AI replies.",
  ),
}));

// --- WhatsApp, either way -------------------------------------------------------

const WAYS = inWords(
  () =>
    [
      {
        service: "whatsapp-web",
        icon: "logos:whatsapp-icon",
        title: t("Scan a QR code"),
        about: t("Takes a minute. Not WhatsApp's official way."),
      },
      {
        service: "whatsapp",
        icon: "brand:whatsapp-meta",
        title: t("Through Meta"),
        about: t("The official way. Takes an hour or so."),
      },
    ] as const,
);

function WhichWay({ onPick }: { onPick: (service: TConnection) => void }) {
  return (
    <ul className="flex flex-col gap-2">
      {WAYS().map(({ service, icon, title, about }) => (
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
  const guide = shown ? CONNECTION_GUIDE()[shown.service] : null;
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
              aria-label={t("Back to the two ways")}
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
        {t("Your role cannot see or change these keys.")}
      </p>
    );
  if (isError && !connections)
    return (
      <ErrorState
        title={t("Couldn't load the keys")}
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
  const limit = LIMITS()[service];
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
        {t("This account is no longer connected.")}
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
          {tx(
            "This server can't lock a key away yet. Set <code>SECRETS_KEY</code> on it first.",
            { code: (text) => <code className="font-mono">{text}</code> },
          )}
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
      {service === "whatsapp" ||
      service === "instagram" ||
      service === "facebook" ? (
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
