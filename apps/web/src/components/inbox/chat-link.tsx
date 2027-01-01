"use client";

import {
  DETECTOR_INFO,
  type TLinkLook,
  type TLinkReason,
  lookAtLink,
  whyOfLink,
} from "@palaloe/contracts";
import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Icon } from "@/components/icon";
import { OutLink } from "@/components/out-link";
import { said, t } from "@/i18n";
import { useLinkFound } from "@/services/detectors";
import { useChecks } from "@/services/scans";
import { cn } from "@/utils/classname";

/** Google asks for these words, and for where to read on, with what it says. */
const GOOGLE = "https://docs.cloud.google.com/web-risk/docs/advisory";
const READ_ON: Partial<Record<TLinkReason, string>> = {
  phishing: "https://www.antiphishing.org",
  malware:
    "https://developers.google.com/search/docs/monitor-debug/security/malware",
  unwanted: "https://www.google.com/about/unwanted-software-policy.html",
};

/** Who says so, where it is not by the address alone. */
function Source({ look: { by, reason } }: { look: TLinkLook }) {
  if (!by) return null;
  if (by !== "webrisk")
    return (
      <span className="text-xs">
        {t("Says {name}", { name: DETECTOR_INFO[by].name })}
      </span>
    );
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1">
      <OutLink href={GOOGLE}>{t("Advisory provided by Google")}</OutLink>
      {READ_ON[reason] ? (
        <OutLink href={READ_ON[reason]}>{t("What this is")}</OutLink>
      ) : null}
    </span>
  );
}

/** A link in a chat. A customer's that looks like a trap asks before it opens. */
export function ChatLink({
  url,
  isTheirs,
  children,
}: {
  url: string;
  isTheirs: boolean;
  /** What stands for it, where that is not its address. */
  children?: React.ReactNode;
}) {
  const { data: checks } = useChecks();
  const [asking, setAsking] = useState(false);
  const found = useLinkFound(url, isTheirs);
  const own = isTheirs && checks?.links !== false ? lookAtLink(url) : null;
  const look = found ? found.look : own;
  if (!look)
    return (
      <a
        href={url}
        title={
          found?.goesTo
            ? t("Goes to {address}", { address: found.goesTo })
            : children
              ? url
              : undefined
        }
        target="_blank"
        rel="noopener noreferrer"
        className="underline decoration-current/35 underline-offset-2 hover:decoration-current"
      >
        {children ?? url}
      </a>
    );

  const isTrick = look.verdict === "dangerous";
  return (
    <>
      <button
        type="button"
        title={said(whyOfLink(look))}
        onClick={() => setAsking(true)}
        className={cn(
          "focus-visible:ring-ring/50 rounded-sm text-left break-all underline decoration-current/45 underline-offset-2 hover:decoration-current focus-visible:ring-2 focus-visible:outline-none",
          isTrick ? "text-destructive" : "text-warning",
        )}
      >
        <Icon
          icon={
            isTrick
              ? "solar:shield-cross-linear"
              : "solar:shield-warning-linear"
          }
          className="mr-1 inline size-3.5 align-[-0.15em]"
          aria-label={isTrick ? t("Probably a scam") : t("Careful")}
        />
        {children ?? url}
      </button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={isTrick ? t("This looks like a scam") : t("Open this link?")}
        description={
          <span className="flex flex-col gap-3">
            <span>{said(whyOfLink(look))}.</span>
            <Source look={look} />
            <span className="bg-muted text-foreground rounded-lg px-3 py-2 font-mono text-xs break-all">
              {look.host}
            </span>
          </span>
        }
        cancelLabel={t("Don't open")}
        confirmLabel={t("Open anyway")}
        confirmVariant={isTrick ? "destructive" : "default"}
        onConfirm={() => {
          setAsking(false);
          window.open(url, "_blank", "noopener,noreferrer");
        }}
      />
    </>
  );
}
