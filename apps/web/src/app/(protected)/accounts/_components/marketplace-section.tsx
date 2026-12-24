"use client";

import { useState } from "react";
import { Icon } from "@iconify/react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { inboxKeys } from "@/services/inbox/cache";
import { cn } from "@/utils/classname";
import {
  type MarketplacePlatform,
  type MarketplaceStatus,
  useStartMarketplaceAuthorize,
  useSyncMarketplaceShop,
} from "../_api";
import { AccountCard } from "./account-card";
import {
  PLATFORM,
  errorText,
  type Account,
  type Health,
} from "./account-shared";

/** Starts the marketplace's consent flow: the API hands back the URL, the browser goes there. */
export function useMarketplaceConnect() {
  const { mutateAsync, isPending, variables } = useStartMarketplaceAuthorize();
  const connect = async (platform: MarketplacePlatform) => {
    try {
      const { authorizationUrl } = await mutateAsync(platform);
      window.location.assign(authorizationUrl);
    } catch (err) {
      toast.error(
        `Couldn't start the ${PLATFORM[platform].label} sign-in. ${errorText(err)}`,
      );
    }
  };
  return { connect, pendingPlatform: isPending ? variables : undefined };
}

function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-muted-foreground text-xs">{label}</span>
      <div className="flex min-w-0 items-center gap-1.5">
        <code
          className="bg-muted/40 min-w-0 flex-1 truncate rounded-md border px-2 py-1 font-mono text-xs"
          title={value}
        >
          {value}
        </code>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Copy ${label.toLowerCase()}`}
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          <Icon
            icon={copied ? "lucide:check" : "lucide:copy"}
            className="size-3.5"
            aria-hidden
          />
        </Button>
      </div>
    </div>
  );
}

/** What the marketplace's app console has to be told: where to send sellers back and events to. */
function SetupValues({
  info,
}: {
  info: MarketplaceStatus[MarketplacePlatform];
}) {
  if (!info.redirectUrl && !info.webhookUrl) return null;
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {info.redirectUrl ? (
        <CopyValue label="Redirect URL" value={info.redirectUrl} />
      ) : null}
      {info.webhookUrl ? (
        <CopyValue label="Push / webhook URL" value={info.webhookUrl} />
      ) : null}
    </div>
  );
}

/** What Palaloe can't do on this marketplace yet, said up front rather than at the first failed reply. */
function Limits({
  label,
  info,
}: {
  label: string;
  info: MarketplaceStatus[MarketplacePlatform];
}) {
  const notes: string[] = [];
  if (!info.replies) {
    notes.push(
      `Buyer chats arrive here, but replies from Palaloe aren't available yet: answer them in ${label} Seller Centre for now.`,
    );
  }
  if (!info.aiReplies)
    notes.push(
      `${label} doesn't allow chatbot replies, so AI auto-reply stays off for these shops.`,
    );
  if (notes.length === 0) return null;
  return (
    <div className="bg-muted/40 text-muted-foreground flex items-start gap-2 rounded-lg border px-3 py-2 text-xs">
      <Icon
        icon="lucide:info"
        className="mt-0.5 size-3.5 shrink-0"
        aria-hidden
      />
      <div className="flex flex-col gap-0.5">
        {notes.map((note) => (
          <span key={note}>{note}</span>
        ))}
      </div>
    </div>
  );
}

type Props = {
  platform: MarketplacePlatform;
  status: MarketplaceStatus | undefined;
  items: { account: Account; health: Health }[];
  now: number;
  onDisconnect: (account: Account, returnFocus: HTMLElement | null) => void;
  connect: (platform: MarketplacePlatform) => void;
  connecting: boolean;
};

export function MarketplaceSection({
  platform,
  status,
  items,
  now,
  onDisconnect,
  connect,
  connecting,
}: Props) {
  const queryClient = useQueryClient();
  const {
    mutateAsync: sync,
    isPending: syncing,
    variables: syncingId,
  } = useSyncMarketplaceShop();
  const p = PLATFORM[platform];
  const info = status?.[platform];
  const configured = info?.configured ?? false;

  const runSync = async (account: Account) => {
    try {
      const result = await sync(account.id);
      await queryClient.invalidateQueries({ queryKey: ["channels"] });
      await queryClient.invalidateQueries({ queryKey: inboxKeys.all });
      toast.success(
        result.messages > 0
          ? `${result.messages} new ${result.messages === 1 ? "message" : "messages"} from ${account.name}`
          : `${account.name} is up to date`,
      );
    } catch (err) {
      toast.error(`Couldn't sync ${account.name}. ${errorText(err)}`);
    }
  };

  const connectButton = (variant: "default" | "outline") => (
    <Button
      variant={variant}
      size="sm"
      onClick={() => connect(platform)}
      disabled={!configured || connecting}
    >
      <Icon
        icon={connecting ? "lucide:loader-2" : p.logo}
        className={cn("size-4", connecting && "animate-spin")}
        aria-hidden
      />
      {connecting ? "Opening…" : `Connect ${p.label}`}
    </Button>
  );

  return (
    <section className="flex flex-col gap-3" aria-label={p.label}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon icon={p.logo} className="size-4" aria-hidden />
          <h2 className="text-base font-semibold tracking-tight">{p.label}</h2>
          <span className="text-muted-foreground text-sm tabular-nums">
            · {items.length} {items.length === 1 ? p.noun : `${p.noun}s`}
          </span>
          {info?.sandbox ? (
            <span className="bg-warning/10 text-warning rounded-md px-1.5 py-0.5 text-xs font-medium">
              Sandbox
            </span>
          ) : null}
        </div>
        {items.length > 0 && configured ? connectButton("outline") : null}
      </div>

      {info ? <Limits label={p.label} info={info} /> : null}

      {!configured ? (
        <div className="bg-card flex flex-col gap-3 rounded-xl border border-dashed px-5 py-4">
          <div className="flex items-start gap-3">
            <Icon
              icon="lucide:key-round"
              className="text-muted-foreground mt-0.5 size-4 shrink-0"
              aria-hidden
            />
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-sm font-semibold">
                Waiting for {p.label} API credentials
              </span>
              <span className="text-muted-foreground text-xs">
                Once the app&apos;s credentials are set on the server, shops can
                be connected here.
                {info?.missing.length ? (
                  <>
                    {" "}
                    Missing:{" "}
                    {info.missing.map((name, i) => (
                      <span key={name}>
                        {i > 0 ? ", " : null}
                        <code className="font-mono">{name}</code>
                      </span>
                    ))}
                    .
                  </>
                ) : null}
              </span>
            </div>
          </div>
          {info ? <SetupValues info={info} /> : null}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-card flex flex-col gap-4 rounded-xl border px-5 py-4 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-semibold">
                No {p.label} shops connected
              </span>
              <span className="text-muted-foreground text-xs">
                The seller signs in on {p.label} and approves the app. Buyer
                chats then arrive in the {p.label} inbox.
              </span>
            </div>
            {connectButton("default")}
          </div>
          {info ? <SetupValues info={info} /> : null}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {items.map(({ account, health }) => (
            <AccountCard
              key={account.id}
              account={account}
              health={health}
              now={now}
              shop={{
                onReconnect: () => connect(platform),
                onDisconnect,
                onSync: runSync,
                syncing: syncing && syncingId === account.id,
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}
