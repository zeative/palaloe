"use client";

import { useSyncExternalStore } from "react";
import type { TCrmMessageSource } from "@palaloe/contracts";
import { ConversationRow } from "@/components/inbox/conversation-row";
import { Message, isContinuation } from "@/components/inbox/message";
import { HandoffEvent } from "@/components/inbox/thread";
import type { TPlatform } from "@/constants/platforms";
import type { TChat, TChatMessage } from "@/services/inbox";

const MINUTE = 60_000;

/** The same moment for as long as the page is open. */
let opened: number | null = null;
const openedAt = () => (opened ??= Date.now());
const noChanges = () => () => {};

function message(
  id: string,
  sender: TChatMessage["sender"],
  content: string,
  at: number,
  aiSources: TCrmMessageSource[] | null = null,
): TChatMessage {
  return {
    id,
    conversationId: "sample",
    sender,
    senderUserId: null,
    isAutomatic: false,
    content,
    mediaUrl: null,
    mediaType: null,
    mediaFilename: null,
    mediaMimeType: null,
    native: null,
    email: null,
    discord: null,
    link: null,
    externalMessageId: null,
    reactions: null,
    quotedMessageId: null,
    quotedContent: null,
    quotedSender: null,
    authorId: null,
    authorName: null,
    quotedAuthor: null,
    isDeleted: false,
    editedAt: null,
    deliveryStatus: sender === "USER" ? null : "READ",
    deliveryError: null,
    aiSources,
    correctedFaqId: null,
    transcript: null,
    scan: null,
    createdAt: new Date(at).toISOString(),
  };
}

function row(
  name: string,
  platform: TPlatform,
  status: TChat["status"],
  last: TChatMessage,
  { unread = 0 }: { unread?: number } = {},
): TChat {
  const at = last.createdAt;
  return {
    id: name,
    platform,
    externalId: name,
    contactId: name,
    channelId: "sample",
    status,
    assignedTo: null,
    escalationReason: null,
    escalationResolved: false,
    escalationMessageId: null,
    escalatedAt: null,
    lastMessageAt: at,
    lastInboundAt: at,
    unreadCount: unread,
    createdAt: at,
    updatedAt: at,
    channel: null,
    contact: {
      id: name,
      name,
      isGroup: false,
      stageId: null,
      category: platform,
      noWhatsapp: null,
      instagramUsername: null,
      tiktokUsername: null,
      discordUsername: null,
      threadsUsername: null,
      marketplaceUsername: null,
      email: null,
      company: null,
      ownerId: null,
      fields: {},
      avatarUrl: null,
      tags: [],
      lastUpdated: at,
      createdAt: at,
      updatedAt: at,
    },
    messages: [last],
  };
}

const SHIPPING_FAQ: TCrmMessageSource = {
  type: "knowledge",
  documentId: "sample",
  kind: "FAQ",
  title: "What is back in stock?",
  score: 0.8,
};

/** The inbox's own components on sample data. */
export function InboxSample() {
  // Times are relative to now, so they can only be drawn in the browser.
  const now = useSyncExternalStore(noChanges, openedAt, () => null);
  if (now === null) return <div className="min-h-96" />;

  const rows = [
    row(
      "Rina Wulandari",
      "WHATSAPP",
      "ESCALATED",
      message("r1", "USER", "I'm in Bandung.", now - 12 * MINUTE),
      { unread: 2 },
    ),
    row(
      "Andre Wijaya",
      "INSTAGRAM",
      "AI_HANDLED",
      message(
        "r2",
        "AI",
        "You can return anything unworn within 14 days.",
        now - 22 * MINUTE,
      ),
    ),
    row(
      "Maya Lestari",
      "SHOPEE",
      "AGENT_HANDLED",
      message(
        "r3",
        "USER",
        "Can we do cream instead of white?",
        now - 35 * MINUTE,
      ),
      { unread: 1 },
    ),
    row(
      "Hana Putri",
      "TIKTOK_SHOP",
      "AGENT_HANDLED",
      message("r4", "AGENT", "Sending you the link now.", now - 50 * MINUTE),
    ),
  ];
  const messages = [
    message(
      "t1",
      "USER",
      "Hi! Is the beige linen set back in size M?",
      now - 20 * MINUTE,
    ),
    message(
      "t2",
      "AI",
      "Yes, size M is back as of today, with *14 in stock*. Want me to hold one for you?",
      now - 19 * MINUTE,
      [SHIPPING_FAQ],
    ),
    message(
      "t3",
      "USER",
      "Yes please, can it arrive by Friday?",
      now - 13 * MINUTE,
    ),
    message("t4", "USER", "I'm in Bandung.", now - 12 * MINUTE),
  ];

  return (
    <div className="grid overflow-hidden rounded-xl border lg:grid-cols-[18.5rem_1fr]">
      <ul className="bg-sidebar flex flex-col gap-px border-b p-1.5 lg:border-r lg:border-b-0">
        {rows.map((conversation, i) => (
          <li key={conversation.id}>
            <ConversationRow
              chat={conversation}
              showChannel
              showAccount
              active={i === 0}
              onOpen={() => {}}
            />
          </li>
        ))}
      </ul>
      <div className="px-4 py-3">
        {messages.map((msg, i) => (
          <Message
            key={msg.id}
            msg={msg}
            customerName="Rina Wulandari"
            markup="whatsapp"
            continued={isContinuation(messages[i - 1], msg)}
            continues={
              !!messages[i + 1] && isContinuation(msg, messages[i + 1])
            }
          />
        ))}
        <HandoffEvent reason="Delivery dates by city are not in the knowledge base." />
        <Message
          msg={message(
            "t5",
            "AGENT",
            "It ships tomorrow, so Friday works for Bandung.",
            now - 5 * MINUTE,
          )}
          customerName="Rina Wulandari"
          markup="whatsapp"
        />
        <p className="text-2xs text-subtle-foreground px-4 pt-3">
          Sample conversation, not real data.
        </p>
      </div>
    </div>
  );
}
