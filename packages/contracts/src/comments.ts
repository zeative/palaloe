import { z } from "zod";

/**
 * Instagram: whoever comments on a post gets a message from the shop. Instagram
 * allows one for each comment, within a week of it.
 */

export type TInstagramPost = {
  id: string;
  url: string;
  caption: string;
  /** Instagram's own address of it, good for a few days; ours once it is kept. */
  picture: string | null;
};

export const COMMENT_MESSAGE_MAX = 1000;

const word = z.string().trim().toLowerCase().min(1).max(40);
export const commentRuleSchema = z.strictObject({
  channelId: z.string().min(1).max(64),
  /** Null: whichever post it is. */
  postId: z.string().regex(/^\d+$/).max(40).nullable(),
  /** The comment has one of these in it; without any, every comment counts. */
  words: z
    .array(word)
    .max(20)
    .transform((words) => [...new Set(words)]),
  message: z.string().trim().min(1, "Write a message").max(COMMENT_MESSAGE_MAX),
  /** Under the comment, for everyone to read. */
  reply: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .transform((value) => value || null),
});
export type TCommentRuleRequest = z.input<typeof commentRuleSchema>;

export const commentRuleSwitchSchema = z.strictObject({
  isActive: z.boolean(),
});
export type TCommentRuleSwitchRequest = z.input<typeof commentRuleSwitchSchema>;

export type TCommentRule = {
  id: string;
  channelId: string;
  post: TInstagramPost | null;
  words: string[];
  message: string;
  reply: string | null;
  isActive: boolean;
  /** How many messages it has sent. */
  sent: number;
  /** Why the last one did not go out; null when it did. */
  problem: string | null;
};
