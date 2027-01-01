"use client";

import { useNow } from "@/hooks/use-now";
import { Icon } from "@/components/icon";
import { useState } from "react";
import { StageBadge, TagBadge } from "@/components/labels";
import { DetailList, DetailRow } from "@/components/detail-list";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { FilterTabs } from "@/components/filters";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { Pager, SkeletonRows } from "@/components/list";
import { Notice, Page, RefreshFailed } from "@/components/page";
import { Time } from "@/components/time";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { inWords, said, t, tx } from "@/i18n";
import {
  useGetBroadcastById,
  useGetBroadcastRecipients,
} from "@/services/campaigns";
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";
import { formatDateTime, nf, percent } from "@/utils/format";
import {
  CampaignActionDialog,
  CampaignStatusLabel,
  DELIVERY,
  PeopleDots,
  SENDING,
  canCancel,
  canPause,
  canStart,
  isLive,
  reachedCount,
  type Campaign,
  type CampaignAction,
  type TSendChannel,
} from "./shared";

type RecipientStatus =
  "PENDING" | "SENT" | "DELIVERED" | "READ" | "FAILED" | "SKIPPED";

type RecipientsPage = {
  recipients: {
    id: string;
    status: RecipientStatus;
    sentAt?: string | null;
    errorMessage?: string | null;
    contact?: {
      id: string;
      name?: string | null;
      noWhatsapp?: string | null;
    } | null;
  }[];
  total: number;
};

const RECIPIENT = inWords(
  (): Record<RecipientStatus, { label: string; swatch: string }> => ({
    READ: { label: t("Read"), swatch: DELIVERY.read },
    DELIVERED: { label: t("Delivered"), swatch: DELIVERY.delivered },
    SENT: { label: t("Sent"), swatch: DELIVERY.sent },
    FAILED: { label: t("Failed"), swatch: DELIVERY.failed },
    SKIPPED: { label: t("Skipped"), swatch: DELIVERY.skipped },
    PENDING: { label: t("Waiting"), swatch: "bg-input/50" },
  }),
);

// The sender stores machine reasons for skips; show what they mean.
const REASON_COPY = inWords((): Record<string, string> => ({
  window_expired: t("Hasn't written to this account in the last 24 hours"),
  "No Instagram username": t("Not linked to an Instagram account"),
}));

const PAGE_SIZE = 50;

function unwrap<T>(data: unknown): T | undefined {
  if (!data || typeof data !== "object") return undefined;
  return ("content" in data ? (data as { content: T }).content : data) as T;
}

/** How far it got, as a number, a bar and a sentence. */
function Progress({
  campaign,
  channel,
}: {
  campaign: Campaign;
  channel: TSendChannel;
}) {
  const sent = reachedCount(campaign);
  const { receipts } = SENDING()[channel];
  return (
    <div className="flex flex-col gap-5 px-(--gutter) pt-6 pb-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p className="text-muted-foreground flex items-baseline gap-2 text-sm">
          {tx("{sent} of {total} sent", {
            total: nf.format(campaign.totalRecipients),
            sent: (
              <span className="font-display text-foreground text-[3.25rem] leading-12 font-bold tracking-[-0.045em]">
                {nf.format(sent)}
              </span>
            ),
          })}
        </p>
        <p className="text-muted-foreground text-sm tabular-nums">
          {receipts
            ? sent > 0
              ? t("{percent}% of them read it", {
                  percent: percent(campaign.readCount, sent),
                })
              : null
            : null}
        </p>
      </div>
      <PeopleDots campaign={campaign} size={11} className="mt-1" />
    </div>
  );
}

const Swatch = ({ look }: { look: { swatch: string } }) => (
  <span
    aria-hidden
    className={cn("size-2 shrink-0 rounded-full", look.swatch)}
  />
);

function Recipients({ campaign, live }: { campaign: Campaign; live: boolean }) {
  const [status, setStatus] = useState<"ALL" | RecipientStatus>("ALL");
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, isFetching, isPlaceholderData, refetch } =
    useGetBroadcastRecipients(
      campaign.id,
      { page, limit: PAGE_SIZE, status: status === "ALL" ? undefined : status },
      { live },
    );
  const result = unwrap<RecipientsPage>(data);
  const recipients = result?.recipients ?? [];
  const total = result?.total ?? 0;

  const counts: Record<RecipientStatus, number> = {
    READ: campaign.readCount,
    DELIVERED: campaign.deliveredCount,
    SENT: campaign.sentCount,
    FAILED: campaign.failedCount,
    SKIPPED: campaign.skippedCount,
    PENDING: Math.max(
      0,
      campaign.totalRecipients -
        reachedCount(campaign) -
        campaign.failedCount -
        campaign.skippedCount,
    ),
  };
  const options = (Object.keys(RECIPIENT()) as RecipientStatus[])
    .map((value) => ({ value, ...RECIPIENT()[value], count: counts[value] }))
    .filter(({ count, value }) => count > 0 || value === status);
  const anyReason = recipients.some((r) => r.errorMessage);

  return (
    <section aria-label={t("Recipients")}>
      {/* The parts of the bar above, which also pick who is listed. */}
      <div className="custom-scrollbar flex h-11 items-center overflow-x-auto px-(--gutter)">
        <FilterTabs
          label={t("Recipients by status")}
          value={status}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
          options={[
            {
              value: "ALL" as const,
              label: t("Everyone"),
              count: campaign.totalRecipients,
            },
            ...options,
          ]}
        />
      </div>
      {isError && result ? (
        <RefreshFailed
          what={t("the recipients")}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}
      {isError && !result ? (
        <ErrorState
          title={t("Couldn't load the recipients")}
          onRetry={() => void refetch()}
        />
      ) : !isLoading && recipients.length === 0 ? (
        <EmptyState
          icon={
            <Icon icon="solar:users-group-rounded-bold-duotone" aria-hidden />
          }
          title={status === "ALL" ? t("Nobody to send to") : t("Nobody here")}
          description={
            status === "ALL"
              ? undefined
              : t("Nobody under “{status}”.", {
                  status: RECIPIENT()[status].label,
                })
          }
          action={
            status === "ALL"
              ? undefined
              : { label: t("Show everyone"), onClick: () => setStatus("ALL") }
          }
        />
      ) : (
        <Table
          flush
          aria-busy={isFetching}
          className={cn(
            "transition-opacity",
            isPlaceholderData && "opacity-60",
          )}
        >
          <TableHeader className="max-md:hidden">
            <TableRow className="hover:bg-transparent">
              <TableHead>{t("Recipient")}</TableHead>
              <TableHead>{t("Status")}</TableHead>
              {anyReason ? (
                <TableHead className="max-md:hidden">{t("Reason")}</TableHead>
              ) : null}
              <TableHead className="text-right">{t("Sent")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <SkeletonRows widths={["w-36", "w-16", "w-20"]} />
            ) : (
              recipients.map((r) => {
                const look = RECIPIENT()[r.status] ?? RECIPIENT().PENDING;
                const name = r.contact?.name || t("Unknown");
                return (
                  <TableRow key={r.id}>
                    <TableCell className="max-md:w-full max-md:max-w-0">
                      <span className="flex items-center gap-2.5 max-md:gap-3">
                        <ContactAvatar
                          name={name}
                          size={24}
                          className="max-md:size-10! max-md:text-sm!"
                        />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate font-medium">{name}</span>
                          <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs md:hidden">
                            <Swatch look={look} />
                            <span className="truncate">
                              {r.errorMessage
                                ? (REASON_COPY()[r.errorMessage] ??
                                  said(r.errorMessage))
                                : look.label}
                            </span>
                          </span>
                        </span>
                        {r.contact?.noWhatsapp ? (
                          <span className="text-subtle-foreground text-xs tabular-nums max-sm:hidden">
                            {r.contact.noWhatsapp}
                          </span>
                        ) : null}
                      </span>
                    </TableCell>
                    <TableCell className="max-md:hidden">
                      <span className="flex items-center gap-2">
                        <Swatch look={look} />
                        {look.label}
                      </span>
                    </TableCell>
                    {anyReason ? (
                      <TableCell
                        className="text-muted-foreground max-w-80 truncate text-xs max-md:hidden"
                        title={r.errorMessage ?? undefined}
                      >
                        {r.errorMessage
                          ? (REASON_COPY()[r.errorMessage] ??
                            said(r.errorMessage))
                          : null}
                      </TableCell>
                    ) : null}
                    <TableCell className="text-muted-foreground text-right whitespace-nowrap max-md:text-xs">
                      <Time value={r.sentAt} as="datetime" />
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      )}
      <Pager
        page={page}
        pages={Math.max(1, Math.ceil(total / PAGE_SIZE))}
        total={total}
        noun="recipients"
        disabled={isFetching}
        onPage={setPage}
      />
    </section>
  );
}

function Details({ campaign }: { campaign: Campaign }) {
  const stages = campaign.filterStages ?? [];
  const tags = campaign.filterTags ?? [];
  return (
    <DetailList className="lg:sticky lg:top-12">
      <DetailRow label={t("Template")}>
        {campaign.template?.displayName ?? t("Deleted")}
      </DetailRow>
      <DetailRow label={t("Sent from")}>
        {campaign.channel?.name ?? "—"}
      </DetailRow>
      <DetailRow label={t("Audience")}>
        {stages.length + tags.length === 0 ? (
          campaign.onlyKnown ? (
            t("Whoever wrote before")
          ) : (
            t("Everyone")
          )
        ) : (
          <span className="flex flex-wrap justify-end gap-1">
            {stages.map((id) => (
              <StageBadge key={id} id={id} className="mr-1.5" />
            ))}
            {tags.map((tag) => (
              <TagBadge key={tag} name={tag} />
            ))}
          </span>
        )}
      </DetailRow>
      <DetailRow label={t("Goes out")}>
        {campaign.scheduledAt ? (
          <Time value={campaign.scheduledAt} as="datetime" />
        ) : (
          t("When started")
        )}
      </DetailRow>
      {campaign.startedAt ? (
        <DetailRow label={t("Started")}>
          <Time value={campaign.startedAt} as="datetime" />
        </DetailRow>
      ) : null}
      {campaign.completedAt ? (
        <DetailRow label={t("Finished")}>
          <Time value={campaign.completedAt} as="datetime" />
        </DetailRow>
      ) : null}
      <DetailRow label={t("Made by")}>
        {campaign.createdBy?.fullName ?? "—"}
      </DetailRow>
      <DetailRow label={t("Made on")}>
        <Time value={campaign.createdAt} as="datetime" />
      </DetailRow>
    </DetailList>
  );
}

function StateNotice({
  campaign,
  channel,
}: {
  campaign: Campaign;
  channel: TSendChannel;
}) {
  const now = useNow();
  const { status, scheduledAt } = campaign;
  const later = !!scheduledAt && Date.parse(scheduledAt) > now;
  const at = t("{day} WIB", {
    day: formatDateTime(scheduledAt),
  });
  if (status === "FAILED")
    return (
      <Notice tone="danger" role="alert">
        {campaign.problem
          ? said(campaign.problem)
          : t("Sending stopped on an error.")}
      </Notice>
    );
  if (status === "PAUSED" && campaign.problem)
    return (
      <Notice tone="danger" role="alert">
        {said(campaign.problem)}
      </Notice>
    );
  if (status === "DRAFT")
    return (
      <Notice>
        {later
          ? t("Not started. Goes out at {at} once it is.", { at })
          : t("Not started.")}
        {channel === "instagram"
          ? " " + t("Reaches whoever wrote in the last 24 hours.")
          : null}
      </Notice>
    );
  if (status === "QUEUED" && later)
    return (
      <Notice icon="solar:calendar-mark-linear">
        {t("Goes out at {at}.", { at })}
      </Notice>
    );
  return null;
}

/** One campaign: how far it got, who got it, and what it was. */
export function CampaignDetail({
  id,
  channel,
}: {
  id: string;
  channel: TSendChannel;
}) {
  const [actionTarget, setActionTarget] = useState<{
    campaign: Campaign;
    action: CampaignAction;
  } | null>(null);
  const { data, isLoading, isError, error, isFetching, refetch } =
    useGetBroadcastById(id);
  const campaign = unwrap<Campaign>(data);
  const back = { href: `/${channel}/campaigns`, label: t("Campaigns") };

  if (isLoading)
    return (
      <Page
        back={back}
        title={<Skeleton className="h-4 w-40" />}
        aside={
          <div className="flex flex-col gap-4 p-5">
            {["w-1/2", "w-2/3", "w-1/3", "w-1/2"].map((width, i) => (
              <Skeleton key={i} className={cn("h-3.5", width)} />
            ))}
          </div>
        }
      >
        <div
          className="flex flex-col gap-4 px-(--gutter) pt-6"
          aria-busy="true"
        >
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-2.5 w-full" />
        </div>
      </Page>
    );

  if (!campaign) {
    const notFound = getError(error).status === 404 || !isError;
    return (
      <Page back={back} title={t("Campaign")}>
        {notFound ? (
          <EmptyState
            icon={<Icon icon="solar:megaphone-bold-duotone" aria-hidden />}
            title={t("Campaign not found")}
            action={{ label: t("Back to campaigns"), href: back.href }}
          />
        ) : (
          <ErrorState
            title={t("Couldn't load this campaign")}
            onRetry={() => void refetch()}
          />
        )}
      </Page>
    );
  }

  const other = campaign.channel?.type;
  if (other && other !== SENDING()[channel].type) {
    const its = channel === "whatsapp" ? "instagram" : "whatsapp";
    return (
      <Page back={back} title={campaign.name}>
        <EmptyState
          icon={<Icon icon="solar:megaphone-bold-duotone" aria-hidden />}
          title={
            channel === "whatsapp"
              ? t("This isn't a WhatsApp campaign")
              : t("This isn't an Instagram campaign")
          }
          action={{
            label: t("Open it in {name}", { name: SENDING()[its].label }),
            href: `/${its}/campaigns/${campaign.id}`,
          }}
        />
      </Page>
    );
  }

  const { status } = campaign;
  const act = (action: CampaignAction) => setActionTarget({ campaign, action });

  return (
    <Page
      back={back}
      title={campaign.name}
      meta={
        <span className="ml-1.5 max-sm:hidden">
          <CampaignStatusLabel status={status} />
        </span>
      }
      busy={isFetching}
      actions={
        <>
          {canCancel(status) ? (
            <Button variant="ghost" size="sm" onClick={() => act("cancel")}>
              {t("Cancel campaign")}
            </Button>
          ) : null}
          {canPause(status) ? (
            <Button variant="outline" size="sm" onClick={() => act("pause")}>
              <Icon icon="solar:pause-linear" aria-hidden />
              {t("Pause")}
            </Button>
          ) : null}
          {canStart(status) ? (
            <Button size="sm" onClick={() => act("start")}>
              <Icon icon="solar:play-bold" aria-hidden />
              {status === "PAUSED" ? t("Resume sending") : t("Start sending")}
            </Button>
          ) : null}
        </>
      }
      aside={<Details campaign={campaign} />}
    >
      {isError ? (
        <RefreshFailed
          what={t("this campaign")}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}
      <StateNotice campaign={campaign} channel={channel} />
      <Progress campaign={campaign} channel={channel} />
      <Recipients campaign={campaign} live={isLive(status)} />
      <CampaignActionDialog
        channel={channel}
        target={actionTarget}
        onClose={() => setActionTarget(null)}
      />
    </Page>
  );
}
