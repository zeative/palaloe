"use client";

import {
  DETECTOR_INFO,
  SCAN_REASONS,
  type TScan,
  apiUrl,
} from "@palaloe/contracts";
import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Icon } from "@/components/icon";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { said, t } from "@/i18n";
import type { TChatMessage } from "@/services/inbox";
import { useLookAt } from "@/services/scans";
import { cn } from "@/utils/classname";

const TONE = {
  plain: "bg-foreground/[0.06] text-muted-foreground",
  warning: "bg-warning-soft text-warning",
  danger: "bg-destructive/10 text-destructive",
};

/** A file, a place or a contact: one row with an icon, a name and a detail. */
export function AttachmentCard({
  icon,
  tone = "plain",
  title,
  details = [],
  href,
  onClick,
  isBusy,
  trailingIcon,
  aside,
}: {
  icon: string;
  tone?: keyof typeof TONE;
  title: string;
  details?: string[];
  href?: string;
  onClick?: () => void;
  isBusy?: boolean;
  trailingIcon?: string;
  /** At its end, for what is no icon. */
  aside?: React.ReactNode;
}) {
  const body = (
    <>
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-lg",
          TONE[tone],
        )}
      >
        <Icon icon={icon} className="size-4.5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{title}</span>
        {details.map((detail) => (
          <span
            key={detail}
            className={cn(
              "truncate text-xs tabular-nums",
              tone === "danger"
                ? "text-destructive font-medium"
                : "text-muted-foreground",
            )}
          >
            {detail}
          </span>
        ))}
      </span>
      {isBusy ? (
        <Spinner className="text-subtle-foreground shrink-0" />
      ) : trailingIcon ? (
        <Icon
          icon={trailingIcon}
          className="text-subtle-foreground size-4 shrink-0"
          aria-hidden
        />
      ) : null}
      {aside}
    </>
  );
  const className =
    "bg-background/70 dark:bg-background/40 flex w-64 max-w-full items-center gap-2.5 rounded-xl p-2 pr-3 text-left";
  const pressed =
    "hover:bg-background no-underline transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

  if (href)
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(className, pressed)}
      >
        {body}
      </a>
    );
  if (onClick)
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={isBusy}
        className={cn(className, pressed)}
      >
        {body}
      </button>
    );
  return <div className={className}>{body}</div>;
}

const whyOf = ({ reason, by }: TScan) =>
  !reason
    ? ""
    : by
      ? t("{what}, says {name}", {
          what: said(SCAN_REASONS[reason]),
          name: DETECTOR_INFO[by].name,
        })
      : said(SCAN_REASONS[reason]);

/** What was found, under the mouse; on a phone, at a tap. */
function WhatItIs({ scan }: { scan: TScan }) {
  const [open, setOpen] = useState(false);
  const hover = (isOver: boolean) => (event: React.PointerEvent) => {
    if (event.pointerType === "mouse") setOpen(isOver);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={t("What was found")}
        onPointerEnter={hover(true)}
        onPointerLeave={hover(false)}
        // A mouse has it open already; a press would close it again.
        onClick={(event) => {
          event.preventDefault();
          setOpen(true);
        }}
        className="tap text-subtle-foreground hover:text-foreground focus-visible:ring-ring/50 -mr-1 grid size-6 shrink-0 place-items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none"
      >
        <Icon icon="solar:info-circle-linear" className="size-4" aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="flex w-auto max-w-64 flex-col gap-0.5 px-3 py-2.5 text-xs"
      >
        <p className="text-sm font-medium">{whyOf(scan)}</p>
        {scan.detail ? <p className="break-words">{scan.detail}</p> : null}
        <p className="text-muted-foreground">
          {t("Blocked for the whole team")}
        </p>
      </PopoverContent>
    </Popover>
  );
}

/**
 * A file. A customer's was looked at when it came in: a dangerous one stays shut,
 * and one that is only odd opens once someone says so.
 */
export function FileCard({ msg, url }: { msg: TChatMessage; url: string }) {
  const [asking, setAsking] = useState(false);
  const { mutate: look, isPending } = useLookAt(msg);
  const title = msg.mediaFilename || t("Document");
  const open = () => window.open(url, "_blank", "noopener,noreferrer");
  const { scan } = msg;

  if (scan?.verdict === "dangerous")
    return (
      <AttachmentCard
        icon="solar:shield-cross-linear"
        tone="danger"
        title={title}
        details={[t("Malware")]}
        aside={<WhatItIs scan={scan} />}
      />
    );

  const ask = (
    <ConfirmDialog
      open={asking}
      onOpenChange={setAsking}
      title={t("Open {name}?", { name: title })}
      description={
        scan ? [whyOf(scan), scan.detail].filter(Boolean).join(": ") : undefined
      }
      confirmLabel={t("Open anyway")}
      onConfirm={() => {
        setAsking(false);
        open();
      }}
    />
  );
  if (scan?.verdict === "suspect")
    return (
      <>
        <AttachmentCard
          icon="solar:shield-warning-linear"
          tone="warning"
          title={title}
          details={[whyOf(scan)]}
          onClick={() => setAsking(true)}
        />
        {ask}
      </>
    );

  // Those from before went straight to where Instagram keeps them.
  const isUnseen =
    msg.sender === "USER" &&
    !scan &&
    url.includes(apiUrl.crm.messageMedia(msg.id));
  return (
    <>
      <AttachmentCard
        icon="solar:document-text-linear"
        title={title}
        details={[isPending ? t("Checking") : t("Open file")]}
        {...(isUnseen
          ? {
              isBusy: isPending,
              onClick: () =>
                look(undefined, {
                  onSuccess: ({ verdict }) => {
                    if (verdict === "clean") open();
                    else if (verdict === "suspect") setAsking(true);
                  },
                }),
            }
          : { href: url })}
        trailingIcon="solar:arrow-down-to-line-linear"
      />
      {ask}
    </>
  );
}
