import {
  apiUrl,
  CRM_EMAIL_TEXT_MAX,
  type crmSendMessageSchema,
  type TCrmEmail,
} from "@palaloe/contracts";
import type { Email as TParsed } from "postal-mime";
import { ulid } from "ulid";
import type { z } from "zod";
import * as Connections from "$modules/connections/service";
import { accountOf, accountsOf } from "$pkg/connections";
import { log } from "$pkg/logger";
import * as Mailbox from "$pkg/mailbox";
import { isUniqueViolation } from "$pkg/prisma";
import * as Storage from "$pkg/storage";
import * as Automations from "./automation.engine";
import * as ChannelRepository from "./channel.repository";
import * as ContactRepository from "./contact.repository";
import * as ConversationRepository from "./conversation.repository";
import {
  isAutomatic,
  isForged,
  returned,
  textOfHtml,
  withoutHistory,
} from "./email-text";
import {
  announceMessage,
  applyStatus,
  touchConversation,
} from "./webhook.service";

/**
 * Email in the inbox. One chat per customer and mailbox, like everywhere else;
 * each message knows its subject and its place in the thread, so an answer
 * lands under the mail it answers in the customer's own program.
 */

/** On `CrmMessage.email`. The app shows the part of it in TCrmEmail. */
export type TStoredEmail = TCrmEmail & {
  messageId: string;
  /** Everything before it in its thread, oldest first. */
  references: string[];
};

const MAX_REFERENCES = 20;
const MAX_ATTACHMENTS = 20;
const MAX_ATTACHED_BYTES = 25 * 1024 * 1024;
/** Pictures inside the text travel with it, up to this much. */
const MAX_INLINE_BYTES = 2 * 1024 * 1024;
const MAX_ORIGINAL = 3 * 1024 * 1024;

const JUST_NOW_MS = 60_000;
const FILE = "file:";
const keyOf = (address: string, messageId: string) =>
  `${address} ${messageId}`.slice(0, 500);

// --- Reading the mailboxes ----------------------------------------------------------

/** Reads the mailboxes that are connected now, and no others. */
export function watchAll(): void {
  Mailbox.watch(
    accountsOf("mailbox").map(({ id, account, keys }) => ({
      keys,
      reader: () => ({
        resume: async () => {
          const channel = await ChannelRepository.findByExternalId(account);
          return (channel?.readUpTo ?? {}) as Mailbox.TReadUpTo;
        },
        keep: async (upTo) => {
          const channel = await ChannelRepository.findByExternalId(account);
          if (channel) {
            await ChannelRepository.update(channel.id, { readUpTo: upTo });
          }
        },
        take: (mail) => receive(account, mail),
        trouble: (problem) =>
          void Connections.noteProblem(
            id,
            problem?.message ?? null,
            problem?.isFinal ?? false
          ).catch((error) => log.error("A problem was not kept", { error })),
      }),
    }))
  );
}

type TPerson = { name: string; address: string };
const peopleIn = (list: TParsed["to"]): TPerson[] =>
  (list ?? [])
    .flatMap((one) => (one.group ? one.group : [one]))
    .flatMap(({ name, address }) =>
      address ? [{ name, address: address.toLowerCase() }] : []
    );

/** One message, as it lies in the mailbox. */
export async function receive(
  account: string,
  { raw, receivedAt, isSeen, isOurs }: Mailbox.TArrived
): Promise<void> {
  const channel = await ChannelRepository.findByExternalId(account);
  if (!channel) return;
  let mail: TParsed;
  try {
    const { default: PostalMime } = await import("postal-mime");
    mail = await PostalMime.parse(raw);
  } catch (error) {
    // One that cannot be read must not hold up those after it.
    log.warn("An email could not be read", { error });
    return;
  }

  const messageId = mail.messageId ?? `<${Bun.hash(raw).toString(36)}@none>`;
  const key = keyOf(account, messageId);
  // Sent from here and found again, or read before.
  if (await ConversationRepository.findMessageByExternalId(key)) return;

  const headers = new Map(mail.headers.map((one) => [one.key, one.value]));
  const [from] = peopleIn(mail.from ? [mail.from] : []);
  if (!isOurs && (await isReturned(account, mail, from))) return;

  // A form on a website writes as itself, and says who to answer.
  const [answerTo] = peopleIn(mail.replyTo);
  const to = peopleIn(mail.to);
  const customer = isOurs ? to[0] : (answerTo ?? from);
  if (!customer) return;
  const nobodyWrote = !isOurs && isAutomatic(headers, customer.address);
  if (nobodyWrote && !channel.automatic) return;
  // The AI leaves it to a person: it would answer whoever was made use of.
  const forged = !isOurs && isForged(mail.headers);

  // Mailboxes count in seconds: just now must not land before our last reply.
  const isJustNow = Date.now() - receivedAt.getTime() < JUST_NOW_MS;
  const at = isJustNow ? new Date() : receivedAt;
  const { conversation, created } = await touchConversation({
    channelId: channel.id,
    platform: "EMAIL",
    contactId: await contactFor(customer, answerTo ? null : from),
    externalId: customer.address,
    at,
    sender: isOurs ? "AGENT" : "USER",
    isForPeople: nobodyWrote || forged,
  });

  const { html, files } = await unpack(mail);
  const everyone = [...to, ...peopleIn(mail.cc)].map((one) => one.address);
  const email: TStoredEmail = {
    subject: (mail.subject ?? "").trim().slice(0, 300),
    messageId,
    references: threadOf(mail),
    cc: [...new Set(everyone)].filter(
      (address) => address !== account && address !== customer.address
    ),
    hasOriginal: html !== null,
    ...(forged ? { isForged: true } : {}),
  };
  const said = mail.text?.trim() || textOfHtml(mail.html ?? "");
  const text = withoutHistory(said).slice(0, CRM_EMAIL_TEXT_MAX);
  const [only] = files;
  // A file sent without a word is one message, not an empty one and a file.
  const isFile = !text && files.length === 1 && only !== undefined;
  const base = {
    conversationId: conversation.id,
    sender: isOurs ? ("AGENT" as const) : ("USER" as const),
    ...(isOurs ? { deliveryStatus: "SENT" as const } : {}),
  };
  const stored = await store({
    ...base,
    content: text,
    email,
    externalMessageId: key,
    createdAt: at,
    ...(isFile ? about(only) : {}),
  });
  if (!stored) return;
  if (html) await ConversationRepository.keepOriginal(stored.id, html);
  await announceMessage("EMAIL", conversation.id, stored, created);
  for (const [i, file] of (isFile ? [] : files).entries()) {
    const attached = await store({
      ...base,
      content: "",
      externalMessageId: `${key} ${i + 1}`,
      // Right under it, in order.
      createdAt: new Date(at.getTime() + i + 1),
      ...about(file),
    });
    if (attached) {
      await announceMessage("EMAIL", conversation.id, attached, false);
    }
  }

  const isWaiting = !isOurs && !isSeen;
  if (isWaiting || (isOurs && at >= (conversation.lastInboundAt ?? at))) {
    await ConversationRepository.update(conversation.id, {
      unreadCount: isWaiting ? { increment: 1 } : 0,
    });
  }
  if (isWaiting && !nobodyWrote && !forged) {
    await Automations.onMessage({
      ...conversation,
      text,
      at,
      isFirst: created,
    });
  }
}

async function store(
  data: Parameters<typeof ConversationRepository.createMessage>[0]
) {
  try {
    const message = await ConversationRepository.createMessage(data);
    if (!data.mediaId) return message;
    return ConversationRepository.updateMessage(message.id, {
      mediaUrl: apiUrl.crm.messageMedia(message.id),
    });
  } catch (error) {
    if (isUniqueViolation(error)) return null;
    throw error;
  }
}

/** The mail that one answers comes last, as RFC 5322 has it. */
function threadOf(mail: TParsed): string[] {
  const named = `${mail.references ?? ""} ${mail.inReplyTo ?? ""}`;
  return [...new Set(named.match(/<[^<>\s]+>/g) ?? [])].slice(-MAX_REFERENCES);
}

async function contactFor(customer: TPerson, from: TPerson | null | undefined) {
  const known = await ContactRepository.findByEmail(customer.address);
  if (known) return known.id;
  const name =
    customer.name ||
    (from?.address === customer.address ? from.name : "") ||
    customer.address;
  const made = await ContactRepository.create({
    name: name.trim().slice(0, 120),
    category: "EMAIL",
    email: customer.address,
  });
  return made.id;
}

/** A mail server saying that ours did not get there. */
async function isReturned(
  account: string,
  mail: TParsed,
  from: TPerson | undefined
) {
  const notice = returned(mail, from?.address);
  if (!notice) return false;
  for (const messageId of notice.messageIds) {
    const key = keyOf(account, messageId);
    if (await ConversationRepository.findMessageByExternalId(key)) {
      await applyStatus(key, "FAILED", notice.reason, "EMAIL");
      return true;
    }
  }
  // About something else: treated like any other mail.
  return false;
}

// --- What is in one ------------------------------------------------------------------

type TFile = { id: string; filename: string; type: string };

const KINDS = ["image", "video", "audio"];
const about = ({ id, filename, type }: TFile) => ({
  mediaId: id,
  mediaFilename: filename,
  mediaMimeType: type,
  mediaType: KINDS.find((kind) => type.startsWith(`${kind}/`)) ?? "document",
});

const bytesOf = (content: ArrayBuffer | Uint8Array | string) =>
  typeof content === "string"
    ? new TextEncoder().encode(content)
    : new Uint8Array(content);

/** Files go to storage; pictures the text shows stay in it. */
async function unpack(mail: TParsed) {
  let html = mail.html ?? null;
  let room = MAX_INLINE_BYTES;
  const files: TFile[] = [];
  for (const one of mail.attachments) {
    const bytes = bytesOf(one.content);
    const cid = one.contentId?.replace(/^<|>$/g, "");
    if (cid && html?.includes(`cid:${cid}`)) {
      const isShown = one.mimeType.startsWith("image/") && bytes.length <= room;
      if (isShown) room -= bytes.length;
      html = html.replaceAll(
        `cid:${cid}`,
        isShown
          ? `data:${one.mimeType};base64,${Buffer.from(bytes).toString("base64")}`
          : "data:,"
      );
      if (isShown) continue;
    }
    if (files.length >= MAX_ATTACHMENTS || bytes.length > MAX_ATTACHED_BYTES) {
      continue;
    }
    const key = `attachments/${ulid()}.bin`;
    try {
      await Storage.keep(key, bytes);
    } catch (error) {
      log.error("An attachment could not be kept", { error });
      continue;
    }
    files.push({
      id: `${FILE}${key}`,
      filename: (one.filename || "File").slice(0, 255),
      type: one.mimeType || "application/octet-stream",
    });
  }
  return { html: html && html.length <= MAX_ORIGINAL ? html : null, files };
}

/** The storage key behind a received file; null for other platforms' media. */
export const storedFile = (mediaId: string) =>
  mediaId.startsWith(FILE) ? mediaId.slice(FILE.length) : null;

// --- Writing ---------------------------------------------------------------------------

type TSending = Pick<
  z.output<typeof crmSendMessageSchema>,
  "subject" | "cc" | "mediaUrl" | "mediaFilename" | "mediaMimeType"
>;
type TThread = {
  id: string;
  externalId: string;
  channel: { name: string; externalChannelId: string };
};

const bare = (subject: string) =>
  subject.replace(/^\s*((re|fwd?|bls|balas|aw)\s*:\s*)+/i, "").trim();

/**
 * Subject, copies and place in the thread of a message about to go out. It goes
 * on from the mail it quotes, or else from the last one; another subject starts
 * a thread of its own.
 */
export async function envelope(
  { id, channel }: TThread,
  { subject, cc }: TSending,
  quoted: unknown = null
): Promise<TStoredEmail> {
  const before =
    quoted ?? (await ConversationRepository.latestEmail(id))?.email ?? null;
  const last = before as TStoredEmail | null;
  const goesOn =
    last !== null &&
    (subject === undefined || bare(subject) === bare(last.subject));
  const own = channel.externalChannelId;
  return {
    subject:
      subject ??
      (last
        ? `Re: ${bare(last.subject)}`.trim()
        : `Message from ${channel.name}`),
    messageId: `<${ulid().toLowerCase()}${own.slice(own.lastIndexOf("@"))}>`,
    references: goesOn
      ? [...last.references, last.messageId].slice(-MAX_REFERENCES)
      : [],
    cc: (cc ?? (goesOn ? last.cc : [])).filter((address) => address !== own),
    hasOriginal: false,
  };
}

/** Sends it, and resolves to what it is stored under. */
export async function deliver(
  { externalId, channel }: TThread,
  email: TStoredEmail,
  text: string,
  media: TSending = {},
  isAutomaticReply = false
): Promise<string> {
  const keys = accountOf("mailbox", channel.externalChannelId);
  if (!keys) throw new Mailbox.MailboxError("This mailbox is not connected");
  await Mailbox.send(keys, {
    to: externalId,
    cc: email.cc,
    subject: email.subject,
    text,
    messageId: email.messageId,
    references: email.references,
    isAutomatic: isAutomaticReply,
    attachments: media.mediaUrl
      ? [
          {
            filename: media.mediaFilename ?? "File",
            content: await Storage.read(media.mediaUrl, MAX_ATTACHED_BYTES),
            contentType: media.mediaMimeType ?? "application/octet-stream",
          },
        ]
      : [],
  });
  return keyOf(keys.address, email.messageId);
}

/** Read here is read there. Best effort. */
export function markRead(address: string, externalMessageId: string) {
  Mailbox.markSeen(address, externalMessageId.slice(address.length + 1));
}
