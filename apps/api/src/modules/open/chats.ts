import {
  isViaPhone,
  type openChangeChatSchema,
  type openChatsQuerySchema,
  type openMessagesQuerySchema,
  type openSendSchema,
  type TOpenChat,
  type TOpenList,
  type TOpenMessage,
  viaPhoneId,
} from "@palaloe/contracts";
import type { z } from "zod";
import type { CrmContact } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import * as Contacts from "$modules/crm/contact.service";
import * as ConversationRepository from "$modules/crm/conversation.repository";
import * as Conversations from "$modules/crm/conversation.service";
import * as Outbound from "$modules/crm/outbound";
import * as Realtime from "$modules/crm/realtime";
import * as Reply from "$modules/crm/reply";
import * as Sight from "$modules/crm/sight";
import {
  inboxText,
  phoneInboxText,
  phoneText,
  sendComponents,
} from "$modules/crm/template-message";
import { touchConversation } from "$modules/crm/webhook.service";
import { whyNot } from "$pkg/connections";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import { prisma } from "$pkg/prisma";
import * as Storage from "$pkg/storage";
import { addressOf } from "$pkg/whatsapp-web";
import { paged } from "./contacts";
import * as Shapes from "./shapes";
import * as Who from "./who";

/** Chats, for the company's own systems: read, handed over, and written in. */

const NOT_FOUND = () => fail("There is no such chat", 404);

const STATUS = {
  ai: ["AI_HANDLED"],
  team: ["AGENT_HANDLED", "ESCALATED"],
  ended: ["RESOLVED"],
} as const;

export async function list({
  contactId,
  status,
  after,
  limit,
}: z.output<typeof openChatsQuerySchema>): Promise<
  Result<TOpenList<TOpenChat>>
> {
  const rows = await Shapes.chats({
    where: {
      ...(after ? { id: { gt: after } } : {}),
      contactId,
      ...(status ? { status: { in: [...STATUS[status]] } } : {}),
    },
    orderBy: { id: "asc" },
    take: limit + 1,
  });
  return ok(paged(rows, limit));
}

export async function get(id: string): Promise<Result<TOpenChat>> {
  const chat = await Shapes.chat(id);
  return chat ? ok(chat) : NOT_FOUND();
}

/** The newest first. `next` goes in `before` for the ones that came earlier. */
export async function messages(
  id: string,
  { before, limit }: z.output<typeof openMessagesQuerySchema>
): Promise<Result<TOpenList<TOpenMessage>>> {
  if (!(await ConversationRepository.statusOf(id))) return NOT_FOUND();
  const rows = await prisma.crmMessage.findMany({
    where: {
      conversationId: id,
      isDeleted: false,
      ...(before ? { id: { lt: before } } : {}),
    },
    orderBy: { id: "desc" },
    take: limit + 1,
  });
  return ok(paged(rows.map(Shapes.message), limit));
}

export async function change(
  id: string,
  { status, assignedTo }: z.output<typeof openChangeChatSchema>
): Promise<Result<TOpenChat>> {
  const now = await ConversationRepository.statusOf(id);
  if (!now) return NOT_FOUND();
  const userId = assignedTo
    ? await Who.member(assignedTo, "assignedTo")
    : ok(assignedTo as null | undefined);
  if (!userId.ok) return userId;
  const saved = await Conversations.updateStatus(id, {
    status: status ? STATUS[status][0] : now,
    assignedTo: userId.data,
  });
  return saved.ok ? get(id) : saved;
}

// --- Writing ------------------------------------------------------------------------------

export async function send({
  chatId,
  to,
  text,
  template,
}: z.output<typeof openSendSchema>): Promise<Result<TOpenMessage>> {
  let id = chatId;
  let contact: CrmContact | null = null;
  if (to) {
    const found = await Who.contactOf(to, "to");
    if (!found.ok) return found;
    contact = found.data;
  }
  if (template) {
    const chat = id && (await ConversationRepository.findForSending(id));
    if (id && !chat) return NOT_FOUND();
    return sendTemplate(
      chat ? chat.contact : (contact as CrmContact),
      template
    );
  }
  if (contact) {
    const chat = await Contacts.openChat(contact.id, undefined, {
      inPrivate: true,
    });
    if (!chat.ok) return chat;
    ({ id } = chat.data);
  }
  const chat = await ConversationRepository.findForSending(id as string);
  if (!chat) return NOT_FOUND();
  const blocker = Conversations.replyBlocker(chat);
  if (blocker) return fail(blocker, 422);
  const stored: Awaited<
    ReturnType<typeof ConversationRepository.updateMessage>
  >[] = [];
  const trouble = await Reply.send(chat, text as string, {
    sender: "AGENT",
    stored,
  });
  if (trouble) return fail(`It was not delivered: ${trouble}`, 422);
  const last = stored.at(-1);
  return last
    ? ok(Shapes.message(last))
    : fail("There was nothing to send", 422);
}

type TTemplateRequest = NonNullable<
  z.output<typeof openSendSchema>["template"]
>;

/** Reaches someone who has not written for a day, or never did. */
async function sendTemplate(
  contact: CrmContact,
  { name, language, variables }: TTemplateRequest
): Promise<Result<TOpenMessage>> {
  if (!contact.noWhatsapp && !contact.waUserId) {
    return fail("This contact has no WhatsApp number", 422);
  }
  const template = await prisma.crmTemplate.findFirst({
    where: {
      OR: [{ name }, { displayName: { equals: name, mode: "insensitive" } }],
      language,
      ...Sight.ofAccounts(),
      AND: {
        OR: [
          { status: "APPROVED", channel: { type: "WHATSAPP" } },
          // Nobody reviews one of a number linked by its QR code.
          { channel: { externalChannelId: { startsWith: viaPhoneId("") } } },
        ],
      },
    },
    include: { channel: true },
    orderBy: { updatedAt: "desc" },
  });
  if (!template) {
    const message = `There is no approved template "${name}"${language ? ` in "${language}"` : ""}`;
    return fail(message, 422, [{ field: "template.name", message }]);
  }
  const { channel } = template;
  const trouble = whyNot(channel);
  if (trouble) return fail(trouble, 422);
  const built = sendComponents(
    {
      ...template,
      headerMediaUrl:
        template.headerMediaUrl && Storage.linkFor(template.headerMediaUrl),
    },
    variables
  );
  if (built.missing !== null) {
    const message = `The template wants a value for "${built.missing}"`;
    return fail(message, 422, [{ field: "template.variables", message }]);
  }
  const viaPhone = isViaPhone(channel);
  const there = viaPhone
    ? await ConversationRepository.findByChannelAndContact(
        channel.id,
        contact.id
      )
    : null;
  const address =
    there?.externalId ??
    (viaPhone && contact.noWhatsapp
      ? addressOf(contact.noWhatsapp)
      : ((contact.waUserId ?? contact.noWhatsapp) as string));
  const written = phoneText(template, variables);
  let externalMessageId: string | null;
  try {
    externalMessageId = viaPhone
      ? await Outbound.sendWritten(channel, address, template, written)
      : await Meta.whatsappSendTemplate(
          channel.externalChannelId,
          { phone: contact.noWhatsapp, userId: contact.waUserId },
          {
            name: template.name,
            language: template.language,
            components: built.components,
          }
        );
  } catch (error) {
    log.warn("A template was refused", Outbound.failureFields(error));
    return fail(`It was not delivered: ${Outbound.failure(error)}`, 422);
  }
  const at = new Date();
  const { conversation } = await touchConversation({
    channelId: channel.id,
    platform: "WHATSAPP",
    contactId: contact.id,
    externalId: address,
    at,
    sender: "AGENT",
  });
  const message = await ConversationRepository.createMessage({
    conversationId: conversation.id,
    sender: "AGENT",
    isAutomatic: true,
    content: viaPhone
      ? phoneInboxText(template, written, null)
      : inboxText(template, variables, null),
    ...(template.headerMediaUrl && template.headerType !== "TEXT"
      ? {
          mediaUrl: template.headerMediaUrl,
          mediaType: template.headerType?.toLowerCase(),
        }
      : {}),
    deliveryStatus: "SENT",
    externalMessageId,
    createdAt: at,
  });
  Realtime.publish("WHATSAPP", "message_sent", {
    conversationId: conversation.id,
    message,
  });
  return ok(Shapes.message(message));
}
