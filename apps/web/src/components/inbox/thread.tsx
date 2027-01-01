"use client";

import {
  CRM_DELETE_WINDOW_MS,
  CRM_EDIT_WINDOW_MS,
  CRM_TEAM_REACTION_SENDER,
  isPublicPlatform,
  isViaPhone,
  textMaxOf,
  type TDiscordTaggable,
} from "@palaloe/contracts";
import { AccountTag } from "@/components/account-tag";
import { Icon } from "@/components/icon";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Fragment, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { StagePicker, TagPicker } from "@/components/labels";
import {
  CustomerOrders,
  useContactCustomer,
} from "@/components/customer/customer-orders";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PLATFORM_META, logoOf } from "@/constants/platforms";
import { said, t, tn } from "@/i18n";
import {
  type TChat,
  type TChatMessage,
  useChangeMessage,
  useClearMessages,
  useReact,
  useSendMessage,
  useSetHandling,
  useTyping,
} from "@/services/inbox";
import { useChannels } from "@/services/channels";
import { useSortContact } from "@/services/labels";
import { useAiTyping } from "@/services/inbox/live";
import { useNow } from "@/hooks/use-now";
import { useFill } from "@/services/variables";
import { useAuth, useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { money } from "@/utils/format";
import { BEHAVIOUR, addressOf, aiOff, replyLock } from "./channels";
import { Composer } from "./composer";
import { ContactAvatar } from "./contact-avatar";
import { CorrectAnswerDialog } from "./correct-answer-dialog";
import { CallButton } from "@/components/calls/call-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AiFill } from "@/components/records/ai-fill";
import { DealsOf, useAddDeal } from "@/components/records/deals";
import { Fact } from "@/components/records/fact";
import { TasksOf } from "@/components/records/tasks";
import { ClearMessagesDialog } from "./clear-messages-dialog";
import { EditMessageDialog } from "./edit-message-dialog";
import { SubjectMark, envelopeOf, subjectsOf } from "./email";
import { nativesOf } from "./send-native";
import { RoomGlyph } from "./discord/room";
import { NewThreadDialog } from "./discord/new-thread";
import { useSpot } from "@/services/discord";
import { formatDay, formatTime } from "./format";
import { HandlerBadge, useAgentName, useHandler, useTeamAt } from "./handler";
import {
  Message,
  TypingRow,
  Run,
  runsOf,
  sideName,
  useAiName,
  summaryOf,
} from "./message";
import type { MessageMenuActions } from "./message-action-menu";
import { useFollowEnd } from "./use-follow-end";

/** The number or handle, unless the contact is already named after it. */
export function addressLine(address: string | undefined, name: string) {
  const bare = (value: string) => value.replace(/^@/, "").toLowerCase();
  return address && bare(address) !== bare(name) ? address : undefined;
}

/** Stays at the top while its day goes by, so it is always clear when this was. */
function Day({ iso, children }: { iso: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col">
      <time
        dateTime={iso}
        className="bg-background/85 text-muted-foreground ring-border text-2xs sticky top-16.5 z-10 mx-auto mt-5 mb-1 flex h-6 items-center rounded-full px-2.5 font-medium ring-1 backdrop-blur-sm max-md:top-17.5"
      >
        {formatDay(iso)}
      </time>
      {children}
    </section>
  );
}

/** Where the team left off, when this chat was opened. */
function NewMark({ count }: { count: number }) {
  return (
    <p className="text-brand-text text-2xs mt-4 flex items-center gap-3 font-semibold">
      <span className="bg-brand/50 h-px flex-1" />
      {tn(count, "{n} new message", "{n} new messages")}
      <span className="bg-brand/50 h-px flex-1" />
    </p>
  );
}

/** Marks where the AI stopped and says why, in its own words. */
export function HandoffEvent({ reason }: { reason: string | null }) {
  return (
    <div className="mx-auto mt-4 mb-1 flex max-w-md flex-col items-center gap-0.5 px-4 text-center">
      <p className="text-destructive flex items-center gap-1.5 text-xs font-semibold">
        <Icon
          icon="solar:danger-circle-bold"
          className="size-3.5 shrink-0"
          aria-hidden
        />
        {t("The AI handed this over")}
      </p>
      {reason ? (
        <p className="text-muted-foreground text-xs text-balance break-words">
          {reason}
        </p>
      ) : null}
    </div>
  );
}

function DetailsSection({
  title,
  count,
  action,
  children,
}: {
  title: string;
  count?: number;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 border-t px-4 pt-4 pb-5">
      <div className="flex h-5 items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">
          {title}
          {count ? (
            <span className="text-subtle-foreground ml-1.5 font-normal tabular-nums">
              {count}
            </span>
          ) : null}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

const NOBODY = "nobody";

/** Messages in stretches of one day each. */
function byDay(messages: TChatMessage[]) {
  const days: TChatMessage[][] = [];
  let last = "";
  for (const message of messages) {
    const day = new Date(message.createdAt).toDateString();
    if (day === last) days.at(-1)!.push(message);
    else days.push([message]);
    last = day;
  }
  return days;
}

/** An open chat: header, flat messages, composer, and the customer's details. */
export function Thread({
  chat,
  onClose,
  onOpenChat,
}: {
  chat: TChat;
  onClose: () => void;
  /** To another chat, as a thread that was started here. */
  onOpenChat?: (id: string) => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const may = useMay();
  const canReply = may("inbox", "edit");
  const team = useTeamAt(chat.channelId);
  const sortContact = useSortContact();
  const fill = useFill(chat);
  const agentName = useAgentName();
  const aiName = useAiName();

  const { contact, messages, platform } = chat;
  const behaviour = BEHAVIOUR[platform];
  const customerName = contact?.name ?? t("Unknown");
  const avatarUrl = contact?.avatarUrl;
  // Many people under one name: it has no stage and no orders, and the AI only
  // where it was let in.
  const isGroup = !!contact?.isGroup;
  /** A channel of a server: everyone's, so nobody takes it or ends it. */
  const isChannel = isGroup && platform === "DISCORD";
  const spot = useSpot(chat);
  const title = spot?.room.name ?? customerName;
  const isWithoutAi = platform === "SHOPEE" || (isGroup && !!aiOff(chat));
  const handler = useHandler(chat);
  const { data: channels } = useChannels();
  const channel = channels?.find(({ id }) => id === chat.channelId);
  const locked = canReply
    ? (replyLock(chat, channel) ??
      (spot && !spot.room.canWrite
        ? t("The bot may not write here. Allow it in Discord.")
        : null))
    : true;
  const { label: platformLabel } = PLATFORM_META[platform];
  const logo = logoOf(chat.channel ?? { type: platform });
  const subtitle = spot
    ? [
        spot.server.name,
        spot.room.id === spot.channel.id ? null : `#${spot.channel.name}`,
        spot.room.topic,
      ]
        .filter(Boolean)
        .join(" · ")
    : (addressLine(addressOf(chat), customerName) ?? platformLabel);
  const { data: customer } = useContactCustomer(
    isGroup ? undefined : contact?.id,
  );
  const aiTyping = useAiTyping(chat.id);
  const newDeal = useAddDeal({ contact: contact ?? undefined });

  const send = useSendMessage(chat.id);
  const reactTo = useReact(chat.id);
  const change = useChangeMessage(chat.id);
  const typing = useTyping(chat.id);
  const now = useNow();
  const setHandling = useSetHandling(chat);
  const clearMessages = useClearMessages();

  const [replyingTo, setReplyingTo] = useState<TChatMessage | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [editing, setEditing] = useState<TChatMessage | null>(null);
  const [deleting, setDeleting] = useState<TChatMessage | null>(null);
  const [correcting, setCorrecting] = useState<TChatMessage | null>(null);
  const [threading, setThreading] = useState<TChatMessage | null>(null);
  const [onSheet, setOnSheet] = useState(false);
  const [showDetails, setShowDetails] = useState(
    searchParams.get("sidebar") !== "false",
  );

  const days = useMemo(() => byDay(messages), [messages]);
  const subjects = useMemo(() => subjectsOf(messages), [messages]);
  // What was new when it was opened stays marked, though opening it reads it.
  const [unread, setUnread] = useState<{ count: number; from: string | null }>({
    count: chat.unreadCount,
    from: null,
  });
  if (unread.count > 0 && !unread.from) {
    const theirs = messages.filter(({ sender }) => sender === "USER");
    const first = theirs[theirs.length - unread.count - 1]
      ? theirs[theirs.length - unread.count]
      : undefined;
    if (first) setUnread({ count: unread.count, from: first.id });
    // All of it is new: a mark on top of that would say nothing.
    else if (theirs.length === unread.count)
      setUnread({ count: 0, from: null });
  }

  const { scrollRef, contentRef, onScroll, away, jumpToEnd } = useFollowEnd();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const toggleDetails = () => {
    const next = !showDetails;
    setShowDetails(next);
    const params = new URLSearchParams(searchParams.toString());
    if (next) params.delete("sidebar");
    else params.set("sidebar", "false");
    window.history.replaceState(null, "", `${pathname}?${params.toString()}`);
  };

  const scrollToMessage = (id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlighted(id);
    setTimeout(() => setHighlighted(null), 1800);
  };

  const takeOver = () =>
    setHandling.mutate({ status: "AGENT_HANDLED", assignedTo: user.id });
  const giveToAi = () => setHandling.mutate({ status: "AI_HANDLED" });
  const endChat = () => {
    const { status, assignedTo } = chat;
    setHandling.mutate(
      { status: "RESOLVED" },
      {
        onSuccess: () =>
          toast.success(t("Chat ended"), {
            action: {
              label: t("Undo"),
              onClick: () => setHandling.mutate({ status, assignedTo }),
            },
          }),
      },
    );
  };

  const actionsFor = (msg: TChatMessage): MessageMenuActions => ({
    canReply:
      behaviour.quotes && !locked && !msg.isDeleted && !msg.isOptimistic,
    canReact:
      behaviour.reactions &&
      canReply &&
      !msg.isOptimistic &&
      !!msg.externalMessageId &&
      !msg.isDeleted,
    activeEmoji: msg.reactions?.find(
      (r) => r.senderId === CRM_TEAM_REACTION_SENDER,
    )?.emoji,
    copyText:
      msg.isDeleted ||
      msg.mediaType === "location" ||
      msg.mediaType === "contacts"
        ? ""
        : msg.content,
    onReply: () => {
      setReplyingTo(msg);
      textareaRef.current?.focus();
    },
    onReact: (emoji) => reactTo.mutate({ message: msg, emoji }),
    ...(canThread && msg.externalMessageId && !msg.isDeleted
      ? { onThread: () => setThreading(msg) }
      : {}),
    ...(msg.link
      ? {
          link: { href: msg.link, channel: PLATFORM_META[platform].label },
        }
      : {}),
    ...changesTo(msg),
  });
  const canThread =
    !!onOpenChat &&
    !locked &&
    (spot?.room.kind === "text" || spot?.room.kind === "announcement");
  /** Who can be tagged at once: whoever spoke here, the last one first. */
  const tags = useMemo(() => {
    if (!spot) return null;
    const recent = new Map<string, TDiscordTaggable>();
    for (const { authorId, authorName, discord } of messages.toReversed()) {
      const id = /^discord:(\d+)$/.exec(authorId ?? "")?.[1];
      if (!id || !authorName || recent.has(id)) continue;
      recent.set(id, {
        kind: "person",
        id,
        name: authorName,
        handle: null,
        isBot: !!discord?.isBot,
        colour: null,
      });
    }
    return {
      channelId: chat.channelId,
      server: spot.server,
      roomId: spot.room.id,
      recent: [...recent.values()],
    };
  }, [spot, messages, chat.channelId]);
  /** What its platform still lets us do about one we sent: Discord and Threads, for ever. */
  function changesTo(msg: TChatMessage) {
    const isOurs = msg.sender !== "USER" && !msg.isOptimistic && !msg.isDeleted;
    const isAnyTime = platform === "DISCORD" || platform === "THREADS";
    const canChange = isAnyTime || (chat.channel && isViaPhone(chat.channel));
    if (!isOurs || locked || !canChange) return {};
    const age = isAnyTime ? 0 : now - Date.parse(msg.createdAt);
    const isText =
      // Threads takes back what was said, and changes nothing of it.
      platform !== "THREADS" &&
      !msg.mediaUrl &&
      !msg.native &&
      !!msg.externalMessageId;
    return {
      ...(isText && age < CRM_EDIT_WINDOW_MS
        ? { onEdit: () => setEditing(msg) }
        : {}),
      ...(age < CRM_DELETE_WINDOW_MS
        ? { onDelete: () => setDeleting(msg) }
        : {}),
    };
  }

  /** What the customer had asked when this reply was written. */
  const questionBefore = (msg: TChatMessage) => {
    const before = messages.slice(0, messages.indexOf(msg));
    const lastReply = before.findLastIndex((m) => m.sender !== "USER");
    const asked = before.slice(lastReply + 1).map((m) => m.content.trim());
    return asked.filter(Boolean).join(" ");
  };

  const { escalationMessageId, escalationReason, escalationResolved } = chat;
  const handedOver =
    chat.status === "ESCALATED" || (!!escalationReason && !escalationResolved);
  const handoffId = handedOver ? escalationMessageId : null;

  const sortBy = (changes: { stageId?: string; tags?: string[] }) => {
    if (contact) sortContact.mutate({ id: contact.id, ...changes });
  };

  /** Takes it, ends it or opens it again: whichever it is waiting for. */
  const handle =
    !canReply ||
    (isChannel && handler.kind !== "escalated") ? null : handler.kind ===
      "mine" ? (
      <Button size="sm" className="rounded-lg max-md:h-9" onClick={endChat}>
        <Icon icon="solar:check-linear" className="size-3.5" aria-hidden />
        {t("End chat")}
      </Button>
    ) : (
      <Button
        size="sm"
        variant={
          handler.kind === "escalated" ||
          (handler.kind === "nobody" && !isGroup)
            ? "default"
            : "outline"
        }
        className="rounded-lg max-md:h-9"
        onClick={takeOver}
      >
        {handler.kind === "ended" ? t("Reopen") : t("Take over")}
      </Button>
    );

  const details = (
    <>
      <div className="flex flex-col items-center px-4 pt-6 pb-4 text-center">
        {spot && !avatarUrl ? (
          <span className="bg-muted text-muted-foreground grid size-18 place-items-center rounded-3xl">
            <RoomGlyph kind={spot.room.kind} className="size-8" />
          </span>
        ) : (
          <ContactAvatar
            name={customerName}
            src={avatarUrl}
            isGroup={isGroup}
            size={72}
          />
        )}
        <h2 className="mt-2.5 max-w-full text-sm font-semibold break-words">
          {title}
        </h2>
        <p className="text-muted-foreground flex max-w-full items-center gap-1.5 text-xs">
          <Icon
            icon={logo}
            className="size-3.5 shrink-0"
            aria-label={platformLabel}
          />
          <AccountTag accountId={chat.channelId} />
          <span className="truncate tabular-nums">
            {spot?.server.name ?? subtitle}
          </span>
        </p>
        {spot?.room.topic ? (
          <p className="text-muted-foreground mt-2 text-xs break-words">
            {spot.room.topic}
          </p>
        ) : null}
        {contact && !isGroup ? (
          <div className="mt-3 empty:hidden">
            <AiFill contact={contact} />
          </div>
        ) : null}
      </div>

      {handedOver ? (
        <DetailsSection title={t("Handed over by the AI")}>
          <p className="text-sm break-words">
            {escalationReason
              ? said(escalationReason)
              : t("It gave no reason.")}
          </p>
          {chat.escalatedAt ? (
            <p className="text-subtle-foreground text-xs">
              {formatDay(chat.escalatedAt)}, {formatTime(chat.escalatedAt)}
            </p>
          ) : null}
        </DetailsSection>
      ) : null}

      <DetailsSection
        title={isGroup ? t("Chat") : t("Contact")}
        action={
          isGroup || !contact || !may("contacts") ? null : (
            <Link
              href={`/contacts/${contact.id}`}
              className="text-muted-foreground hover:text-foreground touch:-my-3 touch:-mr-3 touch:p-3 text-xs font-medium transition-colors"
            >
              {t("Open")}
            </Link>
          )
        }
      >
        <dl className="flex flex-col gap-1">
          <Fact label={t("Assigned to")}>
            <Select
              disabled={!canReply}
              value={chat.assignedTo ?? NOBODY}
              onValueChange={(value) =>
                setHandling.mutate({
                  status: chat.status,
                  assignedTo: value === NOBODY ? null : value,
                })
              }
            >
              <SelectTrigger
                className="hover:bg-accent data-[state=open]:bg-accent touch:h-10 h-7 w-auto max-w-full border-0 bg-transparent px-2 shadow-none"
                aria-label={t("Assigned to")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NOBODY}>{t("Nobody yet")}</SelectItem>
                {team.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.id === user.id
                      ? t("{name} (you)", { name: person.fullName })
                      : person.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Fact>
          {isGroup ? null : (
            <>
              <Fact label={t("Stage")}>
                <StagePicker
                  label={t("Stage")}
                  value={contact?.stageId ?? null}
                  onChange={(stageId) => sortBy({ stageId })}
                />
              </Fact>
              <Fact label={t("Tags")}>
                <TagPicker
                  value={contact?.tags ?? []}
                  onChange={(tags) => sortBy({ tags })}
                  className="px-2"
                />
              </Fact>
            </>
          )}
        </dl>
      </DetailsSection>

      {contact && !isGroup && may("deals") ? (
        <DetailsSection title={t("Deals")} action={newDeal.button}>
          <DealsOf contactId={contact.id} />
        </DetailsSection>
      ) : null}
      {contact && !isGroup && may("tasks") ? (
        <DetailsSection title={t("Tasks")}>
          <TasksOf contactId={contact.id} />
        </DetailsSection>
      ) : null}

      {contact && !isGroup && customer?.connected !== false ? (
        <DetailsSection
          title={t("Orders")}
          count={customer?.orderCount}
          action={
            customer?.paidTotal ? (
              <span className="text-muted-foreground text-xs tabular-nums">
                {t("{amount} paid", {
                  amount: money(
                    customer.paidTotal.amount,
                    customer.paidTotal.currency,
                  ),
                })}
              </span>
            ) : null
          }
        >
          <CustomerOrders contactId={contact.id} name={customerName} />
        </DetailsSection>
      ) : null}
    </>
  );

  return (
    <div className="flex h-full min-h-0 w-full">
      {/* The chat goes by behind its name and the reply box, which stay. */}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="custom-scrollbar min-w-0 flex-1 overflow-y-auto"
      >
        <div ref={contentRef} className="flex min-h-full flex-col">
          <header className="page-bar bg-background/85 sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b px-2.5 backdrop-blur-md max-md:h-15 max-md:gap-1 max-md:px-1.5 sm:pr-3 lg:pl-4">
            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground max-md:text-foreground size-7 max-md:rounded-full lg:hidden"
              aria-label={t("Back to chats")}
              onClick={onClose}
            >
              <Icon
                icon="solar:arrow-left-linear"
                className="size-4 max-md:size-6"
              />
            </Button>
            {/* On a phone the name is what opens the details. */}
            <button
              type="button"
              aria-label={t("Details of {name}", { name: customerName })}
              onClick={() => setOnSheet(true)}
              className="active:bg-accent focus-visible:ring-ring/50 absolute inset-y-1.5 right-24 left-12 rounded-xl focus-visible:ring-2 focus-visible:outline-none md:hidden"
            />
            {spot ? (
              <span className="bg-muted text-muted-foreground pointer-events-none relative grid size-9 shrink-0 place-items-center rounded-xl max-md:size-10">
                <RoomGlyph kind={spot.room.kind} className="size-5" />
              </span>
            ) : (
              <ContactAvatar
                name={customerName}
                src={avatarUrl}
                isGroup={isGroup}
                size={36}
                className="pointer-events-none relative max-md:size-10!"
              />
            )}
            <div className="pointer-events-none relative flex min-w-0 flex-1 flex-col max-md:pl-2">
              <div className="flex min-w-0 items-center gap-2">
                <h1 className="truncate text-[0.9375rem] leading-5 font-semibold max-md:text-base">
                  {title}
                </h1>
                {(isGroup && handler.kind === "nobody") ||
                (isChannel &&
                  !["ai", "escalated"].includes(handler.kind)) ? null : (
                  <HandlerBadge
                    handler={handler}
                    className="text-2xs hidden h-4 max-w-32 rounded-sm px-1 sm:inline-flex [&>svg]:size-2.5!"
                  />
                )}
              </div>
              <p className="text-subtle-foreground flex min-w-0 items-center gap-1 text-xs leading-4 whitespace-nowrap">
                <Icon
                  icon={logo}
                  className="size-3 shrink-0"
                  aria-label={platformLabel}
                />
                <AccountTag accountId={chat.channelId} className="h-3.5" />
                <span className="truncate tabular-nums">{subtitle}</span>
                {customer && customer.orderCount > 0 ? (
                  <span className="tabular-nums">
                    · {tn(customer.orderCount, "{n} order", "{n} orders")}
                  </span>
                ) : null}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <span className="mr-1 max-md:hidden">{handle}</span>

              {platform === "WHATSAPP" && !isGroup && may("calls", "edit") ? (
                <CallButton
                  chatId={chat.id}
                  name={customerName}
                  channel={channel}
                />
              ) : null}
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground aria-pressed:bg-accent aria-pressed:text-foreground hidden size-7 xl:inline-flex"
                title={showDetails ? t("Hide details") : t("Show details")}
                aria-label={t("Customer details")}
                aria-pressed={showDetails}
                onClick={toggleDetails}
              >
                <Icon icon="solar:panel-right-linear" />
              </Button>
              <Sheet open={onSheet} onOpenChange={setOnSheet}>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground size-7 max-md:hidden xl:hidden"
                    title={t("Customer details")}
                    aria-label={t("Customer details")}
                  >
                    <Icon icon="solar:panel-right-linear" />
                  </Button>
                </SheetTrigger>
                <SheetContent
                  side="right"
                  className="w-80 max-w-[88vw] overflow-y-auto p-0"
                >
                  <SheetTitle className="sr-only">
                    {t("Customer details")}
                  </SheetTitle>
                  <SheetDescription className="sr-only">
                    {t("Contact, orders and what the AI learned")}
                  </SheetDescription>
                  {details}
                </SheetContent>
              </Sheet>

              {canReply ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground size-7 max-md:rounded-full"
                      title={t("More")}
                      aria-label={t("Conversation options")}
                    >
                      <Icon
                        icon="solar:menu-dots-bold"
                        className="size-4 max-md:size-5.5"
                      />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    {isGroup && isWithoutAi ? null : (
                      <>
                        <DropdownMenuLabel className="text-muted-foreground text-xs font-medium">
                          {t("Who replies")}
                        </DropdownMenuLabel>
                        <DropdownMenuRadioGroup
                          value={chat.status === "AI_HANDLED" ? "ai" : "you"}
                          onValueChange={(value) =>
                            value === "ai" ? giveToAi() : takeOver()
                          }
                        >
                          <DropdownMenuRadioItem
                            value="ai"
                            disabled={!!aiOff(chat)}
                          >
                            {t("The AI")}
                          </DropdownMenuRadioItem>
                          <DropdownMenuRadioItem value="you">
                            {t("You")}
                          </DropdownMenuRadioItem>
                        </DropdownMenuRadioGroup>
                        <DropdownMenuSeparator />
                        {contact && !isGroup && may("contacts") ? (
                          <DropdownMenuItem asChild>
                            <Link href={`/contacts/${contact.id}`}>
                              <Icon
                                icon="solar:user-rounded-linear"
                                className="size-4"
                                aria-hidden
                              />
                              {t("Open contact")}
                            </Link>
                          </DropdownMenuItem>
                        ) : null}
                      </>
                    )}
                    {chat.status !== "RESOLVED" && !isChannel ? (
                      <DropdownMenuItem onSelect={endChat}>
                        <Icon
                          icon="solar:check-linear"
                          className="size-4"
                          aria-hidden
                        />
                        {t("End chat")}
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:bg-destructive-soft focus:text-destructive"
                      onSelect={() => setClearing(true)}
                    >
                      <Icon
                        icon="solar:trash-bin-minimalistic-linear"
                        className="size-4"
                        aria-hidden
                      />
                      {t("Delete messages")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
          </header>

          {/* A short chat sits at the bottom, next to the reply box. */}
          <div className="mx-auto flex w-full max-w-[47rem] flex-1 flex-col justify-end px-4 pb-2 sm:px-5">
            {days.map((day) => (
              <Day key={day[0].id} iso={day[0].createdAt}>
                {runsOf(
                  day,
                  (msg, next) =>
                    msg.id === handoffId ||
                    next.id === unread.from ||
                    subjects.has(next.id),
                ).map((run) => (
                  <Fragment key={run[0].id}>
                    {subjects.has(run[0].id) ? (
                      <SubjectMark>{subjects.get(run[0].id)!}</SubjectMark>
                    ) : null}
                    {run[0].id === unread.from ? (
                      <NewMark count={unread.count} />
                    ) : null}
                    <Run chat={chat} first={run[0]}>
                      {run.map((msg, i) => (
                        <Message
                          key={msg.id}
                          msg={msg}
                          agentName={agentName}
                          customerName={customerName}
                          markup={behaviour.markup}
                          inGroup={isGroup}
                          continued={i > 0}
                          continues={i < run.length - 1}
                          highlighted={highlighted === msg.id}
                          onQuotedClick={
                            msg.quotedMessageId
                              ? () => scrollToMessage(msg.quotedMessageId!)
                              : undefined
                          }
                          onCorrect={
                            msg.sender === "AI" &&
                            !msg.isDeleted &&
                            may("knowledge", "edit")
                              ? () => setCorrecting(msg)
                              : undefined
                          }
                          actions={actionsFor(msg)}
                        />
                      ))}
                    </Run>
                    {run.at(-1)!.id === handoffId ? (
                      <HandoffEvent
                        reason={escalationReason && said(escalationReason)}
                      />
                    ) : null}
                  </Fragment>
                ))}
              </Day>
            ))}
            {aiTyping ? <TypingRow /> : null}
          </div>

          <div className="from-background pointer-events-none sticky bottom-0 z-20 bg-linear-to-t from-55% to-transparent pt-5 *:pointer-events-auto">
            {away ? (
              <button
                type="button"
                onClick={jumpToEnd}
                className="bg-popover shadow-elevated text-muted-foreground hover:text-foreground animate-in fade-in slide-in-from-bottom-1 touch:h-10 touch:px-4 mx-auto mb-1.5 flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors"
              >
                <Icon
                  icon="solar:arrow-down-linear"
                  className="size-3.5"
                  aria-hidden
                />
                {t("Latest messages")}
              </button>
            ) : null}
            {canReply ? (
              <Composer
                conversationId={chat.id}
                platform={platform}
                placeholder={
                  locked
                    ? t("Replies are closed")
                    : chat.status === "AI_HANDLED" && !isGroup
                      ? t("Write to take over…")
                      : isGroup
                        ? t("Message {name}…", {
                            name:
                              spot && spot.room.kind !== "thread"
                                ? `#${title}`
                                : title,
                          })
                        : isPublicPlatform(platform)
                          ? t("Reply for everyone to read…")
                          : t("Write a reply…")
                }
                locked={locked}
                natives={nativesOf(chat)}
                handle={handle}
                envelope={
                  platform === "EMAIL" ? envelopeOf(messages) : undefined
                }
                onTyping={typing}
                tags={tags}
                fill={fill}
                aiReplying={chat.status === "AI_HANDLED"}
                hasAi={!isWithoutAi}
                aiOffReason={aiOff(chat)}
                onAiReplyingChange={(on) => (on ? giveToAi() : takeOver())}
                replyingTo={
                  replyingTo && {
                    name:
                      replyingTo.authorName ??
                      sideName(replyingTo.sender, customerName, aiName),
                    text: summaryOf(replyingTo),
                  }
                }
                onCancelReply={() => setReplyingTo(null)}
                onSend={(text, media, native, email, mentions) => {
                  jumpToEnd();
                  // One file per message: the text and the quote ride on the first.
                  send.mutate({
                    text,
                    media: media[0],
                    native,
                    quoted: replyingTo ?? undefined,
                    email,
                    mentions,
                  });
                  for (const file of media.slice(1))
                    send.mutate({ text: "", media: file });
                  setReplyingTo(null);
                }}
                textareaRef={textareaRef}
              />
            ) : null}
          </div>
        </div>
      </div>

      <aside
        aria-label={t("Customer details")}
        className={cn(
          "custom-scrollbar hidden w-72 shrink-0 overflow-y-auto border-l",
          showDetails && "xl:block",
        )}
      >
        {details}
      </aside>

      {newDeal.dialog}
      <ClearMessagesDialog
        open={clearing}
        onOpenChange={setClearing}
        onConfirm={async () => {
          await clearMessages.mutateAsync(chat.id);
          toast.success(t("Messages deleted"));
        }}
      />
      {editing ? (
        <EditMessageDialog
          text={editing.content}
          max={textMaxOf(platform)}
          onClose={() => setEditing(null)}
          onSave={(content) => change.mutate({ id: editing.id, content })}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("Delete for everyone?")}
        description={t("It goes from the customer's phone too.")}
        confirmLabel={t("Delete")}
        confirmVariant="destructive"
        onConfirm={() => {
          if (deleting) change.mutate({ id: deleting.id, content: null });
          setDeleting(null);
        }}
      />
      {threading ? (
        <NewThreadDialog
          channelId={chat.channelId}
          room={chat.externalId}
          message={threading}
          onClose={() => setThreading(null)}
          onOpened={onOpenChat!}
        />
      ) : null}
      {correcting ? (
        <CorrectAnswerDialog
          chatId={chat.id}
          message={correcting}
          question={questionBefore(correcting)}
          onClose={() => setCorrecting(null)}
        />
      ) : null}
    </div>
  );
}
