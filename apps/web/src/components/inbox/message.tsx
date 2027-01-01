"use client";

import {
  CRM_TEAM_REACTION_SENDER,
  type TDiscordMention,
} from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { Fragment, useState } from "react";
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
import { inWords, said, t } from "@/i18n";
import { useSite } from "@/stores/site";
import type { TChat, TChatMessage } from "@/services/inbox";
import { useSwipe } from "@/hooks/use-swipe";
import { cn } from "@/utils/classname";
import { nativeWords } from "./native-words";
import { parseTemplateContent } from "@/utils/parse-template-content";
import { AiSources } from "./ai-sources";
import { BotMark } from "./bot-mark";
import { ContactAvatar, hueOf } from "./contact-avatar";
import { formatTime } from "./format";
import {
  MessageContextMenu,
  MessageMoreDropdown,
  QUICK_REACTIONS,
  type MessageMenuActions,
} from "./message-action-menu";
import { AttachmentCard, FileCard } from "./attachment-card";
import { ChatLink } from "./chat-link";
import { DiscordText, isOnlyEmoji } from "./discord/text";
import { EmailFoot, useFolded } from "./email";
import { NativeCard } from "./native-card";
import { VoiceMessage } from "./voice-note";

/** How the channel writes bold and friends, and whether it sends templates. */
export type TMarkup = "whatsapp" | "discord" | "basic";

/** The AI signs with the install's own name. */
export const useAiName = () => t("{name} AI", { name: useSite().name });

/** What was sent, in the middle of a sentence. */
const MEDIA_NAME = inWords((): Record<string, string> => ({
  image: t("image"),
  video: t("video"),
  audio: t("voice message"),
  document: t("document"),
  sticker: t("sticker"),
}));
/** What stands above the text of a template, and did not come along. */
const HEADER_NAME = inWords((): Record<string, string> => ({
  IMAGE: t("Image from the template"),
  VIDEO: t("Video from the template"),
  DOCUMENT: t("Document from the template"),
  LOCATION: t("Location from the template"),
}));

/** A message in a few words, for the list and quotes. */
export function summaryOf(msg: TChatMessage) {
  if (msg.isDeleted) return t("Message deleted");
  if (msg.mediaType === "location") return t("Location");
  if (msg.mediaType === "contacts") return t("Contact card");
  const text = parseTemplateContent(msg.content || "").bodyText.trim();
  // The stars and dashes around *bold* and _italic_ are not for reading.
  if (text)
    return text
      .replace(/```(?:\w*\n)?/g, "")
      .replace(/([*_~]{1,2})(?=\S)([^\n]*?\S)\1/g, "$2");
  if (msg.native) return nativeWords(msg.native);
  if (msg.scan?.verdict === "dangerous") return t("Malware blocked");
  switch (msg.mediaType) {
    case "image":
      return t("Photo");
    case "video":
      return t("Video");
    case "audio":
      return t("Voice message");
    case "sticker":
      return t("Sticker");
    case "document":
      return msg.mediaFilename || t("Document");
    default:
      return msg.mediaType ? t("Unsupported message") : "";
  }
}

/** Names the person on the team behind a message, by their id. */
export type TAgentName = (userId: string | null) => string;
const youWrote: TAgentName = () => t("You");

/** Which side wrote something. In a group, its own author is the other side. */
export function sideName(
  sender: string | null | undefined,
  customerName: string,
  aiName: string,
) {
  if (sender === "USER") return customerName;
  return sender === "AI" ? aiName : t("The team");
}

/** Discord's is more than marks in a line: `DiscordText`. */
const MARKUP: Record<Exclude<TMarkup, "discord">, RegExp> = {
  whatsapp: /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g,
  basic: /(\*[^*\n]+\*|_[^_\n]+_)/g,
};

/** What stands in there is as it was written, a link or a star as well. */
const CODE = /(```[^]+?```|`[^`\n]+`)/g;

const LINK = /(https?:\/\/[^\s<>"]*[^\s<>"'.,;:!?)\]*_~])/g;

function Code({ part }: { part: string }) {
  if (!part.startsWith("```"))
    return <code className="font-mono text-[0.95em]">{part.slice(1, -1)}</code>;
  const code = part.slice(3, -3).replace(/^\n/, "").trimEnd();
  return code.includes("\n") ? (
    <code className="my-1 block overflow-x-auto rounded-lg bg-current/8 px-3 py-2 font-mono text-[0.88em] whitespace-pre">
      {code}
    </code>
  ) : (
    <code className="font-mono text-[0.95em]">{code}</code>
  );
}

/** The text with its links, its code, and what the channel marks up. */
function renderText(
  text: string,
  markup: TMarkup,
  isTheirs: boolean,
  mentions?: TDiscordMention[],
) {
  if (markup === "discord")
    return <DiscordText {...{ text, mentions, isTheirs }} />;
  if (markup === "basic") return renderLinks(text, markup, isTheirs);
  return text.split(CODE).map((part, i, all) => {
    if (i % 2 === 1) return <Code key={i} part={part} />;
    // A block is on lines of its own already.
    const spoken = part
      .replace(all[i - 1]?.startsWith("```") ? /^\n/ : "", "")
      .replace(all[i + 1]?.startsWith("```") ? /\n$/ : "", "");
    return <Fragment key={i}>{renderLinks(spoken, markup, isTheirs)}</Fragment>;
  });
}

type TPlainMarkup = keyof typeof MARKUP;
function renderLinks(text: string, markup: TPlainMarkup, isTheirs: boolean) {
  return text
    .split(LINK)
    .map((part, i) =>
      i % 2 === 0 ? (
        <Fragment key={i}>{renderMarkup(part, markup)}</Fragment>
      ) : (
        <ChatLink key={i} url={part} isTheirs={isTheirs} />
      ),
    );
}

/** `*bold*`, `_italic_` and, on WhatsApp, `~strike~`. */
function renderMarkup(text: string, markup: TPlainMarkup) {
  // split() with one capture group puts the marked-up parts at odd indexes.
  return text.split(MARKUP[markup]).map((part, i) => {
    if (i % 2 === 0) return part;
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
  // The page does not zoom on a phone, so the picture does it by itself.
  const [isClose, setIsClose] = useState(false);
  return (
    <Dialog onOpenChange={() => setIsClose(false)}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent
        showCloseButton={false}
        rises={false}
        className="flex h-(--view-height) w-screen max-w-none overflow-auto border-none bg-transparent p-0 shadow-none md:my-0 md:rounded-none"
        overlayClassName="bg-black/70 overflow-hidden"
      >
        <DialogTitle className="sr-only">{alt}</DialogTitle>
        <DialogClose
          tabIndex={-1}
          aria-hidden
          className="fixed inset-0 cursor-default"
        />
        <DialogClose
          aria-label={t("Close")}
          className="touch:size-11 touch:top-3 touch:right-3 fixed top-5 right-5 z-50 grid size-9 place-items-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
        >
          <Icon icon="solar:close-linear" className="size-5" />
        </DialogClose>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          onClick={() => setIsClose(!isClose)}
          className={cn(
            "relative m-auto rounded-lg object-contain",
            isClose
              ? "w-[250vw] max-w-none cursor-zoom-out md:w-[140vw]"
              : "max-h-[88dvh] max-w-[92vw] cursor-zoom-in",
          )}
        />
      </DialogContent>
    </Dialog>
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
  VIDEO: "solar:videocamera-linear",
  DOCUMENT: "solar:document-text-linear",
};

function Media({
  msg,
  structured,
  headerType,
  compact,
  isCaptioned,
}: {
  msg: TChatMessage;
  structured: TStructured | null;
  /** A template can promise a media header before the file itself is known. */
  headerType: string | null;
  compact: boolean;
  /** It is as wide as the bubble, whose width is that of what is written. */
  isCaptioned: boolean;
}) {
  if (structured?._type === "location") {
    const { lat, lng, name, address } = structured;
    return (
      <AttachmentCard
        icon="solar:map-point-linear"
        title={name || t("Location")}
        details={[address || `${lat}, ${lng}`]}
        href={`https://www.google.com/maps?q=${lat},${lng}`}
        trailingIcon="solar:square-share-line-linear"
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
        icon="solar:user-rounded-linear"
        title={structured.name || t("Contact")}
        details={phones}
      />
    );
  }

  const { mediaUrl: url, mediaType: type } = msg;
  if (!url) {
    if (headerType)
      return (
        <MissingMedia icon={HEADER_ICON[headerType] ?? "solar:gallery-linear"}>
          {HEADER_NAME()[headerType] ?? t("Image from the template")}
        </MissingMedia>
      );
    if (!type) return null;
    return (
      <MissingMedia icon="solar:file-warning-linear">
        {type === "unsupported" || type === "unknown"
          ? t("This message type isn't supported here")
          : t("Couldn't load the {type}", {
              type: MEDIA_NAME()[type] ?? t("file"),
            })}
      </MissingMedia>
    );
  }

  // A photo that is something else is not shown as one.
  if (msg.scan && msg.scan.verdict !== "clean")
    return <FileCard msg={msg} url={url} />;
  if (type === "sticker") {
    return (
      <Lightbox src={url} alt={t("Sticker")}>
        <button type="button" className="block w-fit rounded-lg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={t("Sticker")}
            loading="lazy"
            className={cn("object-contain", compact ? "size-20" : "size-32")}
          />
        </button>
      </Lightbox>
    );
  }
  if (type === "image" || (!type && headerType === "IMAGE")) {
    return (
      <Lightbox src={url} alt={t("Photo")}>
        <button
          type="button"
          className={cn(
            "block max-w-full overflow-hidden rounded-[0.875rem]",
            isCaptioned ? "w-full" : "w-fit",
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={t("Photo")}
            loading="lazy"
            className={cn(
              "object-cover",
              isCaptioned
                ? cn("w-full", compact ? "max-h-32" : "max-h-80")
                : cn(
                    "max-w-full",
                    compact ? "max-h-32" : "max-h-64 min-w-32 sm:max-w-[19rem]",
                  ),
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
          "max-w-full rounded-[0.875rem]",
          compact ? "max-h-32" : "max-h-80 sm:max-w-[19rem]",
          isCaptioned && "w-full bg-black",
        )}
      />
    );
  }
  if (type === "audio") {
    return <VoiceMessage msg={msg} src={url} />;
  }
  return <FileCard msg={msg} url={url} />;
}

/** How far ours got. A failure is said in words, under the message. */
export function Delivery({
  msg,
  className,
}: {
  msg: TChatMessage;
  className?: string;
}) {
  if (msg.sender === "USER" || msg.deliveryStatus === "FAILED") return null;
  const [icon, label, tone] =
    msg.isOptimistic || msg.deliveryStatus === "PENDING"
      ? ["solar:clock-circle-linear", t("Sending"), "size-3"]
      : msg.deliveryStatus === "READ"
        ? ["solar:check-read-linear", t("Read"), "size-3.5 text-read"]
        : msg.deliveryStatus === "DELIVERED"
          ? ["solar:check-read-linear", t("Delivered"), "size-3.5"]
          : ["solar:check-linear", t("Sent"), "size-3.5"];
  return (
    <span title={label} className={cn("inline-flex shrink-0", className)}>
      <Icon icon={icon} className={tone} aria-hidden />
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
    <div className="relative -mt-1.5 flex flex-wrap gap-1 px-2">
      {[...counts].map(([emoji, names]) => (
        <span
          key={emoji}
          title={names
            .map((name) =>
              name === CRM_TEAM_REACTION_SENDER ? t("You") : name,
            )
            .join(", ")}
          className="bg-background ring-border inline-flex h-6 items-center gap-1 rounded-full px-1.5 text-[0.8125rem] ring-1"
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

/** What an AI reply was based on, and whether someone has corrected it since. */
function AiFooter({
  msg,
  onCorrect,
}: {
  msg: TChatMessage;
  onCorrect?: () => void;
}) {
  const sources = msg.aiSources ?? [];
  const corrected = !!msg.correctedFaqId && !!onCorrect;
  if (sources.length === 0 && !corrected) return null;
  return (
    <div className="mt-1.5 flex max-w-full flex-wrap items-center justify-end gap-x-3 gap-y-1 px-1 text-xs">
      {sources.length > 0 ? (
        <>
          <span className="text-subtle-foreground">{t("Based on")}</span>
          <AiSources sources={sources} />
        </>
      ) : null}
      {corrected ? (
        <button
          type="button"
          onClick={onCorrect}
          className="text-success focus-visible:ring-ring/50 flex items-center gap-1 rounded-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
        >
          <Icon icon="solar:check-linear" className="size-3.5" aria-hidden />
          {t("Corrected")}
        </button>
      ) : null}
    </div>
  );
}

const TOOL_CLASS =
  "text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring/50 grid size-7 place-items-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none";

function ReactButton({ actions }: { actions: MessageMenuActions }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={t("React")}
          aria-label={t("React")}
          className={TOOL_CLASS}
        >
          <Icon icon="solar:sticker-smile-circle-2-linear" className="size-4" />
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

/** What can be done with it: beside the bubble, while the pointer is near. */
function Toolbar({
  actions,
  isOurs,
}: {
  actions: MessageMenuActions;
  isOurs: boolean;
}) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute top-1/2 z-10 flex -translate-y-1/2 opacity-0 transition-opacity duration-(--duration-fast) group-hover/msg:pointer-events-auto group-hover/msg:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100 has-[[data-state=open]]:pointer-events-auto has-[[data-state=open]]:opacity-100 pointer-coarse:hidden",
        isOurs ? "right-full mr-1.5 flex-row-reverse" : "left-full ml-1.5",
      )}
    >
      {actions.canReply ? (
        <button
          type="button"
          title={t("Reply")}
          aria-label={t("Reply")}
          className={TOOL_CLASS}
          onClick={actions.onReply}
        >
          <Icon icon="solar:reply-linear" className="size-4" />
        </button>
      ) : null}
      {actions.canReact ? <ReactButton actions={actions} /> : null}
      {actions.onCorrect ? (
        <button
          type="button"
          title={t("Correct answer")}
          aria-label={t("Correct answer")}
          className={TOOL_CLASS}
          onClick={actions.onCorrect}
        >
          <Icon icon="solar:pen-2-linear" className="size-4" />
        </button>
      ) : null}
      <MessageMoreDropdown actions={actions} className={TOOL_CLASS} />
    </div>
  );
}

/** The same person's name has the same colour as their avatar. */
const nameColour = (name: string) => ({
  color: `light-dark(hsl(${hueOf(name)} 45% 34%), hsl(${hueOf(name)} 55% 74%))`,
});

/** A panel reaches to the edges of its bubble. */
const NATIVE_FIT = "-mx-1.5 -mt-0.5 has-[ul+p]:mx-0 has-[ul+p]:mt-0";

/** Outer corners round, the ones between two messages of one person nearly square. */
function corners(isOurs: boolean, isFirst: boolean, isLast: boolean) {
  if (isOurs)
    return cn(!isFirst && "rounded-tr-md", !isLast && "rounded-br-md");
  return cn(!isFirst && "rounded-tl-md", !isLast && "rounded-bl-md");
}

/**
 * One message: customers on the left, the shop on the right on a wash of its
 * own colour. Messages in a row from one person hang together, and the last
 * one says when.
 */
export function Message({
  msg,
  customerName,
  markup,
  continued = false,
  continues = false,
  inGroup = false,
  compact = false,
  highlighted = false,
  agentName = youWrote,
  onQuotedClick,
  onCorrect,
  actions,
}: {
  msg: TChatMessage;
  customerName: string;
  markup: TMarkup;
  /** It carries on from the one above. */
  continued?: boolean;
  /** The one below carries on from it. */
  continues?: boolean;
  /** Several people write here, so each has a name. `Run` adds the face. */
  inGroup?: boolean;
  /** Smaller type and media, for the grid of live cards. */
  compact?: boolean;
  highlighted?: boolean;
  agentName?: TAgentName;
  onQuotedClick?: () => void;
  /** For the AI's replies: opens the form to write a better answer. */
  onCorrect?: () => void;
  /** Left out where messages are read-only. */
  actions?: MessageMenuActions;
}) {
  const aiName = useAiName();
  const isOurs = msg.sender !== "USER";
  const content = msg.content || "";
  const template = markup === "whatsapp" ? parseTemplateContent(content) : null;
  const structured = parseStructured(msg);
  const text = structured ? "" : (template?.bodyText ?? content);
  const { isFolded, unfold } = useFolded(text, !!msg.email);
  const headerType = template?.mediaHeaderType ?? null;
  const hasMedia =
    !msg.isDeleted &&
    (!!structured || !!msg.mediaUrl || !!msg.mediaType || !!headerType);
  // These lie on the page as they are: a bubble around them is one frame too many.
  const isBare = msg.mediaType === "sticker" && !!msg.mediaUrl && !text;
  const isPicture =
    !!msg.mediaUrl && (msg.mediaType === "image" || msg.mediaType === "video");
  const isFailed = isOurs && msg.deliveryStatus === "FAILED";
  const menu = actions && {
    ...actions,
    onCorrect: msg.correctedFaqId ? undefined : onCorrect,
  };
  const hasMenu =
    !!menu &&
    (menu.canReply ||
      menu.canReact ||
      !!menu.copyText ||
      !!menu.onCorrect ||
      !!menu.link ||
      !!menu.onDelete);
  const swipe = useSwipe<HTMLDivElement>(
    menu?.canReply ? menu.onReply : undefined,
  );

  // Yours need no name: they are the ones on the right.
  const written = msg.isAutomatic
    ? t("Automation")
    : // A bot that another program had say this goes by its own name.
      !msg.senderUserId && msg.authorName
      ? msg.authorName
      : agentName(msg.senderUserId);
  const mentions = msg.discord?.mentions;
  const isCarded = msg.native?.type === "cards";
  // These go with a text, and come after it.
  const isUnder = isCarded || msg.native?.type === "buttons";
  const isLarge =
    markup === "discord" && !msg.native && isOnlyEmoji(text, mentions);
  const by =
    msg.sender === "AI"
      ? aiName
      : isOurs
        ? written === t("You")
          ? null
          : written
        : inGroup
          ? (msg.authorName ?? customerName)
          : null;

  const showsMeta = !continues || msg.isOptimistic || !!msg.editedAt;
  const meta = showsMeta ? (
    <span
      className={cn(
        "text-2xs flex items-center gap-1 leading-none tabular-nums",
        isPicture && !text
          ? "absolute right-2.5 bottom-2.5 rounded-full bg-black/60 px-1.5 py-1 text-white [&_.text-read]:text-[#7fd0ff]!"
          : "text-subtle-foreground float-right mt-[0.4375rem] -mr-0.5 ml-2.5",
      )}
    >
      {msg.editedAt ? t("edited") : null}
      <time dateTime={msg.createdAt}>{formatTime(msg.createdAt)}</time>
      <Delivery msg={msg} />
    </span>
  ) : null;

  const bubble = (
    <div
      className={cn(
        // Held, it opens its menu, which copies too.
        "relative max-w-full min-w-0 rounded-2xl pointer-coarse:select-none",
        compact
          ? "text-sm"
          : "text-[0.9375rem] leading-[1.4] sm:text-[0.875rem]",
        isBare
          ? "py-0.5"
          : cn(
              isOurs ? "bg-brand-soft" : "bg-muted",
              corners(isOurs, !continued, !continues),
              isPicture ? "p-1" : "px-3 py-2",
              // However narrow the picture is, or while it is on its way.
              isPicture && text && (compact ? "w-64" : "w-[19.5rem]"),
            ),
        msg.isOptimistic && "opacity-70",
        highlighted && "msg-highlight",
      )}
    >
      {by && !continued ? (
        <div
          className={cn(
            "mb-0.5 flex min-w-0 items-center gap-1 text-xs leading-4 font-semibold",
            isPicture && "px-2 pt-1 pb-1",
            isOurs && "text-brand-text",
          )}
          style={isOurs ? undefined : nameColour(by)}
        >
          {msg.sender === "AI" ? (
            <Icon
              icon="solar:sparkles-bold"
              className="size-3 shrink-0"
              aria-hidden
            />
          ) : null}
          <span className="truncate">{by}</span>
          {msg.discord?.isBot ? <BotMark /> : null}
        </div>
      ) : null}

      {template?.broadcastType ? (
        <Badge
          variant="secondary"
          className="text-2xs bg-background/70 mb-1 h-4.5 gap-1 rounded-md px-1.5"
        >
          <Icon
            icon="solar:megaphone-linear"
            className="size-2.5!"
            aria-hidden
          />
          {t("Broadcast")}
          {template.broadcastType !== "true"
            ? ` · ${template.broadcastType}`
            : null}
        </Badge>
      ) : null}

      {msg.isDeleted ? (
        <p className="text-subtle-foreground flex items-center gap-1.5 italic">
          <Icon
            icon="solar:forbidden-circle-linear"
            className="size-3.5 shrink-0"
            aria-hidden
          />
          {t("This message was deleted")}
        </p>
      ) : (
        <>
          {msg.quotedContent ? (
            <button
              type="button"
              disabled={!onQuotedClick}
              onClick={onQuotedClick}
              className={cn(
                "bg-foreground/[0.045] enabled:hover:bg-foreground/[0.08] relative mb-1.5 flex w-full min-w-0 flex-col overflow-hidden rounded-lg py-1.5 pr-2.5 pl-3 text-left text-xs transition-colors before:absolute before:inset-y-0 before:left-0 before:w-[3px] disabled:cursor-default",
                isOurs ? "before:bg-brand" : "before:bg-foreground/25",
              )}
            >
              <span className="truncate font-semibold">
                {msg.quotedAuthor ??
                  sideName(msg.quotedSender, customerName, aiName)}
              </span>
              <span className="text-muted-foreground line-clamp-2">
                {msg.quotedContent}
              </span>
            </button>
          ) : null}

          {hasMedia ? (
            <Media
              msg={msg}
              structured={structured}
              headerType={headerType}
              compact={compact}
              isCaptioned={isPicture && !!text}
            />
          ) : null}

          {msg.native && !isUnder ? (
            <div
              className={cn(
                text && "mb-1.5",
                !["call", "may-call"].includes(msg.native.type) && NATIVE_FIT,
              )}
            >
              <NativeCard native={msg.native} customer={customerName} />
            </div>
          ) : null}

          {text ? (
            <p
              className={cn(
                "break-words whitespace-pre-wrap",
                isLarge && "text-[1.75em] leading-snug",
                isPicture ? "px-2 pt-1.5 pb-1" : hasMedia && "mt-1.5",
                isFolded &&
                  "max-h-72 overflow-hidden mask-b-from-80% mask-b-to-100%",
              )}
            >
              {renderText(text, markup, msg.sender === "USER", mentions)}
              {isFolded || isCarded ? null : meta}
            </p>
          ) : null}

          {isFolded ? meta : null}
          {msg.email && !compact ? (
            <EmailFoot
              id={msg.id}
              email={msg.email}
              onUnfold={isFolded ? unfold : undefined}
            />
          ) : null}

          {msg.native && isUnder ? (
            <div
              className={cn(
                "clear-both",
                isCarded && "-mx-1",
                text && isCarded && "mt-1.5",
              )}
            >
              <NativeCard
                native={msg.native}
                mentions={mentions}
                isTheirs={msg.sender === "USER"}
              />
            </div>
          ) : null}

          {!text && !hasMedia && !msg.native ? (
            <p className="text-subtle-foreground italic">
              {t("Empty message")}
            </p>
          ) : null}

          {template?.footerText ? (
            <p className="text-subtle-foreground clear-both text-xs">
              {template.footerText}
            </p>
          ) : null}

          {template && template.buttons.length > 0 ? (
            <div className="clear-both mt-1.5 flex flex-wrap gap-1.5">
              {template.buttons.map((button, i) => (
                <span
                  key={i}
                  className="bg-background/70 text-muted-foreground inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium"
                >
                  <Icon
                    icon={
                      button.type === "URL"
                        ? "solar:square-share-line-linear"
                        : button.type === "PHONE_NUMBER"
                          ? "solar:phone-rounded-linear"
                          : "solar:reply-linear"
                    }
                    className="size-3.5"
                    aria-hidden
                  />
                  {button.text}
                </span>
              ))}
            </div>
          ) : null}
        </>
      )}
      {text && !msg.isDeleted && !isCarded ? null : isBare ? null : meta}
      {/* The time floats: the bubble has to reach around it. */}
      <span className="clear-both block" />
      {hasMenu && menu ? <Toolbar actions={menu} isOurs={isOurs} /> : null}
    </div>
  );

  const row = (
    <div
      id={compact ? undefined : `msg-${msg.id}`}
      {...swipe}
      className={cn(
        "group/msg flex gap-2 pointer-coarse:touch-pan-y",
        isOurs ? "justify-end" : "justify-start",
        continued ? "pt-0.5" : compact ? "pt-2.5" : "pt-3.5",
      )}
    >
      <div
        className={cn(
          "flex min-w-0 flex-col",
          isOurs ? "items-end" : "items-start",
          compact ? "max-w-[88%]" : "max-w-[88%] sm:max-w-[min(32rem,76%)]",
        )}
      >
        {bubble}
        {msg.isDeleted ? null : <Reactions msg={msg} />}
        {isFailed ? (
          <p className="text-destructive mt-1 flex items-start gap-1.5 px-1 text-xs">
            <Icon
              icon="solar:danger-circle-linear"
              className="mt-px size-3.5 shrink-0"
              aria-hidden
            />
            {msg.deliveryError
              ? t("Not delivered: {reason}", {
                  reason: said(msg.deliveryError),
                })
              : t("Not delivered")}
          </p>
        ) : null}
        {msg.sender === "AI" && !compact ? (
          <AiFooter msg={msg} onCorrect={onCorrect} />
        ) : null}
      </div>
    </div>
  );

  // Right-click (or a long press) opens the same menu as the three-dot button.
  return hasMenu && menu ? (
    <MessageContextMenu actions={menu}>{row}</MessageContextMenu>
  ) : (
    row
  );
}

/**
 * What one person wrote in a row. In a group their face goes along with it, and
 * stays in sight for as long as any of it is.
 */
export function Run({
  chat,
  first,
  compact = false,
  children,
}: {
  chat: Pick<TChat, "authorPictures" | "contact">;
  first: TChatMessage;
  compact?: boolean;
  children: React.ReactNode;
}) {
  const { contact, authorPictures = {} } = chat;
  if (!contact?.isGroup || first.sender !== "USER") return <>{children}</>;
  return (
    <div className="flex items-start gap-2">
      <ContactAvatar
        name={first.authorName ?? contact.name}
        src={first.authorId ? authorPictures[first.authorId] : null}
        size={compact ? 24 : 32}
        className={cn("sticky", compact ? "top-2 mt-2.5" : "top-17 mt-3.5")}
      />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

/**
 * Messages in stretches of one person each. `breaksAfter` says what else parts
 * two of them.
 */
export function runsOf(
  messages: TChatMessage[],
  breaksAfter: (message: TChatMessage, next: TChatMessage) => boolean = () =>
    false,
) {
  const runs: TChatMessage[][] = [];
  for (const message of messages) {
    const before = runs.at(-1)?.at(-1);
    if (
      before &&
      isContinuation(before, message) &&
      !breaksAfter(before, message)
    )
      runs.at(-1)!.push(message);
    else runs.push([message]);
  }
  return runs;
}

const CONTINUES_WITHIN = 5 * 60_000;

/** Whether `msg` carries on from `previous`: same sender, same day, minutes apart. */
export function isContinuation(
  previous: TChatMessage | undefined,
  msg: TChatMessage,
) {
  if (!previous || previous.sender !== msg.sender) return false;
  if (previous.senderUserId !== msg.senderUserId) return false;
  if (previous.isAutomatic !== msg.isAutomatic) return false;
  if (previous.authorId !== msg.authorId) return false;
  if (/\[(?:📢\s*)?BROADCAST:/i.test(msg.content || "")) return false;
  const [a, b] = [new Date(previous.createdAt), new Date(msg.createdAt)];
  return (
    a.toDateString() === b.toDateString() &&
    b.getTime() - a.getTime() < CONTINUES_WITHIN
  );
}

/** The AI writing its reply. */
export function TypingRow({ compact = false }: { compact?: boolean }) {
  const aiName = useAiName();
  return (
    <div
      role="status"
      className={cn(
        "animate-in fade-in slide-in-from-bottom-1 flex justify-end",
        compact ? "pt-2.5" : "pt-3.5",
      )}
    >
      <span className="bg-brand-soft text-brand-text flex h-9 items-center gap-2 rounded-2xl px-3 text-xs font-semibold">
        <Icon icon="solar:sparkles-bold" className="size-3" aria-hidden />
        {aiName}
        <span className="flex gap-1" aria-label={t("is typing")}>
          {[0, 150, 300].map((delay) => (
            <span
              key={delay}
              className="bg-brand size-1.5 animate-pulse rounded-full"
              style={{ animationDelay: `${delay}ms` }}
            />
          ))}
        </span>
      </span>
    </div>
  );
}
