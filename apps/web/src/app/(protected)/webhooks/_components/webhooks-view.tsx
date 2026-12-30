"use client";

import type { TWebhook } from "@palaloe/contracts";
import Link from "next/link";
import { useState } from "react";
import { AddButton } from "@/components/add-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CopyBlock } from "@/components/copy";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { OutLink } from "@/components/out-link";
import { Page, Section } from "@/components/page";
import { DOCS, placeOf } from "@/components/service";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { t, tn } from "@/i18n";
import {
  useChangeSigningKey,
  useSigningKey,
  useWebhookActions,
  useWebhooks,
} from "@/services/developers";
import { cn } from "@/utils/classname";

/** Who is told what happens here, and what proves that it is us. */
export function WebhooksView() {
  const { data, isError, refetch } = useWebhooks();
  return (
    <Page
      narrow
      actions={
        data?.length ? (
          <AddButton href="/webhooks/new">{t("New webhook")}</AddButton>
        ) : null
      }
    >
      <Section
        id="webhooks"
        title={t("Sent to")}
        action={
          <OutLink href={`${DOCS}/custom-logic.md#webhooks`}>
            {t("Guide")}
          </OutLink>
        }
      >
        {isError && !data ? (
          <ErrorState
            title={t("Couldn't load them")}
            onRetry={() => void refetch()}
          />
        ) : !data ? (
          <Skeleton className="h-12 w-full" />
        ) : data.length === 0 ? (
          <Button asChild variant="outline" size="sm" className="w-fit">
            <Link href="/webhooks/new">
              <Icon icon="solar:add-linear" aria-hidden />
              {t("New webhook")}
            </Link>
          </Button>
        ) : (
          <ul className="-my-1.5 flex flex-col">
            {data.map((one) => (
              <Row key={one.id} webhook={one} />
            ))}
          </ul>
        )}
      </Section>
      <Signing />
    </Page>
  );
}

function Row({ webhook }: { webhook: TWebhook }) {
  const { turn } = useWebhookActions();
  const { id, url, events, isOn, problem } = webhook;
  return (
    <li className="flex min-h-14 items-center gap-3 py-1.5">
      <Link
        href={`/webhooks/${id}`}
        className={cn(
          "focus-visible:ring-ring/50 flex min-w-0 flex-1 flex-col rounded-lg focus-visible:ring-2 focus-visible:outline-none",
          !isOn && "opacity-50",
        )}
      >
        <span className="truncate text-sm font-medium">{placeOf(url)}</span>
        {problem ? (
          <span
            className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs"
            title={problem}
          >
            <StatusGlyph shape="failed" className="size-3.5" />
            <span className="truncate">{problem}</span>
          </span>
        ) : (
          <span className="text-subtle-foreground truncate text-xs">
            {events.length === 1
              ? events[0]
              : tn(events.length, "{n} event", "{n} events")}
          </span>
        )}
      </Link>
      <Switch
        aria-label={placeOf(url)}
        checked={isOn}
        onCheckedChange={(next) => turn.mutate({ id, isOn: next })}
      />
      <Icon
        icon="solar:alt-arrow-right-linear"
        className="text-subtle-foreground size-4 shrink-0"
        aria-hidden
      />
    </li>
  );
}

/** Seen when someone asks for it, and gone again with the page. */
function Signing() {
  const show = useSigningKey();
  const change = useChangeSigningKey();
  const [isAsking, setIsAsking] = useState(false);
  const key = change.data?.key ?? show.data?.key;
  return (
    <Section id="signing" title={t("Signing key")}>
      {key ? (
        <div className="flex flex-col gap-2">
          <CopyBlock label={t("signing key")} value={key} />
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground -ml-2 w-fit"
            onClick={() => setIsAsking(true)}
          >
            {t("Make a new one")}
          </Button>
        </div>
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          isLoading={show.isPending}
          onClick={() => show.mutate()}
        >
          {t("Show")}
        </Button>
      )}
      <ConfirmDialog
        open={isAsking}
        onOpenChange={setIsAsking}
        title={t("Make a new signing key?")}
        description={t(
          "Whatever checks the old one refuses webhooks, tools and the reply check until it has the new one.",
        )}
        confirmLabel={t("Make a new one")}
        confirmVariant="destructive"
        isConfirming={change.isPending}
        onConfirm={() =>
          change.mutate(undefined, { onSettled: () => setIsAsking(false) })
        }
      />
    </Section>
  );
}
