"use client";

import { callLength } from "@palaloe/contracts";
import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { useAgentName } from "@/components/inbox/handler";
import { Pager } from "@/components/list";
import { Page } from "@/components/page";
import { Skeleton } from "@/components/ui/skeleton";
import { Time } from "@/components/time";
import { t } from "@/i18n";
import { type TPastCall, usePastCalls } from "@/services/calls";
import { cn } from "@/utils/classname";
import { CallButton } from "./call-button";
import { callLook, callTitle } from "./call-card";
import { useChannels } from "@/services/channels";

const ROWS = 30;

/** The calls before, newest first, each a tap away from its chat. */
export function PastCalls() {
  const [page, setPage] = useState(1);
  const { data, isError, isFetching, refetch } = usePastCalls(page, ROWS);
  return (
    <Page count={data?.totalData} busy={isFetching && !!data}>
      {isError && !data ? (
        <ErrorState
          title={t("Couldn't load the calls")}
          onRetry={() => void refetch()}
        />
      ) : data?.totalData === 0 ? (
        <EmptyState
          icon={<Icon icon="solar:phone-calling-bold-duotone" aria-hidden />}
          title={t("No calls yet")}
          className="flex-1"
        />
      ) : (
        <div className="mx-auto w-full max-w-[47rem] px-(--gutter) pt-2 pb-10">
          <ul className="flex flex-col" aria-busy={isFetching}>
            {data
              ? data.entries.map((call) => (
                  <PastCall key={call.id} call={call} />
                ))
              : [0, 1, 2, 3].map((i) => (
                  <li key={i} className="flex items-center gap-3 py-3">
                    <Skeleton className="size-10 rounded-full" />
                    <Skeleton className="h-4 w-44" />
                  </li>
                ))}
          </ul>
          {data && data.totalPage > 1 ? (
            <Pager
              page={page}
              pages={data.totalPage}
              total={data.totalData}
              noun="call"
              onPage={setPage}
            />
          ) : null}
        </div>
      )}
    </Page>
  );
}

function PastCall({ call }: { call: TPastCall }) {
  const { native, conversation, senderUserId } = call;
  const { contact } = conversation;
  const { icon, tone } = callLook(native);
  const agentName = useAgentName();
  const { data: channels } = useChannels();
  const caller =
    native.by !== "ai" && senderUserId ? agentName(senderUserId) : undefined;
  return (
    <li className="group hover:bg-muted/50 relative flex items-center gap-3 rounded-xl px-2 py-2.5">
      <ContactAvatar name={contact.name} src={contact.avatarUrl} size={40} />
      <div className="min-w-0 flex-1">
        <Link
          href={`/inbox?chat=${conversation.id}`}
          className="block truncate text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2"
        >
          {contact.name}
        </Link>
        <p
          className={cn(
            "text-muted-foreground flex items-center gap-1.5 text-xs tabular-nums",
            tone === "text-destructive" && "text-destructive",
          )}
        >
          <Icon icon={icon} className={cn("size-3.5", tone)} aria-hidden />
          {[
            callTitle(native, caller),
            native.by === "ai" && native.direction === "in" && t("with the AI"),
            native.seconds > 0 && callLength(native.seconds),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <span className="text-subtle-foreground text-xs">
        <Time value={call.createdAt} />
      </span>
      <div className="relative">
        <CallButton
          chatId={conversation.id}
          name={contact.name}
          channel={channels?.find(({ id }) => id === conversation.channelId)}
        />
      </div>
    </li>
  );
}
