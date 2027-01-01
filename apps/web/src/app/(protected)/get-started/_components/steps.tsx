"use client";

import {
  type TCrmChannel,
  type TOnboarding,
  connectionBehind,
  formatWhatsappNumber,
  isViaPhone,
} from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import Link from "next/link";
import {
  AddChannelButton,
  useAddChannel,
} from "@/components/onboarding/add-channel";
import { Unreachable } from "@/components/connections/connection-sheet";
import { Status, StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import { PLATFORM_META, type TPlatform } from "@/constants/platforms";
import { t, tx } from "@/i18n";
import { useChannels } from "@/services/channels";
import { ownAddress } from "@/utils/own-address";

const Text = ({ children }: { children: React.ReactNode }) => (
  <p className="text-muted-foreground text-sm">{children}</p>
);

// --- 1. A channel -----------------------------------------------------------

export function ChannelStep() {
  // It appears here once its keys are pasted, or the seller said yes.
  const { data = [] } = useChannels({ live: true });
  const accounts = data.filter((account) => account.connected);
  return (
    <div className="flex flex-col items-start gap-3">
      {accounts.length > 0 ? (
        <ul className="w-full">
          {accounts.map(({ id, name, type }) => (
            <li
              key={id}
              className="flex h-10 items-center gap-3 border-b text-sm"
            >
              <Icon
                icon={PLATFORM_META[type as TPlatform].logo}
                className="size-4 shrink-0"
                aria-label={PLATFORM_META[type as TPlatform].label}
              />
              <span className="min-w-0 flex-1 truncate font-medium">
                {name}
              </span>
              <Status shape="done">{t("Connected")}</Status>
            </li>
          ))}
        </ul>
      ) : null}
      <AddChannelButton variant={accounts.length > 0 ? "outline" : "default"} />
    </div>
  );
}

// --- 2. A message -----------------------------------------------------------

export function MessageStep({ data }: { data: TOnboarding }) {
  const { data: accounts = [] } = useChannels();
  const setUp = useAddChannel((state) => state.setUp);
  if (data.steps.message) {
    return (
      <Button asChild size="sm">
        <Link href="/inbox">{t("Open the inbox")}</Link>
      </Button>
    );
  }
  if (!data.steps.channel) {
    return <Text>{t("Add a channel first.")}</Text>;
  }

  const connected = accounts.filter((account) => account.connected);
  const onMeta = connected.find(
    (account) =>
      connectionBehind(account) &&
      !isViaPhone(account) &&
      !REACHES_OUT.includes(account.type),
  );
  const isWaitingForMeta = connected.some(
    (account) => !isViaPhone(account) && !REACHES_OUT.includes(account.type),
  );
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="flex items-center gap-2 text-sm font-medium">
        <span className="relative flex size-2" aria-hidden>
          <span className="bg-success absolute inline-flex size-full rounded-full opacity-60 motion-safe:animate-ping" />
          <span className="bg-success relative inline-flex size-2 rounded-full" />
        </span>
        {t("Listening for the first message")}
      </p>
      <ul className="flex flex-col gap-2">
        {connected.map((account) => (
          <WriteTo key={account.id} account={account} />
        ))}
      </ul>
      {!data.reachable && isWaitingForMeta ? (
        <Unreachable />
      ) : onMeta ? (
        <button
          type="button"
          onClick={() => {
            const behind = connectionBehind(onMeta);
            if (behind) setUp(behind.service, behind.id);
          }}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 w-fit rounded-sm text-xs font-medium underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
        >
          {t("Nothing arrives?")}
        </button>
      ) : null}
    </div>
  );
}

/** Like a number linked by its QR code, these ask for what is new themselves. */
const REACHES_OUT: readonly string[] = ["DISCORD", "THREADS", "EMAIL"];

/** Your own address, opened in the app a customer would use. */
function WriteTo({ account }: { account: TCrmChannel }) {
  const address = ownAddress(account);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <span className="text-muted-foreground min-w-0 flex-1 basis-60">
        {account.type === "WHATSAPP" ? (
          <>
            {tx("Write to {number} from your phone", {
              number: (
                <span className="text-foreground font-medium tabular-nums">
                  {account.phone
                    ? formatWhatsappNumber(account.phone)
                    : t("your number")}
                </span>
              ),
            })}
          </>
        ) : account.type === "THREADS" ? (
          <>
            {tx("Reply to a post of {name} from another profile", {
              name: (
                <span className="text-foreground font-medium">
                  {account.name}
                </span>
              ),
            })}
          </>
        ) : account.type === "INSTAGRAM" || account.type === "FACEBOOK" ? (
          <>
            {tx("Send a DM to {name}", {
              name: (
                <span className="text-foreground font-medium">
                  {account.name}
                </span>
              ),
            })}
          </>
        ) : account.type === "DISCORD" ? (
          <>
            {tx("Send a message to {name}, once it is in your server", {
              name: (
                <span className="text-foreground font-medium">
                  {account.name}
                </span>
              ),
            })}
          </>
        ) : account.type === "EMAIL" ? (
          <>
            {tx("Write to {address} from another address", {
              address: (
                <span className="text-foreground font-medium">
                  {account.externalChannelId}
                </span>
              ),
            })}
          </>
        ) : (
          <>
            {tx("Chat with {name} as a buyer", {
              name: (
                <span className="text-foreground font-medium">
                  {account.name}
                </span>
              ),
            })}
          </>
        )}
      </span>
      {address ? (
        <Button asChild variant="outline" size="xs">
          <a href={address} target="_blank" rel="noreferrer">
            <Icon
              icon={PLATFORM_META[account.type as TPlatform].logo}
              aria-hidden
            />
            {account.type === "EMAIL"
              ? t("Write")
              : t("Open {name}", {
                  name: PLATFORM_META[account.type as TPlatform].label,
                })}
          </a>
        </Button>
      ) : null}
    </li>
  );
}

// --- 3. The AI --------------------------------------------------------------

export function AiStep({ data }: { data: TOnboarding }) {
  const { key, knowledge, answering } = data.ai;
  return (
    <div className="flex flex-col gap-2">
      <ul className="rounded-lg border">
        <Part
          done={key}
          title={t("A provider and a model")}
          action={
            <Button asChild variant="outline" size="xs">
              <Link href="/ai-models">{key ? t("Change") : t("Connect")}</Link>
            </Button>
          }
        />
        <Part
          done={knowledge}
          title={t("Your answers")}
          action={
            <Button asChild variant="outline" size="xs">
              <Link href="/knowledgebase/faqs">
                {knowledge ? t("Add more") : t("Add an FAQ")}
              </Link>
            </Button>
          }
        />
        <Part
          done={key && answering}
          title={t("Switched on for a channel")}
          action={
            data.steps.channel ? (
              <Button asChild variant="outline" size="xs">
                <Link href="/ai-chats">{t("Choose")}</Link>
              </Button>
            ) : null
          }
        />
      </ul>
      <p className="text-subtle-foreground text-xs">
        {t("What customers write is then sent to that provider.")}
      </p>
    </div>
  );
}

function Part({
  done,
  title,
  action,
}: {
  done: boolean;
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <li className="border-b px-3 last:border-b-0">
      <div className="flex h-11 items-center gap-3 text-sm">
        <StatusGlyph shape={done ? "done" : "draft"} />
        <span className="min-w-0 flex-1 font-medium">
          {title}
          {done ? <span className="sr-only">, {t("done")}</span> : null}
        </span>
        {action}
      </div>
    </li>
  );
}

// --- 4. The team ------------------------------------------------------------

export function TeamStep({ done }: { done: boolean }) {
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={done ? "/team" : "/team?add=true"}>
        {done ? t("See the team") : t("Add someone")}
      </Link>
    </Button>
  );
}
