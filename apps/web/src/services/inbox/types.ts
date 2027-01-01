import type {
  TCall,
  TTask,
  TCrmContact,
  TCrmConversation,
  TCrmMessage,
} from "@palaloe/contracts";
import type { TPlatform } from "@/constants/platforms";

/** A message as the thread shows it; an optimistic one is still being sent. */
export type TChatMessage = TCrmMessage & { isOptimistic?: boolean };

/** In a list, `messages` holds the latest one only. */
export type TChat = Omit<TCrmConversation, "messages" | "platform"> & {
  platform: TPlatform;
  messages: TChatMessage[];
};

/** The socket names events `<platform>:<event>`, lower case. */
export type TLiveEvents = {
  message_received: {
    conversation: Omit<TChat, "messages">;
    message: TChatMessage;
    isNewConversation: boolean;
    /** A program wrote it: shown, and no sound is made of it. */
    isQuiet?: boolean;
  };
  servers_changed: { channelId: string };
  message_sent: { conversationId: string; message: TChatMessage };
  message_updated: {
    conversationId: string;
    messageId: string;
    updates: Partial<TChatMessage>;
  };
  message_status_update: {
    conversationId: string;
    messageId: string;
    deliveryStatus: TChatMessage["deliveryStatus"];
    deliveryError?: string | null;
  };
  message_reaction: {
    conversationId: string;
    messageId: string;
    reactions: TChatMessage["reactions"];
  };
  ai_typing_start: { conversationId: string };
  ai_typing_stop: { conversationId: string };
  conversation_updated: { conversationId: string } & Partial<
    Pick<
      TChat,
      | "status"
      | "assignedTo"
      | "escalationReason"
      | "escalationResolved"
      | "escalationMessageId"
      | "escalatedAt"
      | "unreadCount"
    >
  >;
  contact_updated: {
    contactId: string;
    changes: Partial<
      Pick<
        TCrmContact,
        | "name"
        | "avatarUrl"
        | "stageId"
        | "tags"
        | "email"
        | "company"
        | "ownerId"
        | "fields"
      >
    >;
  };
  author_picture: { authorId: string; url: string | null };
  channels_changed: Record<string, never>;
  call_changed: { call: TCall };
  conversation_read: { conversationId: string };
};

/** What is of no one platform: `crm:<event>`. */
export type TRecordEvent =
  | {
      platform: "CRM";
      kind: "records_changed";
      data: {
        contactId: string | null;
        companyId: string | null;
        dealId: string | null;
      };
    }
  | { platform: "CRM"; kind: "task_due"; data: { task: TTask } };

export type TLiveEvent = {
  [E in keyof TLiveEvents]: {
    platform: TPlatform;
    kind: E;
    data: TLiveEvents[E];
  };
}[keyof TLiveEvents];
