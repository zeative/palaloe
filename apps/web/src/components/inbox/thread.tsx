"use client";

import { CRM_TEAM_REACTION_SENDER } from "@palaloe/contracts";
import { Icon } from "@iconify/react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, useRef, useState } from "react";
import { toast } from "sonner";
import { ContactLabelBadge } from "@/components/contact-label-badge";
import {
  CustomerOrders,
  useContactCustomer,
} from "@/components/customer/customer-orders";
import { Badge } from "@/components/ui/badge";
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
import { PLATFORM_META } from "@/constants/platforms";
import {
  type TChat,
  type TChatMessage,
  useClearMessages,
  useReact,
  useSendMessage,
  useSetHandling,
} from "@/services/inbox";
import { useAiTyping } from "@/services/inbox/live";
import { useAuth } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { BEHAVIOUR, addressOf, aiOff, replyLock } from "./channels";
import { Composer } from "./composer";
import { ContactAvatar } from "./contact-avatar";
import { CorrectAnswerDialog } from "./correct-answer-dialog";
import { ClearMessagesDialog } from "./clear-messages-dialog";
import { formatDay, formatTime } from "./format";
import { HandlerBadge, useAgentName, useHandler, useTeam } from "./handler";
import {
  Message,
  TypingRow,
  isContinuation,
  sideName,
  summaryOf,
} from "./message";
import type { MessageMenuActions } from "./message-action-menu";
import { useFollowEnd } from "./use-follow-end";

/** The number or handle, unless the contact is already named after it. */
export function addressLine(address: string | undefined, name: string) {
  const bare = (value: string) => value.replace(/^@/, "").toLowerCase();
  return address && bare(address) !== bare(name) ? address : undefined;
}

function DayDivider({ iso }: { iso: string }) {
  return (
    <div className="text-2xs text-subtle-foreground flex items-center gap-3 px-4 pt-3 pb-1 font-medium">
      <span className="bg-border h-px flex-1" />
      <time dateTime={iso}>{formatDay(iso)}</time>
      <span className="bg-border h-px flex-1" />
    </div>
  );
}

/** Marks where the AI stopped and says why, in its own words. */
export function HandoffEvent({ reason }: { reason: string | null }) {
  return (
    <div className="mx-4 my-2.5 flex max-w-[44.5rem] items-start gap-2.5 rounded-lg border px-3 py-2">
      <Icon
        icon="lucide:arrow-left-right"
        className="text-destructive mt-0.5 size-4 shrink-0"
        aria-hidden
      />
      <div className="min-w-0 text-sm">
        <p className="font-medium">The AI handed this chat to the team</p>
        {reason ? (
          <p className="text-muted-foreground break-words">{reason}</p>
        ) : null}
      </div>
    </div>
  );
}

function DetailsSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2.5 border-t px-4 py-3.5">
      <div className="flex h-5 items-center justify-between">
        <h3 className="text-muted-foreground text-xs font-medium">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

const NOBODY = "nobody";

/** An open chat: header, flat messages, composer, and the customer's details. */
export function Thread({
  chat,
  onClose,
}: {
  chat: TChat;
  onClose: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const team = useTeam();
  const agentName = useAgentName();

  const { contact, messages, platform } = chat;
  const behaviour = BEHAVIOUR[platform];
  const customerName = contact?.name ?? "Unknown";
  const avatarUrl = contact?.avatarUrl;
  const handler = useHandler(chat);
  const locked = replyLock(chat);
  const { label: platformLabel, logo } = PLATFORM_META[platform];
  const subtitle = addressLine(addressOf(chat), customerName) ?? platformLabel;
  const { data: customer } = useContactCustomer(contact?.id);
  const aiTyping = useAiTyping(chat.id);

  const send = useSendMessage(chat.id);
  const reactTo = useReact(chat.id);
  const setHandling = useSetHandling(chat);
  const clearMessages = useClearMessages();

  const [replyingTo, setReplyingTo] = useState<TChatMessage | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [correcting, setCorrecting] = useState<TChatMessage | null>(null);
  const [showDetails, setShowDetails] = useState(
    searchParams.get("sidebar") !== "false",
  );

  const { scrollRef, contentRef, onScroll, away, jumpToEnd } = useFollowEnd();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const toggleDetails = () => {
    const next = !showDetails;
    setShowDetails(next);
    const params = new URLSearchParams(searchParams.toString());
    if (next) params.delete("sidebar");
    else params.set("sidebar", "false");
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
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
          toast.success(
            "Chat ended. It reopens when the customer writes again.",
            {
              action: {
                label: "Undo",
                onClick: () => setHandling.mutate({ status, assignedTo }),
              },
            },
          ),
      },
    );
  };

  const actionsFor = (msg: TChatMessage): MessageMenuActions => ({
    canReply:
      behaviour.quotes && !locked && !msg.isDeleted && !msg.isOptimistic,
    canReact:
      behaviour.reactions &&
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
  });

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

  const contactsHref = `/contacts?search=${encodeURIComponent(
    contact?.noWhatsapp ??
      contact?.instagramUsername ??
      contact?.marketplaceUsername ??
      customerName,
  )}${contact ? `&edit=${contact.id}` : ""}`;

  const details = (
    <>
      <div className="flex flex-col items-center px-4 pt-6 pb-4 text-center">
        <ContactAvatar name={customerName} src={avatarUrl} size={56} />
        <h2 className="mt-2.5 max-w-full text-sm font-semibold break-words">
          {customerName}
        </h2>
        <p className="text-muted-foreground flex max-w-full items-center gap-1.5 text-xs">
          <Icon
            icon={logo}
            className="size-3.5 shrink-0"
            aria-label={platformLabel}
          />
          <span className="truncate tabular-nums">{subtitle}</span>
        </p>
      </div>

      {handedOver ? (
        <DetailsSection title="Handed over by the AI">
          <p className="text-sm break-words">
            {escalationReason ?? "The AI passed this chat to the team."}
          </p>
          {chat.escalatedAt ? (
            <p className="text-subtle-foreground text-xs">
              {formatDay(chat.escalatedAt)}, {formatTime(chat.escalatedAt)}.
              Written by the AI: check it against the chat.
            </p>
          ) : null}
        </DetailsSection>
      ) : null}

      <DetailsSection
        title="Contact"
        action={
          <Link
            href={contactsHref}
            className="text-muted-foreground hover:text-foreground text-xs font-medium transition-colors"
          >
            Edit
          </Link>
        }
      >
        <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-y-2 text-sm">
          <dt className="text-muted-foreground">Assigned to</dt>
          <dd>
            <Select
              value={chat.assignedTo ?? NOBODY}
              onValueChange={(value) =>
                setHandling.mutate({
                  status: chat.status,
                  assignedTo: value === NOBODY ? null : value,
                })
              }
            >
              <SelectTrigger className="h-7 px-2" aria-label="Assigned to">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NOBODY}>Nobody yet</SelectItem>
                {team.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.id === user.id
                      ? `${person.fullName} (you)`
                      : person.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </dd>
          <dt className="text-muted-foreground">Lifecycle</dt>
          <dd>
            {contact?.label ? (
              <ContactLabelBadge label={contact.label} />
            ) : (
              <span className="text-subtle-foreground">Not set</span>
            )}
          </dd>
          <dt className="text-muted-foreground self-start">Tags</dt>
          <dd className="flex flex-wrap gap-1">
            {contact?.tags?.length ? (
              contact.tags.map((tag) => (
                <Badge key={tag} variant="secondary">
                  {tag}
                </Badge>
              ))
            ) : (
              <span className="text-subtle-foreground">None</span>
            )}
          </dd>
        </dl>
      </DetailsSection>

      {contact && customer?.connected !== false ? (
        <DetailsSection title="Orders">
          <CustomerOrders contactId={contact.id} />
        </DetailsSection>
      ) : null}
    </>
  );

  return (
    <div className="flex h-full min-h-0 w-full">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2.5 border-b pr-2.5 pl-2.5 lg:pl-4">
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground size-7 lg:hidden"
            aria-label="Back to chats"
            onClick={onClose}
          >
            <Icon icon="lucide:arrow-left" />
          </Button>
          <ContactAvatar name={customerName} src={avatarUrl} size={28} />
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-sm leading-[1.15rem] font-semibold">
                {customerName}
              </h1>
              <HandlerBadge
                handler={handler}
                className="text-2xs hidden h-4 max-w-32 rounded-sm px-1 sm:inline-flex [&>svg]:size-2.5!"
              />
            </div>
            <p className="text-2xs text-subtle-foreground flex min-w-0 items-center gap-1 leading-[0.95rem] whitespace-nowrap">
              <Icon
                icon={logo}
                className="size-3 shrink-0"
                aria-label={platformLabel}
              />
              <span className="truncate tabular-nums">{subtitle}</span>
              {customer && customer.orderCount > 0 ? (
                <span className="tabular-nums">
                  · {customer.orderCount}{" "}
                  {customer.orderCount === 1 ? "order" : "orders"}
                </span>
              ) : null}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {handler.kind === "mine" ? (
              <Button
                size="sm"
                className="mr-1 h-7 px-2.5 text-xs"
                onClick={endChat}
              >
                <Icon icon="lucide:check" className="size-3.5" aria-hidden />
                End chat
              </Button>
            ) : (
              <Button
                size="sm"
                variant={
                  handler.kind === "escalated" || handler.kind === "nobody"
                    ? "default"
                    : "outline"
                }
                className="mr-1 h-7 px-2.5 text-xs"
                onClick={takeOver}
              >
                {handler.kind === "ended" ? "Reopen" : "Take over"}
              </Button>
            )}

            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground aria-pressed:bg-accent aria-pressed:text-foreground hidden size-7 xl:inline-flex"
              title={showDetails ? "Hide details" : "Show details"}
              aria-label="Customer details"
              aria-pressed={showDetails}
              onClick={toggleDetails}
            >
              <Icon icon="lucide:panel-right" />
            </Button>
            <Sheet>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground size-7 xl:hidden"
                  title="Customer details"
                  aria-label="Customer details"
                >
                  <Icon icon="lucide:panel-right" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="right"
                className="w-80 max-w-[88vw] overflow-y-auto p-0"
              >
                <SheetTitle className="sr-only">Customer details</SheetTitle>
                <SheetDescription className="sr-only">
                  Contact, orders and what the AI learned
                </SheetDescription>
                {details}
              </SheetContent>
            </Sheet>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground size-7"
                  title="More"
                  aria-label="Conversation options"
                >
                  <Icon icon="lucide:ellipsis" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="text-muted-foreground text-xs font-medium">
                  Who replies
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={chat.status === "AI_HANDLED" ? "ai" : "you"}
                  onValueChange={(value) =>
                    value === "ai" ? giveToAi() : takeOver()
                  }
                >
                  <DropdownMenuRadioItem value="ai" disabled={!!aiOff(chat)}>
                    The AI
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="you">You</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href={contactsHref}>
                    <Icon
                      icon="lucide:user-round-pen"
                      className="size-4"
                      aria-hidden
                    />
                    Edit contact
                  </Link>
                </DropdownMenuItem>
                {chat.status !== "RESOLVED" ? (
                  <DropdownMenuItem onSelect={endChat}>
                    <Icon icon="lucide:check" className="size-4" aria-hidden />
                    End chat
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:bg-destructive-soft focus:text-destructive"
                  onSelect={() => setClearing(true)}
                >
                  <Icon icon="lucide:trash-2" className="size-4" aria-hidden />
                  Delete messages
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <div className="relative min-h-0 flex-1">
          <div
            ref={scrollRef}
            className="custom-scrollbar absolute inset-0 overflow-y-auto"
            onScroll={onScroll}
          >
            {/* A short chat sits at the bottom, next to the composer. */}
            <div
              ref={contentRef}
              className="flex min-h-full flex-col justify-end pb-3"
            >
              {messages.map((msg, i) => {
                const previous = messages[i - 1];
                const newDay =
                  !previous ||
                  new Date(previous.createdAt).toDateString() !==
                    new Date(msg.createdAt).toDateString();
                return (
                  <Fragment key={msg.id}>
                    {newDay ? <DayDivider iso={msg.createdAt} /> : null}
                    <Message
                      msg={msg}
                      agentName={agentName}
                      customerName={customerName}
                      avatarUrl={avatarUrl}
                      markup={behaviour.markup}
                      continued={
                        previous?.id !== handoffId &&
                        isContinuation(previous, msg)
                      }
                      highlighted={highlighted === msg.id}
                      onQuotedClick={
                        msg.quotedMessageId
                          ? () => scrollToMessage(msg.quotedMessageId!)
                          : undefined
                      }
                      onCorrect={
                        msg.sender === "AI" && !msg.isDeleted
                          ? () => setCorrecting(msg)
                          : undefined
                      }
                      actions={actionsFor(msg)}
                    />
                    {msg.id === handoffId ? (
                      <HandoffEvent reason={escalationReason} />
                    ) : null}
                  </Fragment>
                );
              })}
              {aiTyping ? <TypingRow /> : null}
            </div>
          </div>

          {away ? (
            <button
              type="button"
              onClick={jumpToEnd}
              className="bg-popover shadow-elevated text-muted-foreground hover:text-foreground animate-in fade-in slide-in-from-bottom-1 absolute bottom-2 left-1/2 flex h-7 -translate-x-1/2 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors"
            >
              <Icon icon="lucide:arrow-down" className="size-3.5" aria-hidden />
              Latest messages
            </button>
          ) : null}
        </div>

        <Composer
          conversationId={chat.id}
          platform={platform}
          placeholder={
            locked ? "Replies are closed" : `Reply on ${platformLabel}…`
          }
          locked={locked}
          aiReplying={chat.status === "AI_HANDLED"}
          aiOffReason={aiOff(chat)}
          onAiReplyingChange={(on) => (on ? giveToAi() : takeOver())}
          replyingTo={
            replyingTo && {
              name: sideName(replyingTo.sender, customerName),
              text: summaryOf(replyingTo),
            }
          }
          onCancelReply={() => setReplyingTo(null)}
          onSend={(text, media) => {
            jumpToEnd();
            // One file per message: the text and the quote ride on the first.
            send.mutate({
              text,
              media: media[0],
              quoted: replyingTo ?? undefined,
            });
            for (const file of media.slice(1))
              send.mutate({ text: "", media: file });
            setReplyingTo(null);
          }}
          textareaRef={textareaRef}
        />
      </div>

      <aside
        aria-label="Customer details"
        className={cn(
          "bg-sidebar custom-scrollbar hidden w-72 shrink-0 overflow-y-auto border-l",
          showDetails && "xl:block",
        )}
      >
        {details}
      </aside>

      <ClearMessagesDialog
        open={clearing}
        onOpenChange={setClearing}
        onConfirm={async () => {
          await clearMessages.mutateAsync(chat.id);
          toast.success("Messages deleted");
        }}
      />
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
