"use client";

import { type TCall, callLength } from "@palaloe/contracts";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { useCallActions, useCallsNow } from "@/services/calls";
import { useNow } from "@/hooks/use-now";
import { useAuth } from "@/stores/auth";
import { mute, useOnCall } from "@/utils/call-audio";
import { cn } from "@/utils/classname";
import { CallLines } from "./call-lines";
import { ring } from "@/components/notifications/audio";
import { readNotificationPrefs } from "@/components/notifications/notification-prefs";

/** Every call that is someone's here to take, over whatever page they are on. */
export function CallCenter() {
  const { data: calls = [] } = useCallsNow();
  const { user } = useAuth();
  const shown = calls.filter(
    ({ by }) => by === null || by === "ai" || by.userId === user.id,
  );
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-3 z-50 mx-auto flex w-[min(94vw,23rem)] flex-col gap-2 *:pointer-events-auto"
    >
      {shown.map((call) =>
        call.by === null ? (
          <Incoming key={call.id} call={call} />
        ) : (
          <Ongoing key={call.id} call={call} />
        ),
      )}
    </div>
  );
}

const CARD =
  "bg-popover shadow-elevated animate-in fade-in slide-in-from-top-3 rounded-2xl";
const ROUND = "size-10 rounded-full [&_svg]:size-5";

function useRing(direction: "in" | "out", isRinging: boolean) {
  useEffect(
    () => (isRinging ? ring(direction) : undefined),
    [direction, isRinging],
  );
}

function Incoming({ call }: { call: TCall }) {
  const { answer, end } = useCallActions();
  useRing("in", !answer.isPending);
  useAlert(call);
  return (
    <section
      aria-label={t("{name} is calling", { name: call.contact.name })}
      className={cn(CARD, "flex items-center gap-3 p-3")}
    >
      <ContactAvatar
        name={call.contact.name}
        src={call.contact.avatarUrl}
        size={44}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{call.contact.name}</p>
        <p className="text-muted-foreground text-xs">{t("is calling")}</p>
      </div>
      <Button
        size="icon"
        variant="destructive"
        className={ROUND}
        aria-label={t("Decline")}
        title={t("Decline")}
        disabled={answer.isPending}
        onClick={() => end.mutate(call.id)}
      >
        <Icon icon="solar:end-call-bold" />
      </Button>
      <Button
        size="icon"
        className={cn(ROUND, "bg-success hover:bg-success/90 text-white")}
        aria-label={t("Answer|pick up the call")}
        title={t("Answer|pick up the call")}
        isLoading={answer.isPending}
        onClick={() => answer.mutate(call.id)}
      >
        <Icon icon="solar:phone-bold" />
      </Button>
    </section>
  );
}

/** Someone who is looking at something else is told by the browser. */
function useAlert({ id, contact }: TCall) {
  const { name } = contact;
  useEffect(() => {
    if (!("Notification" in window) || Notification.permission !== "granted")
      return;
    if (!readNotificationPrefs().calls.banner) return;
    if (!document.hidden && document.hasFocus()) return;
    const alert = new Notification(t("{name} is calling", { name }), {
      tag: `call-${id}`,
      silent: true,
    });
    alert.onclick = () => {
      window.focus();
      alert.close();
    };
    return () => alert.close();
  }, [id, name]);
}

function Ongoing({ call }: { call: TCall }) {
  const { take, end } = useCallActions();
  const on = useOnCall();
  const [open, setOpen] = useState(false);
  const isAi = call.by === "ai";
  const isHere = on.id === call.id;
  useRing("out", isHere && call.state === "ringing");

  const status =
    !isAi && !isHere && call.state === "active" ? (
      t("Your sound is gone")
    ) : on.isLost && isHere ? (
      t("Connecting again…")
    ) : call.state === "ringing" ? (
      t("Ringing…")
    ) : call.state === "connecting" ? (
      t("Connecting…")
    ) : (
      <>
        {isAi ? `${t("The AI is talking")} · ` : null}
        <Clock since={call.answeredAt} />
      </>
    );
  return (
    <section
      aria-label={t("On a call with {name}", { name: call.contact.name })}
      className={cn(CARD, "flex flex-col")}
    >
      <div className="flex items-center gap-2.5 p-2 pl-2.5">
        <Link
          href={`/inbox?chat=${call.conversationId}`}
          className="focus-visible:ring-ring/50 flex min-w-0 flex-1 items-center gap-2.5 rounded-lg focus-visible:ring-2 focus-visible:outline-none"
        >
          <ContactAvatar
            name={call.contact.name}
            src={call.contact.avatarUrl}
            size={36}
          />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">
              {call.contact.name}
            </span>
            <span className="text-muted-foreground flex items-center gap-1 text-xs tabular-nums">
              {isAi ? (
                <Icon
                  icon="solar:sparkles-bold"
                  className="text-brand-text size-3"
                  aria-hidden
                />
              ) : null}
              <span className="truncate">{status}</span>
            </span>
          </span>
        </Link>
        {isAi && call.lines.length > 0 ? (
          <Button
            size="icon"
            variant="ghost"
            className="size-8"
            aria-expanded={open}
            aria-label={t("What is said")}
            title={t("What is said")}
            onClick={() => setOpen(!open)}
          >
            <Icon icon="solar:text-square-linear" />
          </Button>
        ) : null}
        {isHere ? (
          <Button
            size="icon"
            variant="ghost"
            className="aria-pressed:bg-accent size-9 rounded-full [&_svg]:size-4.5"
            aria-pressed={on.isMuted}
            aria-label={on.isMuted ? t("Unmute") : t("Mute")}
            title={on.isMuted ? t("Unmute") : t("Mute")}
            onClick={() => mute(!on.isMuted)}
          >
            <Icon
              icon={
                on.isMuted
                  ? "solar:microphone-3-off-bold"
                  : "solar:microphone-3-linear"
              }
            />
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="rounded-full"
            isLoading={take.isPending}
            onClick={() => take.mutate(call.id)}
          >
            {isAi ? t("Take over") : t("Rejoin")}
          </Button>
        )}
        <Button
          size="icon"
          variant="destructive"
          className="size-9 rounded-full [&_svg]:size-4.5"
          aria-label={t("Hang up")}
          title={t("Hang up")}
          onClick={() => end.mutate(call.id)}
        >
          <Icon icon="solar:end-call-bold" />
        </Button>
      </div>
      {open ? (
        <div className="custom-scrollbar flex max-h-56 flex-col-reverse overflow-y-auto border-t px-3 py-2.5">
          <CallLines lines={call.lines} customer={call.contact.name} />
        </div>
      ) : null}
    </section>
  );
}

function Clock({ since }: { since: string | null }) {
  const now = useNow(1_000);
  return since
    ? callLength(Math.max(0, (now - Date.parse(since)) / 1000))
    : null;
}
