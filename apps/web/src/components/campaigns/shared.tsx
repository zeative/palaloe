"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Status,
  type TStatusShape,
  type TStatusTone,
} from "@/components/status";
import { inWords, t } from "@/i18n";
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";
import {
  useCancelBroadcast,
  usePauseBroadcast,
  useStartBroadcast,
} from "@/services/campaigns";

// A recipient holds one status that moves SENT → DELIVERED → READ, so the counters are exclusive:
// everything that was accepted is their sum, and "delivered" includes those already read.
export const reachedCount = (
  c: Pick<Campaign, "sentCount" | "deliveredCount" | "readCount">,
) => (c.sentCount ?? 0) + (c.deliveredCount ?? 0) + (c.readCount ?? 0);
export const deliveredOrRead = (
  c: Pick<Campaign, "deliveredCount" | "readCount">,
) => (c.deliveredCount ?? 0) + (c.readCount ?? 0);

export type CampaignStatus =
  | "DRAFT"
  | "QUEUED"
  | "RUNNING"
  | "COMPLETED"
  | "PAUSED"
  | "FAILED"
  | "CANCELED";

export type Campaign = {
  id: string;
  name: string;
  status: CampaignStatus;
  totalRecipients: number;
  sentCount: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  skippedCount: number;
  filterStages?: string[];
  filterTags?: string[];
  onlyKnown?: boolean;
  /** Why it stopped by itself. */
  problem?: string | null;
  scheduledAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  template?: { id: string; displayName?: string; name?: string } | null;
  channel?: { id: string; name: string; type: string } | null;
  createdBy?: { id: string; fullName: string } | null;
};

export type CampaignAction = "start" | "pause" | "cancel";

export const CAMPAIGN_STATUS = inWords(
  (): Record<
    CampaignStatus,
    { label: string; shape: TStatusShape; tone?: TStatusTone }
  > => ({
    DRAFT: { label: t("Draft"), shape: "draft" },
    QUEUED: { label: t("Queued"), shape: "waiting" },
    RUNNING: { label: t("Sending"), shape: "running" },
    PAUSED: { label: t("Paused"), shape: "paused" },
    COMPLETED: { label: t("Sent"), shape: "done" },
    FAILED: { label: t("Failed"), shape: "failed" },
    CANCELED: { label: t("Canceled"), shape: "off" },
  }),
);

export const isLive = (status: CampaignStatus) =>
  status === "QUEUED" || status === "RUNNING";
export const canStart = (status: CampaignStatus) =>
  status === "DRAFT" || status === "PAUSED";
export const canPause = (status: CampaignStatus) => status === "RUNNING";
export const canCancel = (status: CampaignStatus) =>
  status !== "COMPLETED" && status !== "CANCELED";

export function CampaignStatusLabel({ status }: { status: CampaignStatus }) {
  const { label, ...look } =
    CAMPAIGN_STATUS()[status] ?? CAMPAIGN_STATUS().DRAFT;
  return <Status {...look}>{label}</Status>;
}

/** What a campaign goes out on. Marketplaces do not allow one. */
export type TSendChannel = "whatsapp" | "instagram";

/** What the two channels tell us apart from each other. */
export const SENDING = inWords(
  (): Record<
    TSendChannel,
    {
      type: "WHATSAPP" | "INSTAGRAM";
      label: string;
      /** Whether it says a message was delivered and read. */
      receipts: boolean;
      startNote: string;
    }
  > => ({
    whatsapp: {
      type: "WHATSAPP",
      label: "WhatsApp",
      receipts: true,
      startNote: t("Messages go out one by one, within WhatsApp's limits."),
    },
    instagram: {
      type: "INSTAGRAM",
      label: "Instagram",
      receipts: false,
      startNote: t("Only people who wrote in the last 24 hours get it."),
    },
  }),
);

/** The further a message got, the darker. Red is what failed. */
export const DELIVERY = {
  read: "bg-foreground",
  delivered: "bg-foreground/50",
  sent: "bg-foreground/25",
  failed: "bg-destructive",
  skipped: "bg-input",
} as const;

/** Dots drawn at most; beyond that one stands for several people. */
const MOST_DOTS = 260;

/**
 * Everyone a campaign goes to, one dot each, so a big one looks big. An
 * empty dot is still to go.
 */
export function PeopleDots({
  campaign,
  size = 8,
  className,
}: {
  campaign: Pick<
    Campaign,
    | "totalRecipients"
    | "readCount"
    | "deliveredCount"
    | "sentCount"
    | "failedCount"
    | "skippedCount"
  >;
  size?: number;
  className?: string;
}) {
  const total = campaign.totalRecipients;
  const each = Math.max(1, total / MOST_DOTS);
  const dots: string[] = [];
  let people = 0;
  for (const [key, count] of [
    ["read", campaign.readCount],
    ["delivered", campaign.deliveredCount],
    ["sent", campaign.sentCount],
    ["failed", campaign.failedCount],
    ["skipped", campaign.skippedCount],
  ] as const) {
    people += count ?? 0;
    const upTo = Math.round(people / each);
    // Even one failure among thousands gets its dot.
    if (count > 0 && dots.length >= upTo) dots.push(DELIVERY[key]);
    while (dots.length < upTo) dots.push(DELIVERY[key]);
  }
  const all = Math.min(MOST_DOTS, total);
  return (
    <span
      aria-hidden
      className={cn("flex flex-wrap", className)}
      style={{ gap: Math.round(size / 2) }}
    >
      {Array.from({ length: Math.max(all, dots.length) }, (_, i) => (
        <span
          key={i}
          className={cn(
            "rounded-full transition-colors duration-500",
            dots[i] ?? "shadow-[inset_0_0_0_1px_var(--input)]",
          )}
          style={{ width: size, height: size }}
        />
      ))}
    </span>
  );
}

const CONFIRM = inWords(
  (): Record<
    CampaignAction,
    {
      title: string;
      body?: string;
      button: string;
      pending: string;
      done: string;
    }
  > => ({
    start: {
      title: t("Start this campaign?"),
      button: t("Start sending"),
      pending: t("Starting…"),
      done: t("Campaign started"),
    },
    pause: {
      title: t("Pause this campaign?"),
      body: t("You can resume it from where it stopped."),
      button: t("Pause"),
      pending: t("Pausing…"),
      done: t("Campaign paused"),
    },
    cancel: {
      title: t("Cancel this campaign?"),
      body: t("Whoever is still waiting won't get it. This can't be undone."),
      button: t("Cancel campaign"),
      pending: t("Canceling…"),
      done: t("Campaign canceled"),
    },
  }),
);

/** Confirms start / pause / cancel, keeping the dialog open with a pending state until the server answers. */
export function CampaignActionDialog({
  channel,
  target,
  onClose,
}: {
  channel: TSendChannel;
  target: {
    campaign: Pick<Campaign, "id" | "name" | "status">;
    action: CampaignAction;
  } | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const start = useStartBroadcast();
  const pause = usePauseBroadcast();
  const cancel = useCancelBroadcast();
  // Keeps the copy on screen while the dialog animates out after target is cleared.
  const [shown, setShown] = useState(target);
  if (target && target !== shown) setShown(target);
  const mutation =
    shown?.action === "start"
      ? start
      : shown?.action === "pause"
        ? pause
        : cancel;
  const copy = shown ? CONFIRM()[shown.action] : null;
  const resume =
    shown?.action === "start" && shown.campaign.status === "PAUSED";

  const run = () => {
    if (!target || !copy) return;
    mutation.mutate(target.campaign.id, {
      onSuccess: () => {
        toast.success(resume ? t("Campaign resumed") : copy.done);
        queryClient.invalidateQueries({ queryKey: ["broadcasts"] });
        queryClient.invalidateQueries({
          queryKey: ["broadcast-recipients", target.campaign.id],
        });
        onClose();
      },
      onError: (e) =>
        toast.error(getError(e).message || t("Couldn't update the campaign.")),
    });
  };

  return (
    <AlertDialog
      open={!!target}
      onOpenChange={(open) => !open && !mutation.isPending && onClose()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {resume ? t("Resume this campaign?") : copy?.title}
          </AlertDialogTitle>
          <AlertDialogDescription>
            <span className="text-foreground font-medium">
              {shown?.campaign.name}
            </span>
            <br />
            {copy?.body ?? SENDING()[channel].startNote}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={mutation.isPending}>
            {t("Keep as is")}
          </AlertDialogCancel>
          <Button
            variant={shown?.action === "cancel" ? "destructive" : "default"}
            onClick={run}
            isLoading={mutation.isPending}
          >
            {mutation.isPending
              ? copy?.pending
              : resume
                ? t("Resume sending")
                : copy?.button}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
