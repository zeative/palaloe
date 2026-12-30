"use client";

import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { t } from "@/i18n";
import { type TChat, useChat } from "@/services/inbox";
import { useAiTyping } from "@/services/inbox/live";
import { BEHAVIOUR, addressOf } from "./channels";
import { ContactAvatar } from "./contact-avatar";
import { HandlerBadge, useAgentName, useHandler } from "./handler";
import { Message, Run, TypingRow, runsOf } from "./message";
import { addressLine } from "./thread";
import { useFollowEnd } from "./use-follow-end";

const SHOWN = 10;

/** A live chat in the grid view: its latest messages, read-only. */
export function ConversationCard({
  chat,
  onOpen,
}: {
  chat: TChat;
  onOpen: () => void;
}) {
  const { data, isLoading, isError } = useChat(chat.id);
  const { scrollRef, contentRef, onScroll } = useFollowEnd();
  const handler = useHandler(chat);
  const agentName = useAgentName();
  const aiTyping = useAiTyping(chat.id);
  const name = chat.contact?.name ?? t("Unknown");
  const avatarUrl = chat.contact?.avatarUrl;
  const subtitle = addressLine(addressOf(chat), name);
  const messages = (data?.messages ?? []).slice(-SHOWN);

  return (
    <article className="bg-card flex h-[26rem] flex-col overflow-hidden rounded-2xl border">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b pr-2 pl-3">
        <ContactAvatar
          name={name}
          src={avatarUrl}
          isGroup={chat.contact?.isGroup}
          size={24}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="truncate text-sm leading-[1.1rem] font-semibold">
            {name}
          </h3>
          {subtitle ? (
            <span className="text-2xs text-subtle-foreground truncate leading-[0.95rem] tabular-nums">
              {subtitle}
            </span>
          ) : null}
        </div>
        <HandlerBadge handler={handler} className="max-w-36" />
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground size-7"
          title={t("Open chat")}
          aria-label={t("Open chat with {name}", { name })}
          onClick={onOpen}
        >
          <Icon icon="solar:full-screen-linear" className="size-3.5" />
        </Button>
      </header>

      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="custom-scrollbar min-h-0 flex-1 overflow-y-auto"
      >
        <div
          ref={contentRef}
          className="flex min-h-full flex-col justify-end px-3 pb-3"
        >
          {isLoading ? (
            <div
              className="mb-auto flex flex-col gap-4 p-3"
              aria-busy="true"
              aria-label={t("Loading messages")}
            >
              {[70, 90, 55].map((width) => (
                <div key={width} className="flex gap-2.5">
                  <Skeleton className="size-6 shrink-0 rounded-full" />
                  <Skeleton className="h-9" style={{ width: `${width}%` }} />
                </div>
              ))}
            </div>
          ) : messages.length === 0 ? (
            <p className="text-muted-foreground m-auto text-xs">
              {isError ? t("Couldn't load the messages") : t("No messages yet")}
            </p>
          ) : (
            <>
              {runsOf(messages).map((run) => (
                <Run key={run[0].id} chat={data ?? chat} first={run[0]} compact>
                  {run.map((msg, i) => (
                    <Message
                      key={msg.id}
                      compact
                      agentName={agentName}
                      msg={msg}
                      customerName={name}
                      markup={BEHAVIOUR[chat.platform].markup}
                      inGroup={chat.contact?.isGroup}
                      continued={i > 0}
                      continues={i < run.length - 1}
                    />
                  ))}
                </Run>
              ))}
              {aiTyping ? <TypingRow compact /> : null}
            </>
          )}
        </div>
      </div>
    </article>
  );
}
