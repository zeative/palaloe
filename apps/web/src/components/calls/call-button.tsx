"use client";

import type { TCrmChannel } from "@palaloe/contracts";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useAddChannel } from "@/components/onboarding/add-channel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { connectionBehind } from "@palaloe/contracts";
import { said, t } from "@/i18n";
import { useCallActions, useCallReadiness } from "@/services/calls";
import { useMay } from "@/stores/auth";

/** Calls whoever the chat is with: yourself, or by way of the AI. */
export function CallButton({
  chatId,
  name,
  channel,
}: {
  chatId: string;
  name: string;
  channel: TCrmChannel | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [briefing, setBriefing] = useState(false);
  const { data: ready } = useCallReadiness(chatId, open);
  const { start, ask } = useCallActions();
  const setUp = useAddChannel((s) => s.setUp);
  const mayConnect = useMay()("connections", "edit");
  const behind = channel && connectionBehind(channel);
  const isOff = channel?.calls === "OFF";

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground size-7"
            title={t("Call")}
            aria-label={t("Call {name}", { name })}
          >
            <Icon icon="solar:phone-linear" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {!ready ? (
            <div className="flex flex-col gap-1.5 p-1.5">
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-6 w-3/4" />
            </div>
          ) : ready.canCall ? (
            <>
              <DropdownMenuItem
                onSelect={() => start.mutate({ chatId, by: "me" })}
              >
                <Icon
                  icon="solar:phone-linear"
                  className="size-4"
                  aria-hidden
                />
                {t("Call")}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!ready.canAi}
                onSelect={() => setBriefing(true)}
              >
                <Icon
                  icon="solar:sparkles-linear"
                  className="size-4"
                  aria-hidden
                />
                {t("Let the AI call…")}
              </DropdownMenuItem>
              {ready.canAi ? null : (
                <DropdownMenuItem asChild>
                  <Link
                    href="/ai-calls"
                    className="text-muted-foreground text-xs"
                  >
                    {t("It needs a voice first")}
                  </Link>
                </DropdownMenuItem>
              )}
            </>
          ) : (
            <>
              <p className="text-muted-foreground px-2 py-1.5 text-xs text-pretty">
                {ready.reason ? said(ready.reason) : null}
              </p>
              {ready.asks ? (
                <DropdownMenuItem onSelect={() => ask.mutate(chatId)}>
                  <Icon
                    icon="solar:chat-round-call-linear"
                    className="size-4"
                    aria-hidden
                  />
                  {t("Ask them")}
                </DropdownMenuItem>
              ) : isOff && mayConnect && behind ? (
                <DropdownMenuItem
                  onSelect={() => setUp(behind.service, behind.id)}
                >
                  <Icon
                    icon="solar:settings-linear"
                    className="size-4"
                    aria-hidden
                  />
                  {t("Turn on calls")}
                </DropdownMenuItem>
              ) : null}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Briefing
        open={briefing}
        name={name}
        isCalling={start.isPending}
        onClose={() => setBriefing(false)}
        onCall={(about) =>
          start.mutate(
            { chatId, by: "ai", about },
            { onSuccess: () => setBriefing(false) },
          )
        }
      />
    </>
  );
}

/** What the AI should call about. */
function Briefing({
  open,
  name,
  isCalling,
  onClose,
  onCall,
}: {
  open: boolean;
  name: string;
  isCalling: boolean;
  onClose: () => void;
  onCall: (about: string) => void;
}) {
  const [about, setAbout] = useState("");
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>
            {t("What should the AI call {name} about?", { name })}
          </DialogTitle>
        </DialogHeader>
        <Textarea
          autoFocus
          rows={4}
          value={about}
          maxLength={1000}
          aria-label={t("What it calls about")}
          placeholder={t(
            "Remind them that the transfer for their order hasn't come in, and ask if they still want it.",
          )}
          onChange={(event) => setAbout(event.target.value)}
        />
        <DialogFooter>
          <DialogCancel onClick={onClose} />
          <Button
            disabled={!about.trim()}
            isLoading={isCalling}
            onClick={() => onCall(about.trim())}
          >
            <Icon icon="solar:phone-linear" aria-hidden />
            {t("Call")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
