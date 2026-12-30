"use client";

import { t } from "@/i18n";
import { mediaSrc } from "@/utils/media-url";
import { Icon } from "@/components/icon";
import { useState } from "react";
import type { TSendChannel } from "@/components/campaigns/shared";
import { cn } from "@/utils/classname";
import {
  BUTTON_META,
  fileNameOf,
  isMedia,
  type TemplateButton,
} from "./shared";

const MEDIA_ICON: Record<string, string> = {
  IMAGE: "solar:gallery-linear",
  VIDEO: "solar:videocamera-linear",
  DOCUMENT: "solar:document-text-linear",
};

/** `{{name}}` as the slot it is, for a message nobody has filled in yet. */
function marked(text: string) {
  return text.split(/\{\{([^}]+)\}\}/g).map((part, i) =>
    i % 2 === 0 ? (
      part
    ) : (
      <span
        key={i}
        className="rounded-[5px] bg-[#fdf0c4] px-1 py-px text-[#5c4300] dark:bg-[#4a3d12] dark:text-[#f3d98a]"
      >
        {part}
      </span>
    ),
  );
}

type PreviewProps = {
  account?: string | null;
  headerType?: string | null;
  headerText?: string | null;
  headerMediaUrl?: string | null;
  body?: string | null;
  footer?: string | null;
  buttons?: TemplateButton[] | null;
};

/** The file, or the room it takes: the message never jumps when it lands. */
function Media({
  type,
  url,
  className,
}: {
  type: string;
  url?: string | null;
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const shows = !!url && failed !== url;
  return (
    <div
      className={cn(
        "flex items-center justify-center overflow-hidden",
        !(shows && type !== "DOCUMENT") &&
          "texture-dots bg-black/4 dark:bg-white/4",
        className,
      )}
    >
      {shows && type === "IMAGE" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          className="size-full object-cover"
          onError={() => setFailed(url)}
        />
      ) : shows && type === "VIDEO" ? (
        <video
          src={url}
          controls
          className="size-full object-cover"
          onError={() => setFailed(url)}
        />
      ) : (
        <span className="flex max-w-full flex-col items-center gap-1 px-4 text-[#667781]">
          <Icon
            icon={MEDIA_ICON[type] ?? "solar:file-linear"}
            className="size-6"
            aria-hidden
          />
          {url ? (
            <span className="text-2xs max-w-full truncate">
              {failed === url ? t("Couldn't load") : fileNameOf(url)}
            </span>
          ) : null}
        </span>
      )}
    </div>
  );
}

/** Close to how WhatsApp draws a template; the customer's app has the last word. */
function WhatsAppMessage({
  headerType,
  headerText,
  headerMediaUrl,
  body,
  footer,
  buttons,
}: PreviewProps) {
  const shown = buttons?.filter((button) => button.text?.trim()) ?? [];
  return (
    <div className="w-full max-w-[19rem] overflow-hidden rounded-2xl rounded-tl-md bg-white text-[#111b21] shadow-[0_0_0_0.5px_rgb(0_0_0/8%),0_1px_3px_rgb(0_0_0/8%)] dark:bg-[#202c33] dark:text-[#e9edef]">
      {isMedia(headerType) ? (
        <div className="p-1 pb-0">
          <Media
            type={headerType!}
            url={mediaSrc(headerMediaUrl)}
            className="aspect-video rounded-md"
          />
        </div>
      ) : null}
      <div className="flex flex-col gap-1 px-2.5 py-2">
        {headerType === "TEXT" && headerText?.trim() ? (
          <p className="text-sm font-semibold">{headerText}</p>
        ) : null}
        <p
          className={cn(
            "text-sm wrap-break-word whitespace-pre-wrap",
            !body?.trim() && "text-[#8696a0]",
          )}
        >
          {body?.trim() ? marked(body.trim()) : t("Your message")}
        </p>
        {footer?.trim() ? (
          <p className="text-xs text-[#667781] dark:text-[#8696a0]">{footer}</p>
        ) : null}
      </div>
      {shown.map((button, i) => (
        <span
          key={i}
          className="flex items-center justify-center gap-1.5 border-t border-[#e9edef] px-3 py-2 text-sm font-medium text-[#008069] dark:border-[#2f3b43] dark:text-[#00a884]"
        >
          <Icon
            icon={BUTTON_META()[button.type]?.icon ?? "solar:reply-linear"}
            className="size-3.5"
            aria-hidden
          />
          <span className="truncate">{button.text}</span>
        </span>
      ))}
    </div>
  );
}

/** The same for an Instagram DM: the media goes ahead of the text. */
function InstagramMessage({
  account,
  headerType,
  headerMediaUrl,
  body,
  footer,
  buttons,
}: PreviewProps) {
  // Instagram has no buttons: the API writes links and numbers under the text.
  const links = buttons
    ?.filter((button) => button.url || button.phone_number)
    .map((button) => `${button.text}: ${button.url || button.phone_number}`)
    .join("\n");
  const text = [body?.trim(), footer?.trim(), links]
    .filter(Boolean)
    .join("\n\n");
  return (
    <div className="flex w-full max-w-[19rem] items-end gap-2">
      <span
        aria-hidden
        className="grid size-6 shrink-0 place-items-center rounded-full bg-linear-to-tr from-[#FEDA75] via-[#D62976] to-[#4F5BD5] text-[10px] font-semibold text-white"
      >
        {(account?.trim()[0] ?? "B").toUpperCase()}
      </span>
      <div className="flex min-w-0 flex-col items-start gap-1">
        {headerType === "IMAGE" || headerType === "VIDEO" ? (
          <Media
            type={headerType}
            url={mediaSrc(headerMediaUrl)}
            className="aspect-4/5 w-40 rounded-[18px]"
          />
        ) : null}
        <p
          className={cn(
            "rounded-[20px] rounded-bl-md bg-[#EFEFEF] px-3.5 py-2 text-sm wrap-break-word whitespace-pre-wrap text-black dark:bg-[#262626] dark:text-white",
            !text && "text-black/45 dark:text-white/45",
          )}
        >
          {text ? marked(text) : t("Your message")}
        </p>
      </div>
    </div>
  );
}

/** The message by itself, for a board of them. */
export function MessageBubble({
  channel,
  ...message
}: PreviewProps & { channel: TSendChannel }) {
  return channel === "whatsapp" ? (
    <WhatsAppMessage {...message} />
  ) : (
    <InstagramMessage {...message} />
  );
}

/** What the customer will see. */
export function MessagePreview({
  channel,
  className,
  ...message
}: PreviewProps & { channel: TSendChannel; className?: string }) {
  return (
    <div
      className={cn(
        "texture-dots bg-sidebar/35 grid place-items-center p-6",
        className,
      )}
    >
      <MessageBubble channel={channel} {...message} />
    </div>
  );
}
