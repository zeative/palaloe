import type { TPost } from "@palaloe/contracts";
import type { CrmChannel } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import { accountOf, isLive } from "$pkg/connections";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import * as Page from "$pkg/meta/facebook";
import { listenToInstagram, listenToPage } from "$pkg/meta/setup";
import { isUniqueViolation, prisma } from "$pkg/prisma";
import * as Tiktok from "$pkg/tiktok";
import { run, type THappening } from "./automation.engine";
import * as AutomationRepository from "./automation.repository";
import * as ChannelRepository from "./channel.repository";
import * as Facebook from "./facebook.service";
import * as Marketplace from "./marketplace.service";
import * as Outbound from "./outbound";
import { small } from "./pictures.service";
import { asString, isObject } from "./read";
import {
  announceMessage,
  storeMessage,
  touchConversation,
  upsertInstagramContact,
} from "./webhook.service";

/**
 * Someone comments under a post, and the automations for it run. A message it
 * leads to starts a chat like any other, which the team or the AI goes on with.
 */

type TCommenter = THappening["contact"];
const SORTED = { id: true, name: true, stageId: true, tags: true } as const;

// --- Instagram --------------------------------------------------------------------

export async function fromInstagram(
  accountId: string,
  value: Record<string, unknown>
): Promise<void> {
  const id = asString(value.comment_id) ?? asString(value.id);
  const from = isObject(value.from) ? value.from : {};
  const igsid = asString(from.id);
  // Our own replies under a post are comments too.
  if (!id || !igsid || igsid === accountId) return;
  const channel = await ChannelRepository.findByExternalId(accountId);
  if (!channel) return;
  const media = isObject(value.media) ? value.media : {};
  const text = asString(value.text) ?? "";
  // A comment on an ad is one on the post it was made from.
  const postId = asString(media.original_media_id) ?? asString(media.id);
  if (!(await isNew({ id, postId, text }))) return;

  await run({
    trigger: "comment",
    channelId: channel.id,
    text,
    postId,
    contact: (await prisma.crmContact.findUnique({
      where: { instagramId: igsid },
      select: SORTED,
    })) as TCommenter,
    meet: () => upsertInstagramContact(accountId, igsid),
    message: (body) =>
      saying(async () => {
        const sent = await Meta.instagramAnswerComment(accountId, id, body);
        const who = sent.igsid ?? igsid;
        await keep({
          channel,
          contactId: await upsertInstagramContact(accountId, who),
          externalId: who,
          messageId: sent.messageId,
          message: body,
          comment: text,
        });
      }),
    comment: (body) =>
      saying(() => Meta.instagramReplyToComment(accountId, id, body)),
  });
}

// --- Facebook ---------------------------------------------------------------------

/** What happened under the posts of a Page. Only a new comment is one. */
export async function fromFacebook(
  channel: CrmChannel,
  value: Record<string, unknown>
): Promise<void> {
  if (value.item !== "comment" || value.verb !== "add") return;
  const pageId = channel.externalChannelId;
  const id = asString(value.comment_id);
  const from = isObject(value.from) ? value.from : {};
  const author = asString(from.id);
  // Our own replies under a post are comments too.
  if (!id || !author || author === pageId) return;
  const text = asString(value.message) ?? "";
  const postId = asString(value.post_id);
  if (!(await isNew({ id, postId, text }))) return;

  const name = asString(from.name);
  const meet = () => Facebook.upsertContact(pageId, author, name);
  await run({
    trigger: "comment",
    channelId: channel.id,
    text,
    postId,
    contact: (await prisma.crmContact.findUnique({
      where: { facebookId: author },
      select: SORTED,
    })) as TCommenter,
    name,
    meet,
    message: (body) =>
      saying(async () => {
        const sent = await Page.answerComment(pageId, id, body);
        const who = sent.psid ?? author;
        await keep({
          channel,
          contactId: await Facebook.upsertContact(pageId, who, name),
          externalId: who,
          messageId: sent.messageId,
          message: body,
          comment: text,
        });
      }),
    comment: (body) => saying(() => Page.replyToComment(pageId, id, body)),
  });
}

/** What went wrong, in the platform's own words. */
async function saying(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch (error) {
    throw new Error(
      error instanceof Tiktok.TiktokApiError
        ? error.message
        : Outbound.failure(error)
    );
  }
}

/** False when we were told of it before. */
async function isNew(comment: {
  id: string;
  postId: string | null;
  text: string;
}): Promise<boolean> {
  try {
    await prisma.crmComment.create({ data: comment });
    return true;
  } catch (error) {
    if (isUniqueViolation(error)) return false;
    throw error;
  }
}

/** The message in the inbox, over the comment it answers. */
async function keep(sent: {
  channel: CrmChannel;
  contactId: string;
  externalId: string;
  messageId: string | null;
  message: string;
  comment: string;
}) {
  const { channel, contactId, externalId } = sent;
  const at = new Date();
  const { conversation, created } = await touchConversation({
    channelId: channel.id,
    platform: channel.type,
    contactId,
    externalId,
    at,
    sender: "AGENT",
  });
  const stored = await storeMessage({
    conversationId: conversation.id,
    sender: "AGENT",
    isAutomatic: true,
    content: sent.message,
    externalMessageId: sent.messageId,
    deliveryStatus: "SENT",
    createdAt: at,
    quotedContent: sent.comment.slice(0, 300) || "A comment",
    quotedSender: "USER",
  });
  // Null: the platform told us of it before we got here.
  if (stored) {
    await announceMessage(channel.type, conversation.id, stored, created);
  }
}

// --- TikTok -----------------------------------------------------------------------

/**
 * TikTok tells of a comment twice: that it is there, and, when it finds whoever
 * left it eager to buy, that we may write to them. Only the first says under
 * which video, and either can come first. So replying under it and sorting them
 * waits for the first, and the message for both.
 */
export async function fromTiktok(
  channel: CrmChannel,
  event: { id: string; postId: string; text: string; authorId: string | null }
): Promise<void> {
  const known = await prisma.crmComment.findUnique({ where: { id: event.id } });
  if (known?.postId) return; // told twice
  const { id, postId } = event;
  const found = await Marketplace.withTiktok(channel.id, (account) =>
    Tiktok.comment(account, { id, postId })
  ).catch((error) => {
    log.warn("A TikTok comment could not be read", { error });
    return null;
  });
  if (found?.isOurs) return;
  const text = found?.text || event.text || known?.text || "";
  const { mayMessage, answeredAt } = await prisma.crmComment.upsert({
    where: { id },
    create: { id, postId, text },
    update: { postId, text },
  });
  const authorId = found?.authorId ?? event.authorId;
  if (!authorId) return;
  const comment = { ...found, id, postId, text, authorId };
  await answer(channel, comment, (type) => type !== "message");
  if (mayMessage && !answeredAt) {
    await answer(channel, comment, (type) => type === "message");
  }
}

export async function mayMessage(
  channel: CrmChannel,
  event: { id: string; text: string; authorId: string; username: string | null }
): Promise<void> {
  const { id, text } = event;
  const { postId, answeredAt } = await prisma.crmComment.upsert({
    where: { id },
    create: { id, text, mayMessage: true },
    update: { mayMessage: true },
  });
  if (answeredAt) return;
  const write = (under: string | null) =>
    answer(
      channel,
      { ...event, postId: under, name: null },
      (type) => type === "message"
    );
  // Which video it is under only matters when an automation asks for one.
  const rules = postId ? [] : await AutomationRepository.activeFor(["comment"]);
  const isAsked = rules.some(({ conditions }) =>
    conditions.some(({ field }) => field === "post")
  );
  if (!isAsked) return write(postId);
  // Told by now, or never: whoever asks for no video in particular has it.
  setTimeout(async () => {
    const now = await prisma.crmComment.findUnique({ where: { id } });
    if (now && !now.postId && !now.answeredAt) await write(null);
  }, TOLD_WITHIN_MS).unref();
}

/** TikTok takes up to five minutes to tell of a comment. */
const TOLD_WITHIN_MS = 6 * 60_000;

async function answer(
  channel: CrmChannel,
  comment: {
    id: string;
    postId: string | null;
    text: string;
    authorId: string;
    username?: string | null;
    name?: string | null;
    picture?: string | null;
  },
  only: Parameters<typeof run>[1]
) {
  const { id, postId, text, authorId, username = null } = comment;
  const meet = () =>
    Marketplace.upsertBuyer("TIKTOK", {
      id: authorId,
      name: comment.name || username,
      username,
      avatar: comment.picture,
    });
  const find = () =>
    prisma.crmContact.findUnique({
      where: { tiktokId: authorId },
      select: SORTED,
    });
  let contact = await find();
  // Their real name may only be known from here on.
  if (contact && comment.name) {
    await meet();
    contact = await find();
  }
  await run(
    {
      trigger: "comment",
      channelId: channel.id,
      text,
      postId,
      contact,
      name: comment.name,
      meet,
      message: (body) =>
        saying(async () => {
          // Before it goes: one each, whatever becomes of it.
          const { count } = await prisma.crmComment.updateMany({
            where: { id, answeredAt: null },
            data: { answeredAt: new Date() },
          });
          if (count === 0) return;
          const messageId = await Marketplace.withTiktok(
            channel.id,
            (account) => Tiktok.answerComment(account, id, body)
          );
          await keep({
            channel,
            contactId: await meet(),
            externalId: `${Marketplace.COMMENT_CHAT}${id}`,
            messageId: Marketplace.externalMessageId("TIKTOK", messageId),
            message: body,
            comment: text,
          });
        }),
      comment: (body) =>
        saying(async () => {
          if (!postId) return;
          await Marketplace.withTiktok(channel.id, (account) =>
            Tiktok.replyToComment(account, { id, postId }, body)
          );
        }),
    },
    only
  );
}

// --- For automations ----------------------------------------------------------------

const NOT_CONNECTED = () => fail("This account is not connected", 422);
const PLATFORM = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  TIKTOK: "TikTok",
} as const;
type TPlatform = keyof typeof PLATFORM;

/** The accounts whose comments can be read now. */
export async function accounts(): Promise<
  (CrmChannel & { type: TPlatform })[]
> {
  const rows = await prisma.crmChannel.findMany({
    where: { type: { in: ["INSTAGRAM", "FACEBOOK", "TIKTOK"] } },
    include: { marketplaceShop: { select: { status: true } } },
  });
  return rows.filter((row) =>
    row.type === "TIKTOK"
      ? row.marketplaceShop?.status === "ACTIVE"
      : isLive(row)
  ) as (CrmChannel & { type: TPlatform })[];
}

const read = (channel: CrmChannel, id?: string) =>
  channel.type === "TIKTOK"
    ? Marketplace.withTiktok(channel.id, (account) => Tiktok.posts(account, id))
    : channel.type === "FACEBOOK"
      ? Page.posts(channel.externalChannelId, id)
      : Meta.instagramPosts(channel.externalChannelId, id);

export async function posts(channelId: string): Promise<Result<TPost[]>> {
  const channel = (await accounts()).find(({ id }) => id === channelId);
  if (!channel) return NOT_CONNECTED();
  try {
    const found = await read(channel);
    return ok(found.map((post) => ({ ...post, channelId })));
  } catch (error) {
    return fail(refusal(channel, error), 422);
  }
}

/** One of them with its picture small and in it: the platform's address of one ends in days. */
export async function pictured(
  channel: CrmChannel,
  id: string
): Promise<TPost | null> {
  const [post] = await read(channel, id);
  if (!post) return null;
  const bytes =
    post.picture && (await small(post.picture).catch(() => undefined));
  return {
    ...post,
    channelId: channel.id,
    picture: bytes
      ? `data:image/webp;base64,${Buffer.from(bytes).toString("base64")}`
      : null,
  };
}

/** Without this none of them would ever come in. */
export async function listen(
  channel: CrmChannel,
  { messages }: { messages: boolean }
): Promise<void> {
  const { id, type, externalChannelId } = channel;
  if (type === "TIKTOK") {
    await Marketplace.hearTiktok();
    if (messages) await Marketplace.withTiktok(id, Tiktok.allowCommentMessages);
    return;
  }
  if (type === "FACEBOOK") {
    const keys = accountOf("facebook", externalChannelId);
    if (!keys) throw new Error("This Facebook Page is not connected");
    return listenToPage(keys.pageId, keys.accessToken);
  }
  const keys = accountOf("instagram", externalChannelId);
  if (!keys) throw new Error("This Instagram account is not connected");
  await listenToInstagram(keys, { comments: true });
}

export function refusal(channel: CrmChannel, error: unknown): string {
  const type = channel.type as TPlatform;
  const reason =
    type === "TIKTOK"
      ? Marketplace.sendFailure(error)
      : Outbound.failure(error);
  return `${PLATFORM[type]} says: ${reason}`;
}

const KEPT_MS = 30 * 24 * 60 * 60_000;
/** Neither platform tells of a comment again this late. */
export const forget = () =>
  prisma.crmComment.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - KEPT_MS) } },
  });
