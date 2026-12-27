import type {
  commentRuleSchema,
  TCommentRule,
  TInstagramPost,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import { type CrmCommentRule, Prisma } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import { accountOf, isLive } from "$pkg/connections";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import { listenToInstagram } from "$pkg/meta/setup";
import { prisma } from "$pkg/prisma";
import * as ChannelRepository from "./channel.repository";
import * as Outbound from "./outbound";
import { small } from "./pictures.service";
import { asString, isObject } from "./read";
import {
  announceMessage,
  isUniqueViolation,
  storeMessage,
  touchConversation,
  upsertInstagramContact,
} from "./webhook.service";

/**
 * Instagram: someone comments, and gets a message. From there on it is a chat
 * like any other, which the team or the AI goes on with.
 */

// --- When someone comments -------------------------------------------------------

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** As a word of its own: "ada" is not in "kepada". An emoji may touch others. */
export const hasWord = (text: string, word: string) =>
  /[\p{L}\p{N}]/u.test(word)
    ? new RegExp(
        `(^|[^\\p{L}\\p{N}])${escaped(word)}($|[^\\p{L}\\p{N}])`,
        "iu"
      ).test(text)
    : text.includes(word);

type TRule = Pick<CrmCommentRule, "postId" | "words">;
/** The one that says most about this comment: its post, then its words. */
export function ruleFor<T extends TRule>(
  rules: T[],
  postId: string | null,
  text: string
): T | undefined {
  const rank = (rule: T) =>
    (rule.postId ? 2 : 0) + (rule.words.length > 0 ? 1 : 0);
  return rules
    .filter(
      (rule) =>
        (rule.postId === null || rule.postId === postId) &&
        (rule.words.length === 0 ||
          rule.words.some((word) => hasWord(text, word)))
    )
    .toSorted((a, b) => rank(b) - rank(a))[0];
}

export async function handle(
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
  const rules = await prisma.crmCommentRule.findMany({
    where: { channelId: channel.id, isActive: true },
    orderBy: { createdAt: "desc" },
  });
  const media = isObject(value.media) ? value.media : {};
  const text = asString(value.text) ?? "";
  const rule = ruleFor(
    rules,
    // A comment on an ad is one on the post it was made from.
    asString(media.original_media_id) ?? asString(media.id),
    text
  );
  if (!rule) return;
  try {
    await prisma.crmAnsweredComment.create({ data: { id } });
  } catch (error) {
    if (isUniqueViolation(error)) return; // told twice
    throw error;
  }

  try {
    const sent = await Meta.instagramAnswerComment(accountId, id, rule.message);
    await prisma.crmCommentRule.update({
      where: { id: rule.id },
      data: { sent: { increment: 1 }, problem: null },
    });
    await keep(channel.id, accountId, {
      igsid: sent.igsid ?? igsid,
      messageId: sent.messageId,
      message: rule.message,
      comment: text,
    });
  } catch (error) {
    log.error("A comment was not answered", {
      ...Outbound.failureFields(error),
    });
    await prisma.crmCommentRule.update({
      where: { id: rule.id },
      data: { problem: Outbound.failure(error).slice(0, 300) },
    });
    return;
  }
  if (rule.reply) {
    // Whoever cannot write under comments can still send messages.
    await Meta.instagramReplyToComment(accountId, id, rule.reply).catch(
      (error) =>
        log.warn("No reply was left under a comment", {
          ...Outbound.failureFields(error),
        })
    );
  }
}

/** The message in the inbox, over the comment it answers. */
async function keep(
  channelId: string,
  accountId: string,
  {
    igsid,
    messageId,
    message,
    comment,
  }: {
    igsid: string;
    messageId: string | null;
    message: string;
    comment: string;
  }
) {
  const at = new Date();
  const { conversation, created } = await touchConversation({
    channelId,
    platform: "INSTAGRAM",
    contactId: await upsertInstagramContact(accountId, igsid),
    externalId: igsid,
    at,
    sender: "AGENT",
  });
  const stored = await storeMessage({
    conversationId: conversation.id,
    sender: "AGENT",
    content: message,
    externalMessageId: messageId,
    deliveryStatus: "SENT",
    createdAt: at,
    quotedContent: comment.slice(0, 300) || "A comment",
    quotedSender: "USER",
  });
  // Null: Instagram told us of it before we got here.
  if (stored) {
    await announceMessage("INSTAGRAM", conversation.id, stored, created);
  }
}

// --- For the team ------------------------------------------------------------------

const NOT_FOUND = () => fail("This is gone already", 404);

const view = (rule: CrmCommentRule): TCommentRule => ({
  id: rule.id,
  channelId: rule.channelId,
  post: rule.post as TInstagramPost | null,
  words: rule.words,
  message: rule.message,
  reply: rule.reply,
  isActive: rule.isActive,
  sent: rule.sent,
  problem: rule.problem,
});

export async function list(): Promise<Result<TCommentRule[]>> {
  const rules = await prisma.crmCommentRule.findMany({
    orderBy: { createdAt: "desc" },
  });
  return ok(rules.map(view));
}

export async function posts(
  channelId: string
): Promise<Result<TInstagramPost[]>> {
  const channel = await instagramOf(channelId);
  if (!channel) return fail("This account is not connected", 422);
  try {
    return ok(await Meta.instagramPosts(channel.externalChannelId));
  } catch (error) {
    return fail(`Instagram says: ${Outbound.failure(error)}`, 422);
  }
}

async function instagramOf(channelId: string) {
  const channel = await ChannelRepository.findById(channelId);
  return channel?.type === "INSTAGRAM" && isLive(channel) ? channel : null;
}

export async function save(
  { postId, ...data }: z.output<typeof commentRuleSchema>,
  id?: string
): Promise<Result<TCommentRule>> {
  const channel = await instagramOf(data.channelId);
  if (!channel) return fail("This account is not connected", 422);
  const before = id
    ? await prisma.crmCommentRule.findUnique({ where: { id } })
    : null;
  if (id && !before) return NOT_FOUND();
  const account = channel.externalChannelId;
  let post = before?.postId === postId ? before?.post : null;
  try {
    // Without this none of them would ever come in.
    const token = accountOf("instagram", account)?.accessToken as string;
    await listenToInstagram(account, token, { comments: true });
    if (postId && !post) post = await pictured(account, postId);
  } catch (error) {
    return fail(
      `Instagram says: ${Outbound.failure(error)}. Its token needs instagram_business_manage_comments: generate it again with that ticked.`,
      422
    );
  }
  const row = {
    ...data,
    postId,
    post: (postId && post) || Prisma.DbNull,
    problem: null,
  };
  const rule = before
    ? await prisma.crmCommentRule.update({
        where: { id: before.id },
        data: row,
      })
    : await prisma.crmCommentRule.create({ data: { id: ulid(), ...row } });
  return ok(view(rule));
}

/** Its picture small and with it: Instagram's address of one ends in days. */
async function pictured(account: string, id: string) {
  const [post] = await Meta.instagramPosts(account, id);
  if (!post) return null;
  const bytes =
    post.picture && (await small(post.picture).catch(() => undefined));
  return {
    ...post,
    picture: bytes
      ? `data:image/webp;base64,${Buffer.from(bytes).toString("base64")}`
      : null,
  };
}

export async function setActive(
  id: string,
  isActive: boolean
): Promise<Result<null>> {
  const { count } = await prisma.crmCommentRule.updateMany({
    where: { id },
    data: { isActive },
  });
  return count > 0 ? ok(null) : NOT_FOUND();
}

export async function remove(id: string): Promise<Result<null>> {
  const { count } = await prisma.crmCommentRule.deleteMany({ where: { id } });
  return count > 0 ? ok(null) : NOT_FOUND();
}
