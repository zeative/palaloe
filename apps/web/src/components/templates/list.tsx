"use client";

import { AccountTag } from "@/components/account-tag";
import { AddButton } from "@/components/add-button";
import { Icon } from "@/components/icon";
import Link from "next/link";
import { useMemo, useState } from "react";
import { SENDING, type TSendChannel } from "@/components/campaigns/shared";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Filters, FilterTabs, SearchField } from "@/components/filters";
import { RowMenu } from "@/components/list";
import {
  ConnectFirst,
  useHasAccount,
} from "@/components/onboarding/connect-first";
import { Page, RefreshFailed } from "@/components/page";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { t } from "@/i18n";
import { useGetTemplates } from "@/services/templates";
import { cn } from "@/utils/classname";
import { nf } from "@/utils/format";
import { useTemplateActions } from "./actions";
import { MessageBubble } from "./preview";
import {
  STATUS_ORDER,
  TEMPLATE_STATUS,
  canSubmit,
  canSync,
  goesToMeta,
  isEditable,
  statusOf,
  type Template,
  type TemplateStatus,
} from "./shared";

/** One message on the board, the way it lands on a customer's phone. */
function Pinned({
  template: template,
  channel,
  actions,
}: {
  template: Template;
  channel: TSendChannel;
  actions: ReturnType<typeof useTemplateActions>;
}) {
  const reviewed = goesToMeta(template);
  const href = `/${channel}/templates/${template.id}`;
  const name = template.displayName || template.name;
  const { label, shape, tone } = statusOf(template.status);
  const refused =
    template.status === "REJECTED" ? template.metaRejectionReason : null;
  return (
    <li className="group/row relative mb-9 break-inside-avoid">
      <div
        aria-hidden
        className="pointer-events-none transition-[translate] duration-(--duration-base) ease-(--ease-out) group-hover/row:-translate-y-0.5 motion-reduce:transition-none [&>*]:max-w-none"
      >
        <MessageBubble
          channel={channel}
          account={template.channel?.name}
          headerType={template.headerType}
          headerText={template.headerText}
          headerMediaUrl={template.headerMediaUrl}
          body={template.bodyText}
          footer={template.footerText}
          buttons={template.buttons}
        />
      </div>
      <div className="mt-2.5 flex h-7 items-center gap-2">
        {reviewed ? (
          <span title={label} className="shrink-0">
            <StatusGlyph shape={shape} tone={tone} />
            <span className="sr-only">{label}</span>
          </span>
        ) : null}
        <Link
          href={href}
          className="min-w-0 truncate text-sm font-medium after:absolute after:-inset-2 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[color-mix(in_srgb,var(--ring)_50%,transparent)]"
        >
          {name}
        </Link>
        <AccountTag accountId={template.channel?.id} />
        {template._count?.broadcasts ? (
          <span className="text-subtle-foreground shrink-0 text-xs tabular-nums">
            {nf.format(template._count.broadcasts)}×
          </span>
        ) : null}
        <span className="relative z-10 -mr-1.5 ml-auto flex items-center [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/row:opacity-100 [@media(hover:hover)]:group-hover/row:opacity-100">
          {canSubmit(template) ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => actions.askSubmit(template)}
            >
              {t("Submit")}
            </Button>
          ) : canSync(template) ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => actions.runSync(template.id)}
              isLoading={actions.syncingId === template.id}
            >
              {t("Check")}
            </Button>
          ) : null}
          <RowMenu label={t("More actions for {name}", { name })}>
            {isEditable(template) ? (
              <DropdownMenuItem asChild>
                <Link href={`${href}/edit`}>
                  <Icon
                    icon="solar:pen-linear"
                    className="size-4"
                    aria-hidden
                  />
                  {t("Edit")}
                </Link>
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem asChild>
                <Link href={href}>
                  <Icon
                    icon="solar:arrow-right-up-linear"
                    className="size-4"
                    aria-hidden
                  />
                  {t("Open")}
                </Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => actions.askDelete(template)}
            >
              <Icon
                icon="solar:trash-bin-minimalistic-linear"
                className="size-4"
                aria-hidden
              />
              {t("Delete")}
            </DropdownMenuItem>
          </RowMenu>
        </span>
      </div>
      {refused ? (
        <p className="text-destructive line-clamp-2 text-xs">{refused}</p>
      ) : null}
    </li>
  );
}

/** The messages one channel's campaigns are written from. */
export function TemplateList({ channel }: { channel: TSendChannel }) {
  const { type } = SENDING()[channel];
  const base = `/${channel}/templates`;
  const [status, setStatus] = useState<"ALL" | TemplateStatus>("ALL");
  const [search, setSearch] = useState("");
  const { data, isLoading, isError, isFetching, refetch } = useGetTemplates();
  const actions = useTemplateActions();
  const canSend = useHasAccount(channel);

  const templates = useMemo<Template[]>(() => {
    const list: Template[] = data?.content || (Array.isArray(data) ? data : []);
    return list.filter((template) => (template.channel?.type ?? type) === type);
  }, [data, type]);
  const reviewed = useMemo(() => templates.filter(goesToMeta), [templates]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter(
      (template) =>
        (status === "ALL" ||
          (goesToMeta(template) && template.status === status)) &&
        (!q ||
          [template.displayName, template.name, template.bodyText].some(
            (text) => text?.toLowerCase().includes(q),
          )),
    );
  }, [templates, status, search]);

  const create =
    canSend === false ? null : (
      <AddButton href={`${base}/create`}>{t("New template")}</AddButton>
    );

  if (isError && !data)
    return (
      <Page>
        <ErrorState
          title={t("Couldn't load templates")}
          onRetry={() => void refetch()}
        />
      </Page>
    );
  if (!isLoading && templates.length === 0)
    return (
      <Page actions={create}>
        {canSend === false ? (
          <ConnectFirst channel={channel} />
        ) : (
          <EmptyState
            icon={
              <Icon icon="solar:panels-top-left-bold-duotone" aria-hidden />
            }
            title={t("No templates yet")}
            action={{ label: t("New template"), href: `${base}/create` }}
          />
        )}
      </Page>
    );

  return (
    <Page
      count={isLoading ? undefined : templates.length}
      className="texture-dots bg-sidebar/35"
      busy={isFetching && !isLoading}
      actions={create}
      toolbar={
        <>
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder={t("Search templates")}
            label={t("Search templates")}
          />
          {reviewed.length > 0 ? (
            <Filters>
              <FilterTabs
                label={t("Status")}
                value={status}
                onChange={setStatus}
                options={[
                  { value: "ALL" as const, label: t("All") },
                  ...STATUS_ORDER()
                    .map((value) => ({
                      value,
                      label: TEMPLATE_STATUS()[value].label,
                      shape: TEMPLATE_STATUS()[value].shape,
                      tone: TEMPLATE_STATUS()[value].tone,
                      count: reviewed.filter(
                        (template) => template.status === value,
                      ).length,
                    }))
                    .filter(
                      ({ count, value }) => count > 0 || value === status,
                    ),
                ]}
              />
            </Filters>
          ) : null}
        </>
      }
    >
      {isError ? (
        <RefreshFailed
          what={t("the templates")}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}
      {!isLoading && visible.length === 0 ? (
        <EmptyState
          icon={
            <Icon
              icon="solar:minimalistic-magnifier-x-bold-duotone"
              aria-hidden
            />
          }
          title={t("No templates match")}
          action={{
            label: t("Clear filters"),
            onClick: () => {
              setStatus("ALL");
              setSearch("");
            },
          }}
        />
      ) : (
        <ul className="columns-1 gap-x-10 px-(--gutter) pt-6 pb-12 sm:columns-2 xl:columns-3 2xl:columns-4">
          {isLoading
            ? ["h-28", "h-20", "h-32", "h-24"].map((height, i) => (
                <li key={i} className="mb-9 break-inside-avoid">
                  <Skeleton className={cn("w-full rounded-2xl", height)} />
                  <Skeleton className="mt-3 h-3.5 w-32" />
                </li>
              ))
            : visible.map((template) => (
                <Pinned
                  key={template.id}
                  template={template}
                  channel={channel}
                  actions={actions}
                />
              ))}
        </ul>
      )}
      {actions.dialogs}
    </Page>
  );
}
