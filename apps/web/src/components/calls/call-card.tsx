"use client";

import {
  type TCallRecord,
  callLength,
  type TShownNative,
} from "@palaloe/contracts";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";
import { formatDate } from "@/utils/format";
import { CallLines } from "./call-lines";

const LOOK = {
  missed: { icon: "solar:call-cancel-bold", tone: "text-destructive" },
  declined: { icon: "solar:end-call-bold", tone: "text-destructive" },
  failed: { icon: "solar:call-cancel-bold", tone: "text-destructive" },
  in: { icon: "solar:incoming-call-bold", tone: "text-success" },
  out: { icon: "solar:outgoing-call-bold", tone: "text-success" },
} as const;

/** What a call was, in a word, and which way it went. */
export function callLook({ direction, outcome }: TCallRecord) {
  const isLost =
    outcome === "missed" || outcome === "declined" || outcome === "failed";
  return LOOK[isLost ? outcome : direction];
}
export function callTitle(
  { direction, outcome, by }: TCallRecord,
  caller = by === "ai" ? t("The AI") : t("You"),
) {
  if (outcome === null) return t("On a call");
  if (outcome === "missed")
    return direction === "in" ? t("Missed call") : t("No answer");
  if (outcome === "declined") return t("Declined");
  if (outcome === "failed") return t("Didn't go through");
  return direction === "in"
    ? t("They called")
    : t("{who} called", { who: caller });
}

/** A call in the chat. */
export function CallCard({
  call,
  customer,
}: {
  call: TCallRecord;
  customer: string;
}) {
  const [open, setOpen] = useState(false);
  const { icon, tone } = callLook(call);
  const about = [
    call.outcome === "elsewhere" && t("on the phone"),
    call.by === "ai" && call.direction === "in" && t("with the AI"),
    call.seconds > 0 && callLength(call.seconds),
  ].filter(Boolean);
  return (
    <div className="flex w-60 max-w-full flex-col">
      <div className="flex items-center gap-2.5">
        <span className="bg-background/70 dark:bg-background/40 grid size-9 shrink-0 place-items-center rounded-full">
          <Icon icon={icon} className={cn("size-4.5", tone)} aria-hidden />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium">{callTitle(call)}</span>
          {about.length > 0 ? (
            <span className="text-muted-foreground text-xs tabular-nums">
              {about.join(" · ")}
            </span>
          ) : null}
        </span>
      </div>
      {call.lines?.length ? (
        <>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 mt-2 w-fit rounded-sm text-xs font-medium focus-visible:ring-2 focus-visible:outline-none"
          >
            {open ? t("Hide what was said") : t("What was said")}
          </button>
          {open ? (
            <div className="mt-2">
              <CallLines lines={call.lines} customer={customer} />
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** Whether we may call them: WhatsApp asks for us. */
export function MayCallCard({
  native,
}: {
  native: Extract<TShownNative, { type: "may-call" }>;
}) {
  const { answer, until } = native;
  return (
    <p className="flex items-center gap-2 text-sm">
      <Icon
        icon={
          answer === "no" ? "solar:call-cancel-linear" : "solar:phone-linear"
        }
        className="size-4 shrink-0"
        aria-hidden
      />
      {answer === null
        ? t("May we call you?")
        : answer === "no"
          ? t("They'd rather not be called")
          : until
            ? t("You may call until {day}", { day: formatDate(until) })
            : t("You may call")}
    </p>
  );
}
