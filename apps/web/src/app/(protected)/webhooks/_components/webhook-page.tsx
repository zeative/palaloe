"use client";

import type {
  TDelivery,
  TDeliveryState,
  TWebhook,
  TWebhookEvent,
} from "@palaloe/contracts";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CopyBlock } from "@/components/copy";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { RowMenu } from "@/components/list";
import { Page, Section } from "@/components/page";
import { SaveBar } from "@/components/save-bar";
import { ServiceFields, type TTypedKey, placeOf } from "@/components/service";
import { StatusGlyph, type TStatusShape } from "@/components/status";
import { Time } from "@/components/time";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { inWords, said, t, tx } from "@/i18n";
import {
  useDeliveries,
  useDeliveryActions,
  useWebhookActions,
  useWebhooks,
} from "@/services/developers";

const BACK = inWords(() => ({ href: "/webhooks", label: t("Webhooks") }));

const EVENTS = inWords(
  (): { name: string; events: [TWebhookEvent, string][] }[] => [
    {
      name: t("Contacts"),
      events: [
        ["contact.created", t("Added")],
        ["contact.updated", t("Changed")],
        ["contact.deleted", t("Deleted")],
      ],
    },
    {
      name: t("Chats"),
      events: [
        ["message.received", t("A customer wrote")],
        ["message.sent", t("We answered")],
        ["message.failed", t("Not delivered")],
        ["chat.updated", t("Handed on or ended")],
        ["call.ended", t("A call is over")],
      ],
    },
    {
      name: t("Deals"),
      events: [
        ["deal.created", t("Added")],
        ["deal.updated", t("Changed")],
        ["deal.won", t("Won")],
        ["deal.lost", t("Lost")],
        ["deal.deleted", t("Deleted")],
      ],
    },
    {
      name: t("Tasks"),
      events: [
        ["task.created", t("Added")],
        ["task.done", t("Done")],
      ],
    },
  ],
);

/** One of them: where it goes, what it is told, and what became of it. */
export function WebhookPage({ id }: { id: string | null }) {
  const { data, isError, refetch } = useWebhooks();
  const webhook = id ? data?.find((one) => one.id === id) : null;
  if (id && !webhook)
    return (
      <Page title={t("Webhook")} back={BACK()} narrow>
        {isError || data ? (
          <ErrorState
            title={data ? t("This webhook is gone") : t("Couldn't load it")}
            onRetry={() => void refetch()}
          />
        ) : (
          <div className="flex flex-col gap-3 px-(--gutter) pt-6" aria-busy>
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        )}
      </Page>
    );
  return <WebhookForm key={id ?? "new"} webhook={webhook ?? null} />;
}

function WebhookForm({ webhook }: { webhook: TWebhook | null }) {
  const router = useRouter();
  const { save, remove } = useWebhookActions();
  const [url, setUrl] = useState(webhook?.url ?? "");
  const [key, setKey] = useState<TTypedKey>(undefined);
  const [events, setEvents] = useState<TWebhookEvent[]>(webhook?.events ?? []);
  const [isAsking, setIsAsking] = useState(false);
  const isDirty =
    url.trim() !== (webhook?.url ?? "") ||
    (key !== undefined && !(key === null && !webhook?.hasKey)) ||
    events.toSorted().join() !== (webhook?.events ?? []).toSorted().join();
  const reset = (saved: TWebhook | null) => {
    setUrl(saved?.url ?? "");
    setKey(undefined);
    setEvents(saved?.events ?? []);
    save.reset();
  };
  const errors = save.error?.errors ?? [];

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    save.mutate(
      {
        id: webhook?.id,
        webhook: {
          url: url.trim(),
          ...(key === undefined ? {} : { key }),
          events,
          isOn: webhook?.isOn ?? true,
        },
      },
      {
        onSuccess: (saved) => {
          if (!webhook) return router.replace(`/webhooks/${saved.id}`);
          reset(saved);
          toast.success(t("Saved"));
        },
        onError: (error) => {
          if (!error.errors.some(({ field }) => field === "url"))
            toast.error(error.message);
        },
      },
    );
  };

  return (
    <form onSubmit={onSubmit} noValidate className="contents">
      <Page
        narrow
        back={BACK()}
        title={webhook ? placeOf(webhook.url) : t("New webhook")}
        actions={
          webhook ? (
            <RowMenu label={t("More actions")}>
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => setIsAsking(true)}
              >
                <Icon
                  icon="solar:trash-bin-minimalistic-linear"
                  className="size-4"
                  aria-hidden
                />
                {t("Delete")}
              </DropdownMenuItem>
            </RowMenu>
          ) : (
            <Button
              type="submit"
              size="sm"
              isLoading={save.isPending}
              disabled={!url.trim() || events.length === 0}
            >
              {t("Create")}
            </Button>
          )
        }
      >
        <Section title={t("Where")} bodyClassName="gap-4">
          <ServiceFields
            id="webhook"
            url={url}
            onUrl={setUrl}
            typedKey={key}
            onKey={setKey}
            hasKey={webhook?.hasKey ?? false}
            errors={errors}
            autoFocus={!webhook}
          />
        </Section>
        {webhook ? <Deliveries webhook={webhook} /> : null}
        {EVENTS().map((group) => (
          <Section key={group.name} title={group.name}>
            <ul className="-my-1 flex flex-col">
              {group.events.map(([event, label]) => (
                <li key={event}>
                  <label className="touch:min-h-11 flex min-h-8 cursor-pointer items-center gap-2.5 text-sm">
                    <Checkbox
                      checked={events.includes(event)}
                      onChange={({ target }) =>
                        setEvents((now) =>
                          target.checked
                            ? [...now, event]
                            : now.filter((one) => one !== event),
                        )
                      }
                    />
                    <span className="flex-1">{label}</span>
                    <code className="text-subtle-foreground font-mono text-xs">
                      {event}
                    </code>
                  </label>
                </li>
              ))}
            </ul>
          </Section>
        ))}
        {webhook ? (
          <SaveBar
            show={isDirty && events.length > 0 && url.trim() !== ""}
            saving={save.isPending}
            onDiscard={() => reset(webhook)}
          />
        ) : null}
      </Page>
      <ConfirmDialog
        open={isAsking}
        onOpenChange={setIsAsking}
        title={t("Delete this webhook?")}
        confirmLabel={t("Delete")}
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={() => {
          if (!webhook) return;
          remove.mutate(webhook.id, {
            onSuccess: () => router.push("/webhooks"),
          });
        }}
      />
    </form>
  );
}

const SHAPE: Record<TDeliveryState, TStatusShape> = {
  waiting: "waiting",
  done: "done",
  failed: "failed",
};

/** What was sent lately, and what became of it. */
function Deliveries({ webhook }: { webhook: TWebhook }) {
  const { data } = useDeliveries(webhook.id);
  const { test } = useDeliveryActions(webhook.id);
  return (
    <Section
      title={t("Sent")}
      action={
        <Button
          type="button"
          variant="outline"
          size="xs"
          isLoading={test.isPending}
          onClick={() => test.mutate()}
        >
          {t("Send a test")}
        </Button>
      }
    >
      {!data ? (
        <Skeleton className="h-10 w-full" />
      ) : data.length === 0 ? (
        <span className="text-subtle-foreground text-sm">
          {t("Nothing yet")}
        </span>
      ) : (
        <ul className="-my-1.5 flex flex-col">
          {data.map((one) => (
            <Delivery key={one.id} one={one} webhookId={webhook.id} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function Delivery({ one, webhookId }: { one: TDelivery; webhookId: string }) {
  const { again } = useDeliveryActions(webhookId);
  const { id, event, at, state, status, problem, nextAt, body } = one;
  return (
    <Collapsible asChild>
      <li className="border-b last:border-b-0">
        <CollapsibleTrigger className="focus-visible:ring-ring/50 touch:min-h-12 flex min-h-10 w-full items-center gap-2.5 rounded text-left text-sm focus-visible:ring-2 focus-visible:outline-none">
          <StatusGlyph shape={SHAPE[state]} />
          <code className="shrink-0 font-mono text-xs">{event}</code>
          <span
            className="text-subtle-foreground min-w-0 flex-1 truncate text-xs"
            title={problem ? said(problem) : undefined}
          >
            {problem ? said(problem) : status}
          </span>
          <Time value={at} className="text-subtle-foreground text-xs" />
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-2 pb-3">
          <CopyBlock
            label={t("what was sent")}
            value={JSON.stringify(JSON.parse(body), null, 2)}
          />
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="xs"
              isLoading={again.isPending}
              onClick={() => again.mutate(id)}
            >
              {t("Send again")}
            </Button>
            {state === "waiting" && nextAt ? (
              <span className="text-subtle-foreground text-xs">
                {tx("Tried again {time}", {
                  time: <Time value={nextAt} as="datetime" />,
                })}
              </span>
            ) : null}
          </div>
        </CollapsibleContent>
      </li>
    </Collapsible>
  );
}
