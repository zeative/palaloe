"use client";

import { lookAtLink, whyOfLink } from "@palaloe/contracts";
import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Icon } from "@/components/icon";
import { useChecks } from "@/services/scans";
import { cn } from "@/utils/classname";

/** A link in a chat. A customer's that looks like a trap asks before it opens. */
export function ChatLink({
  url,
  isTheirs,
}: {
  url: string;
  isTheirs: boolean;
}) {
  const { data: checks } = useChecks();
  const [asking, setAsking] = useState(false);
  const look = isTheirs && checks?.links !== false ? lookAtLink(url) : null;
  if (!look)
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="underline decoration-current/35 underline-offset-2 hover:decoration-current"
      >
        {url}
      </a>
    );

  const isTrick = look.verdict === "dangerous";
  return (
    <>
      <button
        type="button"
        title={whyOfLink(look)}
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
          aria-label={isTrick ? "Probably a scam" : "Careful"}
        />
        {url}
      </button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={isTrick ? "This looks like a scam" : "Open this link?"}
        description={
          <span className="flex flex-col gap-3">
            <span>{whyOfLink(look)}.</span>
            <span className="bg-muted text-foreground rounded-lg px-3 py-2 font-mono text-xs break-all">
              {look.host}
            </span>
          </span>
        }
        cancelLabel="Don't open"
        confirmLabel="Open anyway"
        confirmVariant={isTrick ? "destructive" : "default"}
        onConfirm={() => {
          setAsking(false);
          window.open(url, "_blank", "noopener,noreferrer");
        }}
      />
    </>
  );
}
