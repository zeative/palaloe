"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@iconify/react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { BackLink } from "@/components/analytics/back-link";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useGetChannels } from "@/app/(protected)/accounts/_api";
import { useGetTemplates } from "@/services/templates";
import { useGetRules } from "../_api";
import { RuleEditor } from "./rule-editor";
import { RulesList } from "./rules-list";
import {
  type IgChannel,
  type RuleTemplate,
  type RulesResponse,
  rulesOf,
  rulesParams,
} from "./rules-shared";

const TITLE = "Automations";
const DESCRIPTION =
  "Reply to Instagram DMs and comments automatically. Rules run first; the AI answers only when none match.";

function ChannelPicker({
  channels,
  value,
  onChange,
}: {
  channels: IgChannel[];
  value: string;
  onChange: (id: string) => void;
}) {
  if (channels.length === 1) {
    const ch = channels[0];
    return (
      <span className="inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm">
        <Icon
          icon="brand:instagram"
          className="size-4 shrink-0"
          aria-label="Instagram"
        />
        <span className="max-w-44 truncate">
          {ch.instagramUsername ? `@${ch.instagramUsername}` : ch.name}
        </span>
      </span>
    );
  }
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-9 w-52" aria-label="Instagram account">
        <span className="flex min-w-0 items-center gap-1.5">
          <Icon
            icon="brand:instagram"
            className="size-4 shrink-0"
            aria-hidden
          />
          <SelectValue />
        </span>
      </SelectTrigger>
      <SelectContent>
        {channels.map((ch) => (
          <SelectItem key={ch.id} value={ch.id}>
            {ch.instagramUsername ? `@${ch.instagramUsername}` : ch.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function PageSkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      aria-busy="true"
      aria-label="Loading automations"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="bg-card flex flex-col gap-3 rounded-xl border p-5 shadow-sm"
          >
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-8 w-16" />
            <Skeleton className="h-3.5 w-32" />
          </div>
        ))}
      </div>
      <div className="bg-card rounded-xl border shadow-sm">
        <div className="border-b px-4 py-3">
          <Skeleton className="h-4 w-40" />
        </div>
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="flex items-center gap-3 border-b px-4 py-4 last:border-b-0"
          >
            <Skeleton className="size-8 rounded-lg" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="h-6 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

function EditorSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]"
      aria-busy="true"
      aria-label="Loading automation"
    >
      <div className="flex flex-col gap-6">
        {[0, 1].map((card) => (
          <div key={card} className="bg-card rounded-xl border shadow-sm">
            <div className="flex flex-col gap-1.5 border-b px-5 py-4">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-48" />
            </div>
            <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full rounded-lg" />
              ))}
            </div>
          </div>
        ))}
      </div>
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}

export default function Container() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data, isLoading, isError, refetch } = useGetChannels({
    page: 1,
    rows: 50,
  });

  const igChannels: IgChannel[] = useMemo(
    () =>
      (data?.content?.entries || []).filter(
        (ch: IgChannel) => ch.type === "INSTAGRAM",
      ),
    [data],
  );
  const channel =
    igChannels.find((c) => c.id === searchParams.get("channel")) ??
    igChannels[0];

  if (isLoading || (isError && !data) || !channel) {
    return (
      <section className="flex w-full flex-col gap-6">
        <PageHeader title={TITLE} description={DESCRIPTION} className="pb-0" />
        {isLoading ? (
          <PageSkeleton />
        ) : isError && !data ? (
          <div className="bg-card rounded-xl border shadow-sm">
            <ErrorState
              title="Couldn't load your Instagram accounts"
              description="Automations are set per account, so the list can't show until accounts load."
              onRetry={() => refetch()}
            />
          </div>
        ) : (
          <div className="bg-card rounded-xl border shadow-sm">
            <EmptyState
              icon={
                <Icon icon="brand:instagram" className="size-10" aria-hidden />
              }
              title="No Instagram account connected"
              description="Automations run on a connected Instagram account. Connect one to start replying to DMs and comments."
              action={{ label: "Connect an account", href: "/accounts" }}
            />
          </div>
        )}
      </section>
    );
  }

  const listHref = (channelId: string) =>
    `${pathname}?${new URLSearchParams({ channel: channelId }).toString()}`;
  const editorHref = (channelId: string, rule: string) =>
    `${pathname}?${new URLSearchParams({ channel: channelId, rule }).toString()}`;

  return (
    <ChannelAutomations
      key={channel.id}
      channel={channel}
      channels={igChannels}
      ruleParam={searchParams.get("rule")}
      listHref={listHref(channel.id)}
      onChannelChange={(id) => router.replace(listHref(id))}
      onOpenEditor={(rule) => router.push(editorHref(channel.id, rule))}
      onBackToList={() => router.push(listHref(channel.id))}
    />
  );
}

function ChannelAutomations({
  channel,
  channels,
  ruleParam,
  listHref,
  onChannelChange,
  onOpenEditor,
  onBackToList,
}: {
  channel: IgChannel;
  channels: IgChannel[];
  ruleParam: string | null;
  listHref: string;
  onChannelChange: (id: string) => void;
  onOpenEditor: (rule: string) => void;
  onBackToList: () => void;
}) {
  const params = rulesParams(channel.id);
  const rulesQuery = useGetRules(params);
  const rules = rulesOf(rulesQuery.data as RulesResponse);

  const templatesQuery = useGetTemplates();
  const templates: RuleTemplate[] = useMemo(() => {
    const d = templatesQuery.data;
    return Array.isArray(d?.content) ? d.content : Array.isArray(d) ? d : [];
  }, [templatesQuery.data]);

  // Carries the just-saved rule back to the list so its row can flash.
  const [highlightId, setHighlightId] = useState<string | null>(null);

  if (ruleParam) {
    const editing =
      ruleParam === "new"
        ? null
        : (rules.find((r) => r.id === ruleParam) ?? null);
    const notFound = ruleParam !== "new" && !editing;

    if (
      notFound &&
      (rulesQuery.isLoading || (rulesQuery.isError && !rulesQuery.data))
    ) {
      return (
        <section className="flex w-full flex-col gap-6">
          <PageHeader
            breadcrumbs={<BackLink href={listHref} label="Automations" />}
            title="Edit automation"
            className="pb-0"
          />
          {rulesQuery.isLoading ? (
            <EditorSkeleton />
          ) : (
            <div className="bg-card rounded-xl border shadow-sm">
              <ErrorState
                title="Couldn't load this automation"
                description="The automation didn't load. Nothing was changed."
                onRetry={() => rulesQuery.refetch()}
              />
            </div>
          )}
        </section>
      );
    }

    if (notFound) {
      return (
        <section className="flex w-full flex-col gap-6">
          <PageHeader
            breadcrumbs={<BackLink href={listHref} label="Automations" />}
            title="Edit automation"
            className="pb-0"
          />
          <div className="bg-card rounded-xl border shadow-sm">
            <EmptyState
              icon={
                <Icon icon="lucide:search-x" className="size-10" aria-hidden />
              }
              title="This automation no longer exists"
              description="It may have been deleted, or it belongs to another Instagram account."
              action={{ label: "Back to automations", onClick: onBackToList }}
            />
          </div>
        </section>
      );
    }

    return (
      <RuleEditor
        key={ruleParam}
        channel={channel}
        templates={templates}
        templatesLoading={templatesQuery.isLoading}
        templatesError={templatesQuery.isError}
        retryTemplates={() => templatesQuery.refetch()}
        editing={editing}
        backHref={listHref}
        onLeave={onBackToList}
        onSaved={(id) => {
          setHighlightId(id ?? null);
          onBackToList();
        }}
      />
    );
  }

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title={TITLE}
        description={DESCRIPTION}
        actions={
          <>
            <ChannelPicker
              channels={channels}
              value={channel.id}
              onChange={onChannelChange}
            />
            <Button onClick={() => onOpenEditor("new")}>
              <Icon icon="lucide:plus" className="size-4" aria-hidden />
              New automation
            </Button>
          </>
        }
        className="pb-0"
      />

      <RulesList
        channel={channel}
        rules={rules}
        isLoading={rulesQuery.isLoading}
        isError={rulesQuery.isError}
        isFetching={rulesQuery.isFetching}
        hasData={!!rulesQuery.data}
        refetch={() => rulesQuery.refetch()}
        templates={templates}
        templatesLoaded={templatesQuery.isSuccess}
        highlightId={highlightId}
        onCreate={() => onOpenEditor("new")}
        onEdit={(rule) => onOpenEditor(rule.id)}
      />
    </section>
  );
}
