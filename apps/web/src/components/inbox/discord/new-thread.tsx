"use client";

import { DISCORD_TITLE_MAX, partsOfText } from "@palaloe/contracts";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { t } from "@/i18n";
import { useStartThread } from "@/services/discord";
import type { TChatMessage } from "@/services/inbox";
import { summaryOf } from "../message";

/** A thread on a message, named after it until someone says otherwise. */
export function NewThreadDialog({
  channelId,
  room,
  message,
  onClose,
  onOpened,
}: {
  channelId: string;
  room: string;
  message: TChatMessage;
  onClose: () => void;
  onOpened: (chatId: string) => void;
}) {
  const [name, setName] = useState(() => {
    // A server's own emoji cannot be in a title.
    const emojis = message.discord?.mentions?.filter(
      ({ kind }) => kind === "emoji",
    );
    return partsOfText(summaryOf(message).split("\n")[0], emojis)
      .filter((part) => typeof part === "string")
      .join("")
      .slice(0, 60)
      .trim();
  });
  const start = useStartThread(channelId, room);
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !start.isPending && onClose()}
    >
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("Start a thread")}</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim() || start.isPending) return;
            start.mutate(
              { name: name.trim(), messageId: message.id },
              {
                onSuccess: ({ id }) => {
                  onClose();
                  onOpened(id);
                },
              },
            );
          }}
        >
          <Input
            autoFocus
            value={name}
            maxLength={DISCORD_TITLE_MAX}
            placeholder={t("Title")}
            aria-label={t("Title")}
            onFocus={(event) => event.target.select()}
            onChange={(event) => setName(event.target.value)}
          />
          <DialogFooter>
            <Button type="submit" disabled={!name.trim() || start.isPending}>
              {t("Start")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
