"use client";

import type {
  TActionType,
  TAutomation,
  TAutomationAction,
  TAutomationCondition,
  TAutomationTrigger,
  TConditionField,
  TContactRef,
  TFollows,
  TPost,
} from "@palaloe/contracts";
import { useState } from "react";
import { AccountTag } from "@/components/account-tag";
import { Icon } from "@/components/icon";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { useTeam } from "@/components/inbox/handler";
import { Dot, StageBadge, TagBadge } from "@/components/labels";
import { logoOf } from "@/constants/platforms";
import { inWords, t } from "@/i18n";
import { useChannels } from "@/services/channels";
import { useDealStage } from "@/services/deals";
import { cn } from "@/utils/classname";

/** What each trigger, condition and action is called and looks like. */

type TLook = { icon: string; label: string };

export const TRIGGERS = inWords((): Record<TAutomationTrigger, TLook> => ({
  comment: { icon: "solar:chat-square-like-linear", label: t("New comment") },
  "first-message": {
    icon: "solar:hand-shake-linear",
    label: t("First message"),
  },
  message: { icon: "solar:chat-round-dots-linear", label: t("Any message") },
  "missed-call": {
    icon: "solar:phone-calling-linear",
    label: t("Missed call"),
  },
  stage: { icon: "solar:flag-linear", label: t("Stage changed") },
  tag: { icon: "solar:tag-linear", label: t("Tag added") },
  "deal-stage": {
    icon: "solar:round-arrow-right-linear",
    label: t("Deal moved"),
  },
  "deal-won": { icon: "solar:cup-star-linear", label: t("Deal won") },
  "deal-lost": { icon: "solar:close-circle-linear", label: t("Deal lost") },
}));

/** `is` and `not`: how it reads one way and the other. */
export const CONDITIONS = inWords(
  (): Record<TConditionField, TLook & { is: string; not: string }> => ({
    words: {
      icon: "solar:text-field-linear",
      label: t("Words"),
      is: t("any of"),
      not: t("none of"),
    },
    post: {
      icon: "solar:gallery-minimalistic-linear",
      label: t("Post"),
      is: t("is"),
      not: t("isn't"),
    },
    account: {
      icon: "solar:plug-circle-linear",
      label: t("Account"),
      is: t("is"),
      not: t("isn't"),
    },
    hours: {
      icon: "solar:clock-circle-linear",
      label: t("Time"),
      is: t("during"),
      not: t("outside"),
    },
    stage: {
      icon: "solar:flag-linear",
      label: t("Stage"),
      is: t("is"),
      not: t("isn't"),
    },
    tag: {
      icon: "solar:tag-linear",
      label: t("Tag"),
      is: t("any of"),
      not: t("none of"),
    },
    follows: {
      icon: "tabler:brand-instagram",
      label: t("Instagram follow"),
      is: t("is"),
      not: t("isn't"),
    },
    "deal-stage": {
      icon: "solar:round-arrow-right-linear",
      label: t("Deal stage"),
      is: t("is"),
      not: t("isn't"),
    },
  }),
);

export const FOLLOW_LABEL = inWords((): Record<TFollows, string> => ({
  us: t("They follow us"),
  them: t("We follow them"),
  both: t("We follow each other"),
}));

export const ACTIONS = inWords((): Record<TActionType, TLook> => ({
  message: { icon: "solar:plain-2-linear", label: t("Send a message") },
  comment: {
    icon: "solar:chat-square-line-linear",
    label: t("Reply under the comment"),
  },
  notify: { icon: "solar:bell-linear", label: t("Tell someone") },
  stage: { icon: "solar:flag-linear", label: t("Move to a stage") },
  tag: { icon: "solar:tag-linear", label: t("Add tags") },
  untag: { icon: "solar:tag-linear", label: t("Remove tags") },
  assign: { icon: "solar:user-check-rounded-linear", label: t("Assign to") },
  hand: { icon: "solar:transfer-horizontal-linear", label: t("Hand over to") },
  deal: { icon: "solar:hand-money-linear", label: t("Add a deal") },
  task: { icon: "solar:check-circle-linear", label: t("Add a task") },
}));

/** When a task of an automation is due. */
export const inDays = (days: number) =>
  days === 0
    ? t("that day")
    : days === 1
      ? t("a day later")
      : t("{n} days later", { n: days });

/** Monday first, as the week goes; Sunday is 0 to a computer. */
export const DAYS = inWords(
  () =>
    [
      [1, t("Mon")],
      [2, t("Tue")],
      [3, t("Wed")],
      [4, t("Thu")],
      [5, t("Fri")],
      [6, t("Sat")],
      [0, t("Sun")],
    ] as const,
);

/** "Mon–Fri", "Sat, Sun", or nothing for every day. */
export function daysIn(days: number[]): string {
  if (days.length === 7) return "";
  const on = DAYS().map(([day]) => days.includes(day));
  const first = on.indexOf(true);
  const last = on.lastIndexOf(true);
  const names = DAYS().map(([, name]) => name);
  return last - first >= 2 && on.slice(first, last + 1).every(Boolean)
    ? `${names[first]}–${names[last]}`
    : names.filter((_, i) => on[i]).join(", ");
}

/** A post by its picture. */
export function PostPicture({
  post,
  className,
}: {
  post: TPost | undefined;
  className?: string;
}) {
  // The platform's own address of one stops working after a few days.
  const [isGone, setIsGone] = useState(false);
  return (
    <span
      title={post?.caption || undefined}
      className={cn(
        "bg-muted text-muted-foreground grid shrink-0 place-items-center overflow-hidden rounded-lg",
        className,
      )}
    >
      {post?.picture && !isGone ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={post.picture}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setIsGone(true)}
          className="size-full object-cover"
        />
      ) : (
        <Icon icon="solar:gallery-linear" className="size-4" aria-hidden />
      )}
    </span>
  );
}

export function AccountName({ id }: { id: string }) {
  const account = useChannels().data?.find((one) => one.id === id);
  if (!account)
    return <span className="text-subtle-foreground">{t("Gone")}</span>;
  return (
    <span
      title={account.canSend ? undefined : t("Not connected")}
      className={cn(
        "flex min-w-0 items-center gap-1.5",
        !account.canSend && "opacity-45",
      )}
    >
      <Icon icon={logoOf(account)} className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{account.name}</span>
    </span>
  );
}

/** A stage of the deals, by its colour and name. */
export function DealStageBadge({
  id,
  className,
}: {
  id: string;
  className?: string;
}) {
  const stage = useDealStage(id);
  return (
    <span className={cn("flex min-w-0 items-center gap-2 text-sm", className)}>
      <Dot colour={stage?.colour} />
      <span className="truncate">{stage?.name ?? t("Gone")}</span>
    </span>
  );
}

const Word = ({ children }: { children: string }) => (
  <span className="bg-muted rounded-2xl rounded-bl-md px-2.5 py-0.5 text-sm">
    {children}
  </span>
);

/** One condition as it is read on a card. */
export function ConditionLine({
  one,
  posts,
}: {
  one: TAutomationCondition;
  posts: TPost[];
}) {
  const { is, not } = CONDITIONS()[one.field];
  return (
    <span className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      {one.is && one.field !== "hours" ? null : (
        <span className="text-xs">{one.is ? is : not}</span>
      )}
      {one.field === "words" ? (
        one.values.map((word) => <Word key={word}>{word}</Word>)
      ) : one.field === "post" ? (
        one.values.map(({ channelId, id }) => (
          <PostPicture
            key={id}
            post={posts.find(
              (post) => post.id === id && post.channelId === channelId,
            )}
            className="size-9"
          />
        ))
      ) : one.field === "account" ? (
        one.values.map((id) => <AccountName key={id} id={id} />)
      ) : one.field === "stage" ? (
        one.values.map((id) => <StageBadge key={id} id={id} />)
      ) : one.field === "tag" ? (
        one.values.map((tag) => <TagBadge key={tag} name={tag} />)
      ) : one.field === "deal-stage" ? (
        one.values.map((id) => <DealStageBadge key={id} id={id} />)
      ) : one.field === "follows" ? (
        <span className="flex min-w-0 items-center gap-1.5">
          <Icon
            icon="tabler:brand-instagram"
            className="size-3.5 shrink-0"
            aria-hidden
          />
          {one.values.map((who) => FOLLOW_LABEL()[who]).join(` ${t("or")} `)}
        </span>
      ) : (
        <span className="tabular-nums">
          {one.from}–{one.to}
          {daysIn(one.days) ? `, ${daysIn(one.days)}` : null}
        </span>
      )}
    </span>
  );
}

/** Whoever is told of it, and where. */
export function Told({
  person,
  channelId,
}: {
  person: TContactRef | undefined;
  channelId: string;
}) {
  const account = useChannels().data?.find(({ id }) => id === channelId);
  if (!person)
    return <span className="text-subtle-foreground">{t("Gone")}</span>;
  return (
    <span className="text-foreground flex min-w-0 items-center gap-1.5 text-sm">
      <ContactAvatar
        name={person.name}
        src={person.avatarUrl}
        size={18}
        className="text-[8px]!"
      />
      <span className="truncate">{person.name}</span>
      {account ? (
        <Icon
          icon={logoOf(account)}
          className="size-3.5 shrink-0"
          aria-label={account.name}
        />
      ) : null}
      <AccountTag accountId={channelId} size="mini" />
    </span>
  );
}

/** One action as it is read on a card: what is sent looks like it was. */
export function ActionLine({
  one,
  people,
}: {
  one: TAutomationAction;
  people: TContactRef[];
}) {
  const team = useTeam();
  if (one.type === "message" || one.type === "notify")
    return (
      <span className="flex min-w-0 flex-col gap-1.5">
        {one.type === "notify" ? (
          <span className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <Icon
              icon={ACTIONS().notify.icon}
              className="size-4 shrink-0"
              aria-label={ACTIONS().notify.label}
            />
            {one.to.map(({ contactId, channelId }) => (
              <Told
                key={`${contactId}-${channelId}`}
                person={people.find(({ id }) => id === contactId)}
                channelId={channelId}
              />
            ))}
          </span>
        ) : null}
        <span className="bg-brand-soft line-clamp-3 w-fit max-w-full rounded-2xl rounded-br-md px-3 py-1.5 text-sm break-words whitespace-pre-wrap">
          {one.text}
        </span>
      </span>
    );
  const { icon, label } = ACTIONS()[one.type];
  return (
    <span className="text-muted-foreground flex min-w-0 items-center gap-2 text-sm">
      <Icon icon={icon} className="size-4 shrink-0" aria-label={label} />
      {one.type === "comment" ? (
        <span className="truncate">{one.text}</span>
      ) : one.type === "stage" ? (
        <StageBadge id={one.stageId} className="text-foreground" />
      ) : one.type === "deal" ? (
        <DealStageBadge id={one.stageId} className="text-foreground" />
      ) : one.type === "task" ? (
        <span className="min-w-0 truncate">
          <span className="text-foreground">{one.title}</span>{" "}
          {inDays(one.days)}
        </span>
      ) : one.type === "tag" || one.type === "untag" ? (
        <span
          className={cn(
            "flex min-w-0 flex-wrap gap-1",
            one.type === "untag" && "line-through",
          )}
        >
          {one.tags.map((tag) => (
            <TagBadge key={tag} name={tag} />
          ))}
        </span>
      ) : (
        <span className="text-foreground truncate">
          {one.type === "hand"
            ? one.to === "AI"
              ? t("The AI")
              : t("The team")
            : (team.find(({ id }) => id === one.userId)?.fullName ?? t("Gone"))}
        </span>
      )}
    </span>
  );
}

export type TDraft = Pick<TAutomation, "trigger" | "conditions" | "actions">;

/** The time where whoever sets it up is. */
export const zoneHere = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** To start from: the hard part of the first one is to think of it. */
export const starters = (): { label: string; draft: TDraft }[] => [
  {
    label: t("Answer “price?” with a DM"),
    draft: {
      trigger: "comment",
      conditions: [
        {
          field: "words",
          is: true,
          values: [t("price"), t("order|a word a customer may write")],
        },
      ],
      actions: [
        {
          type: "message",
          text: t("Hi {name}! Shall I put one aside for you?"),
        },
        { type: "comment", text: t("Check your DMs 💌") },
      ],
    },
  },
  {
    label: t("Greet new customers"),
    draft: {
      trigger: "first-message",
      conditions: [],
      actions: [
        { type: "message", text: t("Hi {name}, thanks for writing to us!") },
      ],
    },
  },
  {
    label: t("Follow up on every deal"),
    draft: {
      trigger: "deal-stage",
      conditions: [],
      actions: [
        {
          type: "task",
          title: t("Ask {name} about it"),
          days: 3,
          userId: null,
        },
      ],
    },
  },
  {
    label: t("Say when you're back"),
    draft: {
      trigger: "message",
      conditions: [
        {
          field: "hours",
          is: false,
          from: "09:00",
          to: "17:00",
          days: [1, 2, 3, 4, 5],
          zone: zoneHere(),
        },
      ],
      actions: [
        {
          type: "message",
          text: t("We're closed right now, and back at 9 tomorrow morning."),
        },
      ],
    },
  },
  {
    label: t("Write back after a missed call"),
    draft: {
      trigger: "missed-call",
      conditions: [],
      actions: [
        {
          type: "message",
          text: t("Sorry we missed your call, {name}. How can we help?"),
        },
      ],
    },
  },
];
