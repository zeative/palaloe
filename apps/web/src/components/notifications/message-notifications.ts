import type { TTask } from "@palaloe/contracts";
import { toast } from "sonner";
import { PLATFORM_META, type TPlatform } from "@/constants/platforms";
import { inWords, said, t } from "@/i18n";
import type { TChat, TLiveEvent } from "@/services/inbox/types";
import { leaveTo } from "@/utils/api";
import { playSound } from "./audio";
import { type TWhose, readNotificationPrefs } from "./notification-prefs";

/** Tells of what happens in the inbox, each thing the way this person wants it. */

const MEDIA_LABEL = inWords((): Record<string, string> => ({
  image: t("Photo"),
  video: t("Video"),
  audio: t("Voice message"),
  document: t("Document"),
  sticker: t("Sticker"),
}));

/** Handed-over chats already announced: later changes to them stay quiet. */
const announced = new Set<string>();

/** It is on the screen in front of them, where it needs no sound. */
const isOpenHere = (chatId: string) =>
  !document.hidden &&
  document.hasFocus() &&
  new URLSearchParams(window.location.search).get("chat") === chatId;

const BURST_MS = 4_000;
let lastMessageAt = 0;
/** Someone who writes in five lines is heard once. */
function soundOfMessage(chatId: string) {
  if (isOpenHere(chatId)) return;
  const isBurst = Date.now() - lastMessageAt < BURST_MS;
  lastMessageAt = Date.now();
  if (!isBurst) playSound("message");
}

function show({
  title,
  body,
  tag,
  path,
}: {
  title: string;
  body: string;
  tag: string;
  /** Where pressing it leads. */
  path: string;
}) {
  if (!("Notification" in window) || Notification.permission !== "granted")
    return;
  // Someone looking at the app sees it there.
  if (!document.hidden && document.hasFocus()) return;
  const notification = new Notification(title, {
    body: body.length > 120 ? `${body.slice(0, 117)}…` : body,
    tag,
    // The app has a sound of its own.
    silent: true,
  });
  notification.onclick = () => {
    window.focus();
    notification.close();
    leaveTo(path);
  };
}

const banner = (
  platform: TPlatform,
  chatId: string,
  title: string,
  body: string,
) =>
  show({
    title: `${PLATFORM_META[platform].label} · ${title}`,
    body,
    // One per chat: a burst of messages updates it instead of stacking up.
    tag: `chat-${chatId}`,
    path: `/inbox?chat=${chatId}`,
  });

/** A task is due now. Whoever has the app open reads it there. */
export function remindOf({ id, title, contact, deal }: TTask) {
  const { tasks } = readNotificationPrefs();
  const about = deal?.name ?? contact?.name ?? "";
  if (tasks.sound) playSound("message");
  if (!tasks.banner) return;
  toast(title, { id: `task-${id}`, description: about || undefined });
  show({
    title: about ? t("Task · {what}", { what: about }) : t("Task"),
    body: title,
    tag: `task-${id}`,
    path: "/tasks",
  });
}

/** Whether a message in this chat is for them to hear of. */
export function concerns(
  { status, assignedTo }: Pick<TChat, "status" | "assignedTo">,
  of: TWhose,
  me: string,
): boolean {
  if (of === "all") return true;
  // The AI is on it, and says so when it is not.
  if (status === "AI_HANDLED") return false;
  return assignedTo === me || (of === "open" && !assignedTo);
}

export function alertAbout({ platform, kind, data }: TLiveEvent, me: string) {
  const { handovers, messages } = readNotificationPrefs();

  if (kind === "conversation_updated") {
    const { conversationId, status, escalationReason } = data;
    if (status && status !== "ESCALATED") announced.delete(conversationId);
    if (status !== "ESCALATED" || announced.has(conversationId)) return;
    announced.add(conversationId);
    if (handovers.sound) playSound("handover");
    if (handovers.banner)
      banner(
        platform,
        conversationId,
        t("A chat needs a person"),
        escalationReason
          ? said(escalationReason)
          : t("The AI handed this chat to the team."),
      );
    return;
  }

  if (kind === "message_received") {
    const { conversation, message, isQuiet } = data;
    if (message.sender !== "USER" || isQuiet) return;
    if (!concerns(conversation, messages.of, me)) return;
    if (messages.sound) soundOfMessage(conversation.id);
    if (messages.banner)
      banner(
        platform,
        conversation.id,
        conversation.contact?.name ?? t("Customer"),
        `${message.authorName ? `${message.authorName}: ` : ""}${
          message.content.trim() ||
          (MEDIA_LABEL()[message.mediaType ?? ""] ?? t("New message"))
        }`,
      );
  }
}
