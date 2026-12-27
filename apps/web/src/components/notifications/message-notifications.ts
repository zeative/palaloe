import { PLATFORM_META, type TPlatform } from "@/constants/platforms";
import type { TLiveEvent } from "@/services/inbox/types";
import { leaveTo } from "@/utils/api";
import { readNotificationPrefs } from "./notification-prefs";
import { playSound } from "./sound-effects";

/** Browser notifications and the escalation sound, as each person set them. */

const MEDIA_LABEL: Record<string, string> = {
  image: "Photo",
  video: "Video",
  audio: "Voice message",
  document: "Document",
  sticker: "Sticker",
};

/** Handed-over chats already announced: later changes to them stay quiet. */
const announced = new Set<string>();

function notify(
  platform: TPlatform,
  chatId: string,
  title: string,
  body: string,
) {
  if (!("Notification" in window) || Notification.permission !== "granted")
    return;
  // Someone looking at the app sees it there.
  if (!document.hidden && document.hasFocus()) return;

  // One per chat: a burst of messages updates it instead of stacking up.
  const notification = new Notification(
    `${PLATFORM_META[platform].label} · ${title}`,
    {
      body: body.length > 120 ? `${body.slice(0, 117)}…` : body,
      tag: `chat-${chatId}`,
    },
  );
  notification.onclick = () => {
    window.focus();
    notification.close();
    leaveTo(`/inbox?chat=${chatId}`);
  };
}

export function alertAbout({ platform, kind, data }: TLiveEvent) {
  const { chats } = readNotificationPrefs();
  if (chats === "off") return;

  if (kind === "conversation_updated") {
    const { conversationId, status, escalationReason } = data;
    if (status && status !== "ESCALATED") announced.delete(conversationId);
    if (status !== "ESCALATED" || announced.has(conversationId)) return;
    announced.add(conversationId);
    playSound("escalation");
    notify(
      platform,
      conversationId,
      "A chat needs a person",
      escalationReason ?? "The AI handed this chat to the team.",
    );
    return;
  }

  if (kind === "message_received") {
    const { conversation, message } = data;
    if (message.sender !== "USER") return;
    if (chats === "escalated" && conversation.status !== "ESCALATED") return;
    notify(
      platform,
      conversation.id,
      conversation.contact?.name ?? "Customer",
      `${message.authorName ? `${message.authorName}: ` : ""}${
        message.content.trim() ||
        (MEDIA_LABEL[message.mediaType ?? ""] ?? "New message")
      }`,
    );
  }
}
