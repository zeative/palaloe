"use client";

import { Icon } from "@iconify/react";
import { useState } from "react";
import { AppIcon } from "@/components/brand";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { APP_NAME } from "@/constants/brand";
import type { TChatMessage } from "@/services/inbox";
import { cn } from "@/utils/classname";
import { parseTemplateContent } from "@/utils/parse-template-content";
import { AiSources } from "./ai-sources";
import { ContactAvatar } from "./contact-avatar";
import { formatTime } from "./format";
import {
  MessageContextMenu,
  MessageMoreDropdown,
  QUICK_REACTIONS,
  type MessageMenuActions,
} from "./message-action-menu";

/** How the channel writes bold and friends, and whether it sends templates. */
export type TMarkup = "whatsapp" | "basic";

export const AI_NAME = `${APP_NAME} AI`;

/** A message in a few words, for the list and quotes. */
export function summaryOf(msg: TChatMessage) {
  if (msg.isDeleted) return "Message deleted";
  if (msg.mediaType === "location") return "Location";
  if (msg.mediaType === "contacts") return "Contact card";
  const text = parseTemplateContent(msg.content || "").bodyText.trim();
  if (text) return text;
  switch (msg.mediaType) {
    case "image":
      return "Photo";
    case "video":
      return "Video";
    case "audio":
      return "Voice message";
    case "sticker":
      return "Sticker";
    case "document":
      return msg.mediaFilename || "Document";
    default:
      return msg.mediaType ? "Unsupported message" : "";
  }
}

/** Names the person on the team behind a message, by their id. */
export type TAgentName = (userId: string | null) => string;
const youWrote: TAgentName = () => "You";

/** A quote only says which side wrote it. */
export function sideName(
  sender: string | null | undefined,
  customerName: string,
) {
  if (sender === "USER") return customerName;
  return sender === "AI" ? AI_NAME : "The team";
}

const MARKUP: Record<TMarkup, RegExp> = {
  whatsapp: /(```[^`\n]+```|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g,
  basic: /(\*[^*\n]+\*|_[^_\n]+_)/g,
};

/** `*bold*`, `_italic_` and, on WhatsApp, `~strike~` and ```` ```code``` ````. */
function renderMarkup(text: string, markup: TMarkup) {
  // split() with one capture group puts the marked-up parts at odd indexes.
  return text.split(MARKUP[markup]).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith("```"))
      return (
        <code key={i} className="font-mono text-[0.95em]">
          {part.slice(3, -3)}
        </code>
      );
    const inner = part.slice(1, -1);
    if (part.startsWith("*")) return <strong key={i}>{inner}</strong>;
    if (part.startsWith("_")) return <em key={i}>{inner}</em>;
    return <s key={i}>{inner}</s>;
  });
}

type TStructured =
  | {
      _type: "location";
      lat: number;
      lng: number;
      name?: string | null;
      address?: string | null;
    }
  | {
      _type: "contacts";
      name?: string | null;
      phone?: string | null;
      phones?: string[];
    };

/** Locations and contact cards arrive as JSON in the message text. */
function parseStructured(msg: TChatMessage): TStructured | null {
  if (msg.mediaType !== "location" && msg.mediaType !== "contacts") return null;
  try {
    const parsed = JSON.parse(msg.content);
    return parsed?._type === msg.mediaType ? parsed : null;
  } catch {
    return null;
  }
}

function Lightbox({
  src,
  alt,
  children,
}: {
  src: string;
  alt: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="my-0 flex h-screen w-screen max-w-none items-center justify-center border-none bg-transparent p-0 shadow-none"
        overlayClassName="bg-black/70 overflow-hidden"
      >
        <DialogTitle className="sr-only">{alt}</DialogTitle>
        <DialogClose
          aria-label="Close"
          className="absolute top-5 right-5 z-50 grid size-9 place-items-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
        >
          <Icon icon="lucide:x" className="size-5" />
        </DialogClose>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className="max-h-[88vh] max-w-[92vw] rounded-lg object-contain"
        />
      </DialogContent>
    </Dialog>
  );
}

/** A file, a place or a contact: one row with an icon, a name and a detail. */
function AttachmentCard({
  icon,
  title,
  details = [],
  href,
  trailingIcon,
}: {
  icon: string;
  title: string;
  details?: string[];
  href?: string;
  trailingIcon?: string;
}) {
  const body = (
    <>
      <span className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-md">
        <Icon icon={icon} className="size-4" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{title}</span>
        {details.map((detail) => (
          <span
            key={detail}
            className="text-muted-foreground truncate text-xs tabular-nums"
          >
            {detail}
          </span>
        ))}
      </span>
      {trailingIcon ? (
        <Icon
          icon={trailingIcon}
          className="text-subtle-foreground size-4 shrink-0"
          aria-hidden
        />
      ) : null}
    </>
  );
  const className =
    "bg-card flex w-full max-w-xs items-center gap-2.5 rounded-lg border p-2 pr-3";

  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        className,
        "hover:bg-accent no-underline transition-colors",
      )}
    >
      {body}
    </a>
  ) : (
    <div className={className}>{body}</div>
  );
}

function MissingMedia({ icon, children }: { icon: string; children: string }) {
  return (
    <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
      <Icon icon={icon} className="size-3.5 shrink-0" aria-hidden />
      {children}
    </span>
  );
}

const HEADER_ICON: Record<string, string> = {
  VIDEO: "lucide:video",
  DOCUMENT: "lucide:file-text",
};

function Media({
  msg,
  structured,
  headerType,
  compact,
}: {
  msg: TChatMessage;
  structured: TStructured | null;
  /** A template can promise a media header before the file itself is known. */
  headerType: string | null;
  compact: boolean;
}) {
  if (structured?._type === "location") {
    const { lat, lng, name, address } = structured;
    return (
      <AttachmentCard
        icon="lucide:map-pin"
        title={name || "Location"}
        details={[address || `${lat}, ${lng}`]}
        href={`https://www.google.com/maps?q=${lat},${lng}`}
        trailingIcon="lucide:external-link"
      />
    );
  }
  if (structured?._type === "contacts") {
    const phones = structured.phones?.length
      ? structured.phones
      : structured.phone
        ? [structured.phone]
        : [];
    return (
      <AttachmentCard
        icon="lucide:user-round"
        title={structured.name || "Contact"}
        details={phones}
      />
    );
  }

  const { mediaUrl: url, mediaType: type } = msg;
  if (!url) {
    if (headerType)
      return (
        <MissingMedia icon={HEADER_ICON[headerType] ?? "lucide:image"}>
          {`${headerType.charAt(0)}${headerType.slice(1).toLowerCase()} from the template`}
        </MissingMedia>
      );
    if (!type) return null;
    return (
      <MissingMedia icon="lucide:file-warning">
        {type === "unsupported" || type === "unknown"
          ? "This message type isn't supported here"
          : `Couldn't load the ${type}`}
      </MissingMedia>
    );
  }

  if (type === "sticker") {
    return (
      <Lightbox src={url} alt="Sticker">
        <button type="button" className="block w-fit rounded-lg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt="Sticker"
            loading="lazy"
            className={cn("object-contain", compact ? "size-20" : "size-32")}
          />
        </button>
      </Lightbox>
    );
  }
  if (type === "image" || (!type && headerType === "IMAGE")) {
    return (
      <Lightbox src={url} alt="Photo">
        <button
          type="button"
          className="block w-fit max-w-full overflow-hidden rounded-lg border transition-opacity hover:opacity-90"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt="Photo"
            loading="lazy"
            className={cn(
              "max-w-full object-cover",
              compact ? "max-h-32" : "max-h-72 sm:max-w-xs",
            )}
          />
        </button>
      </Lightbox>
    );
  }
  if (type === "video") {
    return (
      <video
        src={url}
        controls
        preload="metadata"
        className={cn(
          "max-w-full rounded-lg border",
          compact ? "max-h-32" : "max-h-72 sm:max-w-sm",
        )}
      />
    );
  }
  if (type === "audio") {
    return (
      <audio
        src={url}
        controls
        controlsList="nodownload"
        className="h-10 w-full max-w-72"
      />
    );
  }
  return (
    <AttachmentCard
      icon="lucide:file-text"
      title={msg.mediaFilename || "Document"}
      details={["Open file"]}
      href={url}
      trailingIcon="lucide:arrow-down-to-line"
    />
  );
}

function Delivery({ msg }: { msg: TChatMessage }) {
  // A failure gets its own line in words, under the message.
  if (msg.sender === "USER" || msg.deliveryStatus === "FAILED") return null;
  const [icon, label, className] =
    msg.isOptimistic || msg.deliveryStatus === "PENDING"
      ? ["lucide:clock", "Sending", "size-3"]
      : msg.deliveryStatus === "READ"
        ? ["lucide:check-check", "Read", "size-3.5 text-info"]
        : msg.deliveryStatus === "DELIVERED"
          ? ["lucide:check-check", "Delivered", "size-3.5"]
          : ["lucide:check", "Sent", "size-3.5"];
  return (
    <span
      title={label}
      className="text-subtle-foreground ml-1.5 inline-flex align-[-2px]"
    >
      <Icon icon={icon} className={className} aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

function Reactions({ msg }: { msg: TChatMessage }) {
  const counts = new Map<string, string[]>();
  for (const { emoji, senderName: name, senderId } of msg.reactions ?? []) {
    if (emoji)
      counts.set(emoji, [...(counts.get(emoji) ?? []), name || senderId]);
  }
  if (counts.size === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {[...counts].map(([emoji, names]) => (
        <span
          key={emoji}
          title={names.join(", ")}
          className="bg-muted inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs"
        >
          {emoji}
          {names.length > 1 ? (
            <span className="text-muted-foreground tabular-nums">
              {names.length}
            </span>
          ) : null}
        </span>
      ))}
    </div>
  );
}

/** What an AI reply was based on, and the way to teach it a better one. */
function AiFooter({
  msg,
  onCorrect,
}: {
  msg: TChatMessage;
  onCorrect?: () => void;
}) {
  const sources = msg.aiSources ?? [];
  if (sources.length === 0 && !onCorrect) return null;
  return (
    <div className="mt-1 flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      {sources.length > 0 ? (
        <>
          <span className="text-subtle-foreground">Based on</span>
          <AiSources sources={sources} />
        </>
      ) : null}
      {onCorrect ? (
        <button
          type="button"
          onClick={onCorrect}
          className={cn(
            "focus-visible:ring-ring/70 flex items-center gap-1.5 rounded-sm font-medium transition-[color,opacity] focus-visible:ring-2 focus-visible:outline-none",
            msg.correctedFaqId
              ? "text-success"
              : "text-muted-foreground hover:text-foreground md:opacity-0 md:group-hover/msg:opacity-100 md:focus-visible:opacity-100",
          )}
        >
          <Icon
            icon={msg.correctedFaqId ? "lucide:check" : "lucide:pencil-line"}
            className="size-3.5"
            aria-hidden
          />
          {msg.correctedFaqId ? "Corrected" : "Correct answer"}
        </button>
      ) : null}
    </div>
  );
}

const TOOL_CLASS =
  "text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring/70 grid size-7 place-items-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none";

function ReactButton({ actions }: { actions: MessageMenuActions }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title="React"
          aria-label="React"
          className={TOOL_CLASS}
        >
          <Icon icon="lucide:smile-plus" className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        className="flex w-auto gap-0.5 p-1"
      >
        {QUICK_REACTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            aria-pressed={actions.activeEmoji === emoji}
            className="hover:bg-accent aria-pressed:bg-brand-soft grid size-8 place-items-center rounded-md text-lg leading-none transition-colors"
            onClick={() => {
              actions.onReact(actions.activeEmoji === emoji ? "" : emoji);
              setOpen(false);
            }}
          >
            {emoji}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/** Reply, react and more, floating over the row while it is hovered or focused. */
function Toolbar({ actions }: { actions: MessageMenuActions }) {
  return (
    <div className="bg-popover shadow-elevated pointer-events-none absolute -top-3.5 right-4 z-10 flex rounded-lg p-0.5 opacity-0 transition-opacity duration-(--duration-fast) group-hover/msg:pointer-events-auto group-hover/msg:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100 has-[[data-state=open]]:pointer-events-auto has-[[data-state=open]]:opacity-100">
      {actions.canReply ? (
        <button
          type="button"
          title="Reply"
          aria-label="Reply"
          className={TOOL_CLASS}
          onClick={actions.onReply}
        >
          <Icon icon="lucide:reply" className="size-4" />
        </button>
      ) : null}
      {actions.canReact ? <ReactButton actions={actions} /> : null}
      <MessageMoreDropdown actions={actions} className={TOOL_CLASS} />
    </div>
  );
}

/**
 * One message, flat: avatar, name and time, then the text. No bubbles. A
 * message that follows another from the same sender drops the avatar and name.
 */
export function Message({
  msg,
  customerName,
  avatarUrl,
  markup,
  continued = false,
  compact = false,
  highlighted = false,
  agentName = youWrote,
  onQuotedClick,
  onCorrect,
  actions,
}: {
  msg: TChatMessage;
  customerName: string;
  avatarUrl?: string | null;
  markup: TMarkup;
  continued?: boolean;
  /** Smaller avatar and media, for the grid of live cards. */
  compact?: boolean;
  highlighted?: boolean;
  agentName?: TAgentName;
  onQuotedClick?: () => void;
  /** For the AI's replies: opens the form to write a better answer. */
  onCorrect?: () => void;
  /** Left out where messages are read-only. */
  actions?: MessageMenuActions;
}) {
  const content = msg.content || "";
  const template = markup === "whatsapp" ? parseTemplateContent(content) : null;
  const structured = parseStructured(msg);
  const text = structured ? "" : (template?.bodyText ?? content);
  const headerType = template?.mediaHeaderType ?? null;
  const hasMedia =
    !!structured || !!msg.mediaUrl || !!msg.mediaType || !!headerType;
  const time = msg.isOptimistic ? "" : formatTime(msg.createdAt);
  const avatarSize = compact ? 24 : 32;
  const hasMenu =
    !!actions && (actions.canReply || actions.canReact || !!actions.copyText);

  const trailing = (
    <>
      {msg.editedAt ? (
        <span className="text-subtle-foreground text-2xs ml-1.5">(edited)</span>
      ) : null}
      <Delivery msg={msg} />
    </>
  );

  const row = (
    <div
      id={compact ? undefined : `msg-${msg.id}`}
      className={cn(
        "group/msg relative grid gap-x-2.5",
        compact
          ? "grid-cols-[1.5rem_minmax(0,1fr)] px-3"
          : "hover:bg-foreground/[0.025] grid-cols-[2rem_minmax(0,1fr)] px-4 transition-colors duration-(--duration-fast)",
        continued ? "py-0.5" : "pt-2 pb-0.5",
        msg.isOptimistic && "opacity-60",
        highlighted && "msg-highlight rounded-md",
      )}
    >
      {continued ? (
        <span className="text-subtle-foreground pt-0.5 text-right text-[10px] leading-4 tabular-nums opacity-0 transition-opacity group-hover/msg:opacity-100">
          {compact ? null : time}
        </span>
      ) : msg.sender === "USER" ? (
        <ContactAvatar name={customerName} src={avatarUrl} size={avatarSize} />
      ) : msg.sender === "AI" ? (
        <AppIcon size={avatarSize} />
      ) : (
        <span
          aria-hidden
          className="bg-info-soft text-info grid place-items-center rounded-full"
          style={{ width: avatarSize, height: avatarSize }}
        >
          <Icon icon="lucide:store" className="size-1/2" />
        </span>
      )}

      <div className="flex min-w-0 flex-col items-start">
        {continued ? null : (
          <div className="flex max-w-full items-center gap-1.5 leading-4">
            <span className="truncate text-sm leading-4 font-semibold">
              {msg.sender === "AGENT"
                ? agentName(msg.senderUserId)
                : sideName(msg.sender, customerName)}
            </span>
            {msg.sender === "AI" ? (
              <Badge
                variant="brand"
                className="text-2xs h-4 gap-0.5 rounded-sm px-1"
              >
                <Icon
                  icon="lucide:sparkles"
                  className="size-2.5!"
                  aria-hidden
                />
                AI
              </Badge>
            ) : null}
            {template?.broadcastType ? (
              <Badge
                variant="secondary"
                className="text-2xs h-4 gap-0.5 rounded-sm px-1"
              >
                <Icon
                  icon="lucide:megaphone"
                  className="size-2.5!"
                  aria-hidden
                />
                Broadcast
                {template.broadcastType !== "true"
                  ? ` · ${template.broadcastType}`
                  : null}
              </Badge>
            ) : null}
            <time
              dateTime={msg.createdAt}
              className="text-2xs text-subtle-foreground shrink-0 leading-4 tabular-nums"
            >
              {time}
            </time>
          </div>
        )}

        {msg.isDeleted ? (
          <span className="text-subtle-foreground mt-0.5 flex items-center gap-1.5 text-sm italic">
            <Icon icon="lucide:ban" className="size-3.5 shrink-0" aria-hidden />
            This message was deleted
          </span>
        ) : (
          <div
            className={cn(
              "flex w-full min-w-0 flex-col items-start gap-1.5",
              !continued && (text ? "mt-0.5" : "mt-1.5"),
              !compact && "max-w-[42rem]",
            )}
          >
            {msg.quotedContent ? (
              <button
                type="button"
                disabled={!onQuotedClick}
                onClick={onQuotedClick}
                className="border-input text-muted-foreground enabled:hover:text-foreground flex max-w-full min-w-0 gap-1.5 border-l-2 pl-2 text-left text-xs transition-colors disabled:cursor-default"
              >
                <span className="shrink-0 font-medium">
                  {sideName(msg.quotedSender, customerName)}
                </span>
                <span className="truncate">{msg.quotedContent}</span>
              </button>
            ) : null}

            {hasMedia ? (
              <Media
                msg={msg}
                structured={structured}
                headerType={headerType}
                compact={compact}
              />
            ) : null}

            {text ? (
              <p className="max-w-full text-sm break-words whitespace-pre-wrap">
                {renderMarkup(text, markup)}
                {trailing}
              </p>
            ) : null}

            {!text && !hasMedia ? (
              <span className="text-subtle-foreground text-sm italic">
                Empty message
              </span>
            ) : null}

            {template?.footerText ? (
              <span className="text-subtle-foreground text-xs">
                {template.footerText}
              </span>
            ) : null}

            {template && template.buttons.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {template.buttons.map((button, i) => (
                  <span
                    key={i}
                    className="text-muted-foreground inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium"
                  >
                    <Icon
                      icon={
                        button.type === "URL"
                          ? "lucide:external-link"
                          : button.type === "PHONE_NUMBER"
                            ? "lucide:phone"
                            : "lucide:reply"
                      }
                      className="size-3.5"
                      aria-hidden
                    />
                    {button.text}
                  </span>
                ))}
              </div>
            ) : null}

            {/* Without text there is no last line for the ticks to sit on. */}
            {!text && msg.sender !== "USER" ? (
              <span className="-mt-1 -ml-1.5 leading-4">{trailing}</span>
            ) : null}

            {msg.sender !== "USER" && msg.deliveryStatus === "FAILED" ? (
              <span className="text-destructive flex items-start gap-1.5 text-xs">
                <Icon
                  icon="lucide:circle-alert"
                  className="mt-px size-3.5 shrink-0"
                  aria-hidden
                />
                {msg.deliveryError
                  ? `Not delivered: ${msg.deliveryError}`
                  : "Not delivered"}
              </span>
            ) : null}
          </div>
        )}

        {msg.isDeleted ? null : <Reactions msg={msg} />}
        {msg.sender === "AI" && !compact ? (
          <AiFooter msg={msg} onCorrect={onCorrect} />
        ) : null}
      </div>

      {hasMenu ? <Toolbar actions={actions} /> : null}
    </div>
  );

  // Right-click (or a long press) opens the same menu as the three-dot button.
  return hasMenu ? (
    <MessageContextMenu actions={actions}>{row}</MessageContextMenu>
  ) : (
    row
  );
}

const CONTINUES_WITHIN = 5 * 60_000;

/** Whether `msg` carries on from `previous`: same sender, same day, minutes apart. */
export function isContinuation(
  previous: TChatMessage | undefined,
  msg: TChatMessage,
) {
  if (!previous || previous.sender !== msg.sender) return false;
  if (previous.senderUserId !== msg.senderUserId) return false;
  if (/\[(?:📢\s*)?BROADCAST:/i.test(msg.content || "")) return false;
  const [a, b] = [new Date(previous.createdAt), new Date(msg.createdAt)];
  return (
    a.toDateString() === b.toDateString() &&
    b.getTime() - a.getTime() < CONTINUES_WITHIN
  );
}

/** The AI writing its reply. */
export function TypingRow({ compact = false }: { compact?: boolean }) {
  return (
    <div
      role="status"
      className={cn(
        "animate-in fade-in flex items-center gap-2.5 pt-2",
        compact ? "px-3" : "px-4",
      )}
    >
      <AppIcon size={compact ? 24 : 32} />
      <span className="text-muted-foreground flex items-center gap-2 text-sm">
        {AI_NAME} is typing
        <span className="flex gap-0.5" aria-hidden>
          {[0, 150, 300].map((delay) => (
            <span
              key={delay}
              className="bg-brand size-1 animate-pulse rounded-full"
              style={{ animationDelay: `${delay}ms` }}
            />
          ))}
        </span>
      </span>
    </div>
  );
}
