import { z } from "zod";
import { formatWhatsappNumber, normalizeWhatsappNumber } from "./phone";

/**
 * Whom the AI answers, and what calls it: the shop's own people, the word that starts
 * a message to it in a group, the word that lets it start over, and what it remembers.
 */

/** Whose private chats go to the AI by themselves. */
export const CRM_AI_AUDIENCES = ["EVERYONE", "TEAM"] as const;
export type TCrmAiAudience = (typeof CRM_AI_AUDIENCES)[number];

// --- The shop's own people ---------------------------------------------------------

export const TEAM_MAX = 100;
const EMAIL = /^[^\s@:]+@[^\s@:]+\.[^\s@:]+$/;
const USERNAME = /^@?([a-z0-9._]{2,32})$/;
const NUMBER = /^[1-9]\d{7,14}$/;

/** Where people go by a name they chose. The same one elsewhere may be anybody's. */
export const NAMED_AT = ["instagram", "tiktok", "discord", "threads"] as const;
export type TNamedAt = (typeof NAMED_AT)[number];

/** "sari.shop", of "@Sari.Shop"; null when it is no username. */
export const usernameOf = (text: string): string | null =>
  USERNAME.exec(text.trim().toLowerCase())?.[1] ?? null;

/**
 * Someone, by what a platform knows them by: "6281234567890", "sari@shop.id" or
 * "instagram:sari.shop". Null when it is none of these, or a username does not say
 * where.
 */
export function personKeyOf(text: string): string | null {
  const typed = text.trim().toLowerCase();
  if (EMAIL.test(typed)) return typed;
  if (/^[+\d][\d\s().-]*$/.test(typed)) {
    const digits = normalizeWhatsappNumber(typed);
    return NUMBER.test(digits) ? digits : null;
  }
  const at = NAMED_AT.find((one) => typed.startsWith(`${one}:`));
  const name = at && usernameOf(typed.slice(at.length + 1));
  return name ? `${at}:${name}` : null;
}
/** As a person writes it, and where that is, for a username. */
export function personLabel(key: string): { text: string; at?: TNamedAt } {
  if (NUMBER.test(key)) return { text: formatWhatsappNumber(key) };
  const at = NAMED_AT.find((one) => key.startsWith(`${one}:`));
  return at ? { text: `@${key.slice(at.length + 1)}`, at } : { text: key };
}

const personSchema = z
  .string()
  .max(200)
  .transform((text, ctx) => {
    const key = personKeyOf(text);
    if (key) return key;
    ctx.addIssue({
      code: "custom",
      message:
        "Enter a number, an email address, or a username like instagram:yourshop",
    });
    return z.NEVER;
  });
export const teamSchema = z
  .array(personSchema)
  .max(TEAM_MAX, `${TEAM_MAX} is the most there can be`)
  .transform((all) => [...new Set(all)]);

// --- Calling it ----------------------------------------------------------------------

export const CALL_WORDS_MAX = 5;
/** What is said to it, in small letters and with one space at most in between. */
const word = (most: number) =>
  z
    .string()
    .trim()
    .min(2, "Two letters at least")
    .max(most)
    .transform((text) => text.toLowerCase().replace(/\s+/g, " "));

export const callWordsSchema = z
  .array(word(30))
  .max(CALL_WORDS_MAX, `${CALL_WORDS_MAX} is the most there can be`)
  .transform((all) => [...new Set(all)]);

/** "/rst". Nobody should say it by accident, so it is more than a letter. */
export const resetWordSchema = word(30)
  .nullable()
  .or(z.literal("").transform(() => null));

/** What a text is without the word it starts with; null when it starts with none. */
export function afterCall(
  text: string,
  words: readonly string[]
): string | null {
  const said = text.trimStart();
  for (const one of words) {
    if (said.slice(0, one.length).toLowerCase() !== one) continue;
    const rest = said.slice(one.length);
    // "kopi" does not start with "ko".
    if (rest && /^[\p{L}\p{N}_]/u.test(rest)) continue;
    return rest.replace(/^[\s,.:;!?-]+/, "");
  }
  return null;
}

// --- The groups of an account -----------------------------------------------------

export type TCrmGroup = {
  /** The conversation's. */
  id: string;
  name: string;
  avatarUrl: string | null;
  /** The AI answers there. */
  isOn: boolean;
  lastMessageAt: string;
};
export const GROUPS_MAX = 500;
export const crmGroupsSchema = z.strictObject({
  /** Left out: all of them. */
  ids: z.array(z.string().min(1).max(64)).min(1).max(GROUPS_MAX).optional(),
  isOn: z.boolean(),
});
export type TCrmGroupsRequest = z.input<typeof crmGroupsSchema>;

// --- What it remembers --------------------------------------------------------------

/** Of one person. Past it the oldest goes. */
export const MEMORIES_MAX = 40;
export const MEMORY_MAX = 200;
export type TCrmMemory = { id: string; fact: string; createdAt: string };
