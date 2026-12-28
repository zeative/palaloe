import type {
  TAutomationAction,
  TAutomationCondition,
  TAutomationTrigger,
} from "@palaloe/contracts";
import { NAME_SLOT } from "@palaloe/contracts";

/** Whether an automation is for what just happened. Pure, so it is easily tested. */

/** What happened, as far as a condition can ask. */
export type TOccasion = {
  trigger: TAutomationTrigger;
  channelId: string | null;
  /** What they wrote, in a chat or under a post. */
  text?: string;
  postId?: string | null;
  stageId: string | null;
  tags: string[];
  /** The ones they were just given. */
  newTags?: string[];
  /** On Instagram: whether they follow us, and we them. */
  follows?: { us: boolean; them: boolean };
  /** Where their deal was moved to. */
  dealStageId?: string | null;
  at: Date;
};

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** As a word of its own: "ada" is not in "kepada". An emoji may touch others. */
export const hasWord = (text: string, word: string) =>
  /[\p{L}\p{N}]/u.test(word)
    ? new RegExp(
        `(^|[^\\p{L}\\p{N}])${escaped(word)}($|[^\\p{L}\\p{N}])`,
        "iu"
      ).test(text)
    : text.includes(word);

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
type THours = Extract<TAutomationCondition, { field: "hours" }>;
/** Between two times there, on one of the days. A night counts to the day it began. */
export function isWithin(at: Date, { from, to, days, zone }: THours): boolean {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const part = (type: string) =>
    parts.find((one) => one.type === type)?.value ?? "";
  const now = `${part("hour")}:${part("minute")}`;
  const today = DAYS.indexOf(part("weekday"));
  if (from < to) return days.includes(today) && now >= from && now < to;
  return (
    (now >= from && days.includes(today)) ||
    (now < to && days.includes((today + 6) % 7))
  );
}

function holds(one: TAutomationCondition, what: TOccasion): boolean {
  switch (one.field) {
    case "words":
      return one.values.some((word) => hasWord(what.text ?? "", word));
    case "post":
      return one.values.some(
        ({ channelId, id }) =>
          channelId === what.channelId && id === what.postId
      );
    case "account":
      return one.values.includes(what.channelId ?? "");
    case "stage":
      return one.values.includes(what.stageId ?? "");
    case "tag":
      // Given a tag, it is about that one and not what they had.
      return one.values.some((tag) =>
        (what.newTags ?? what.tags).includes(tag)
      );
    case "follows": {
      const { us, them } = what.follows ?? { us: false, them: false };
      return one.values.some((who) =>
        who === "us" ? us : who === "them" ? them : us && them
      );
    }
    case "deal-stage":
      return one.values.includes(what.dealStageId ?? "");
    case "hours":
      return isWithin(what.at, one);
  }
}

export const isFor = (
  { conditions }: { conditions: TAutomationCondition[] },
  what: TOccasion
) => conditions.every((one) => holds(one, what) === one.is);

type TRule = {
  trigger: TAutomationTrigger;
  conditions: TAutomationCondition[];
  actions: TAutomationAction[];
};
/** How much it says about the occasion: a post, then words, then the rest. */
const rank = ({ trigger, conditions }: TRule) =>
  conditions.reduce(
    (sum, { field, is }) =>
      sum + (!is ? 1 : field === "post" ? 40 : field === "words" ? 20 : 2),
    trigger === "first-message" ? 1 : 0
  );

/**
 * The ones for this occasion, the one that says most about it last: where two of
 * them disagree, that one has the last word.
 */
export const chosen = <T extends TRule>(rules: T[], what: TOccasion): T[] =>
  rules
    .filter((rule) => isFor(rule, what))
    .toSorted((a, b) => rank(a) - rank(b));

/** Which of them writes: one message is enough, and the best one has it. */
export const writer = <T extends TRule>(
  picked: T[],
  type: "message" | "comment"
): T | undefined =>
  picked.findLast(({ actions }) => actions.some((one) => one.type === type));

/** With their first name in it; without a name, without the gap it leaves. */
export function addressed(text: string, name: string | null): string {
  const first = name?.trim().split(/\s+/)[0] ?? "";
  if (first) return text.replaceAll(NAME_SLOT, first);
  return text
    .replaceAll(new RegExp(`[ ,]*${escaped(NAME_SLOT)}`, "g"), "")
    .trim();
}
