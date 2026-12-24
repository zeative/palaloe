"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "@iconify/react";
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
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";
import {
  useCancelBroadcast,
  usePauseBroadcast,
  useStartBroadcast,
} from "@/services/campaigns";

// A recipient holds one status that moves SENT → DELIVERED → READ, so the counters are exclusive:
// everything that reached WhatsApp is their sum, and "delivered" includes those already read.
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
  filterLabels?: string[];
  filterTags?: string[];
  scheduledAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  template?: { id: string; displayName?: string; name?: string } | null;
  channel?: { id: string; name: string; type: string } | null;
  createdBy?: { id: string; fullName: string } | null;
};

export type CampaignAction = "start" | "pause" | "cancel";

export const CAMPAIGN_STATUS: Record<
  CampaignStatus,
  { label: string; icon: string; tone: string }
> = {
  DRAFT: {
    label: "Draft",
    icon: "lucide:file-pen-line",
    tone: "bg-muted text-muted-foreground",
  },
  QUEUED: {
    label: "Queued",
    icon: "lucide:clock",
    tone: "bg-info/10 text-info",
  },
  RUNNING: {
    label: "Sending",
    icon: "lucide:send",
    tone: "bg-primary/10 text-primary",
  },
  PAUSED: {
    label: "Paused",
    icon: "lucide:pause-circle",
    tone: "bg-warning/10 text-warning",
  },
  COMPLETED: {
    label: "Completed",
    icon: "lucide:check-circle-2",
    tone: "bg-success/10 text-success",
  },
  FAILED: {
    label: "Failed",
    icon: "lucide:alert-triangle",
    tone: "bg-destructive/10 text-destructive",
  },
  CANCELED: {
    label: "Canceled",
    icon: "lucide:ban",
    tone: "bg-muted text-muted-foreground",
  },
};

export const isLive = (status: CampaignStatus) =>
  status === "QUEUED" || status === "RUNNING";
export const canStart = (status: CampaignStatus) =>
  status === "DRAFT" || status === "PAUSED";
export const canPause = (status: CampaignStatus) => status === "RUNNING";
export const canCancel = (status: CampaignStatus) =>
  status !== "COMPLETED" && status !== "CANCELED";

export const nf = new Intl.NumberFormat("id-ID");

export function formatWib(iso: string, withTime = true) {
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
  });
}

/** Current time that re-renders every `intervalMs`, for "is this in the past?" checks during render. */
export function useNow(intervalMs = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export function pct(part: number, whole: number) {
  return whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0;
}

export function StatusBadge({
  status,
  className,
}: {
  status: CampaignStatus;
  className?: string;
}) {
  const s = CAMPAIGN_STATUS[status] ?? CAMPAIGN_STATUS.DRAFT;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium",
        s.tone,
        className,
      )}
    >
      <Icon icon={s.icon} className="size-3" aria-hidden />
      {s.label}
    </span>
  );
}

export function WhatsAppChannel({
  name,
  className,
}: {
  name?: string;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5", className)}>
      <Icon
        icon="logos:whatsapp-icon"
        className="size-3.5 shrink-0"
        aria-label="WhatsApp"
      />
      <span className="truncate">{name ?? "—"}</span>
    </span>
  );
}

const CONFIRM: Record<
  CampaignAction,
  { title: string; body: string; button: string; pending: string; done: string }
> = {
  start: {
    title: "Start this campaign?",
    body: "Messages start going out on the next send cycle, paced to stay within WhatsApp limits. A scheduled campaign waits until its send time.",
    button: "Start sending",
    pending: "Starting…",
    done: "Campaign started",
  },
  pause: {
    title: "Pause this campaign?",
    body: "Sending stops after the message in progress. You can resume it later from where it left off.",
    button: "Pause",
    pending: "Pausing…",
    done: "Campaign paused",
  },
  cancel: {
    title: "Cancel this campaign?",
    body: "Every recipient who hasn't been sent to yet is skipped. This can't be undone.",
    button: "Cancel campaign",
    pending: "Canceling…",
    done: "Campaign canceled",
  },
};

/** Confirms start / pause / cancel, keeping the dialog open with a pending state until the server answers. */
export function CampaignActionDialog({
  target,
  onClose,
}: {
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
  const copy = shown ? CONFIRM[shown.action] : null;
  const resume =
    shown?.action === "start" && shown.campaign.status === "PAUSED";

  const run = () => {
    if (!target || !copy) return;
    mutation.mutate(target.campaign.id, {
      onSuccess: () => {
        toast.success(resume ? "Campaign resumed" : copy.done);
        queryClient.invalidateQueries({ queryKey: ["broadcasts"] });
        queryClient.invalidateQueries({
          queryKey: ["broadcast-recipients", target.campaign.id],
        });
        onClose();
      },
      onError: (e) =>
        toast.error(getError(e).message || "Couldn't update the campaign."),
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
            {resume ? "Resume this campaign?" : copy?.title}
          </AlertDialogTitle>
          <AlertDialogDescription>
            <span className="text-foreground font-medium">
              {shown?.campaign.name}
            </span>{" "}
            — {copy?.body}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={mutation.isPending}>
            Keep as is
          </AlertDialogCancel>
          <Button
            variant={shown?.action === "cancel" ? "destructive" : "default"}
            onClick={run}
            disabled={mutation.isPending}
          >
            {mutation.isPending ? (
              <Icon
                icon="lucide:loader-2"
                className="size-4 animate-spin"
                aria-hidden
              />
            ) : null}
            {mutation.isPending
              ? copy?.pending
              : resume
                ? "Resume sending"
                : copy?.button}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
