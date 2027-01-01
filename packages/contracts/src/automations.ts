import { z } from "zod";
import { CRM_TEXT_MAX } from "./crm";
import type { TContactRef } from "./deals";
import { tagNameSchema } from "./labels";
import { TASK_TITLE_MAX } from "./tasks";

/**
 * What happens by itself: when something does (one trigger), if it is the right
 * one (every condition), then this (its actions, in order).
 */

export const AUTOMATION_TRIGGERS = [
  "comment",
  "first-message",
  "message",
  "missed-call",
  "stage",
  "tag",
  "deal-stage",
  "deal-won",
  "deal-lost",
] as const;
export type TAutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number];

/** Under a post: TikTok takes half of what Instagram does. */
export const COMMENT_REPLY_MAX = 150;
/** The message to whoever commented. */
export const COMMENT_MESSAGE_MAX = 1000;
/** So many people can be told of one thing. */
export const NOTIFY_MAX = 5;

/** The customer follows us, we follow them, or both. */
export const FOLLOWS = ["us", "them", "both"] as const;
export type TFollows = (typeof FOLLOWS)[number];

const id = z.string().min(1).max(64);
/** False: the other way around. */
const is = z.boolean();
const some = <T extends z.ZodType>(item: T) => z.array(item).min(1).max(20);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Like 09:00");
const zone = z
  .string()
  .max(60)
  .refine((value) => {
    try {
      return Boolean(new Intl.DateTimeFormat("en", { timeZone: value }));
    } catch {
      return false;
    }
  }, "Not a time zone");

export const automationConditionSchema = z.discriminatedUnion("field", [
  /** One of these is in what they wrote. */
  z.strictObject({
    field: z.literal("words"),
    is,
    values: some(z.string().trim().toLowerCase().min(1).max(40)),
  }),
  z.strictObject({
    field: z.literal("post"),
    is,
    values: some(
      // Facebook's begin with the Page's number: "<page>_<post>".
      z.strictObject({
        channelId: id,
        id: z.string().regex(/^\d{1,40}(_\d{1,40})?$/),
      })
    ),
  }),
  /** Which account of ours it came in on. */
  z.strictObject({ field: z.literal("account"), is, values: some(id) }),
  z.strictObject({ field: z.literal("stage"), is, values: some(id) }),
  z.strictObject({ field: z.literal("tag"), is, values: some(tagNameSchema) }),
  /** On Instagram: who follows whom. Elsewhere nobody does. */
  z.strictObject({
    field: z.literal("follows"),
    is,
    values: some(z.enum(FOLLOWS)),
  }),
  /** Which stage of the deals it was moved to. */
  z.strictObject({ field: z.literal("deal-stage"), is, values: some(id) }),
  /** Past midnight when it ends before it starts. */
  z.strictObject({
    field: z.literal("hours"),
    is,
    from: time,
    to: time,
    /** Sunday is 0. */
    days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    zone,
  }),
]);
export type TAutomationCondition = z.output<typeof automationConditionSchema>;
export type TConditionField = TAutomationCondition["field"];

export const automationActionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("message"),
    text: z.string().trim().min(1, "Write a message").max(CRM_TEXT_MAX),
  }),
  /** Under the comment, for everyone to read. */
  z.strictObject({
    type: z.literal("comment"),
    text: z.string().trim().min(1, "Write a reply").max(COMMENT_REPLY_MAX),
  }),
  /** To someone else, who wants to know: the owner, the warehouse. */
  z.strictObject({
    type: z.literal("notify"),
    to: z
      .array(z.strictObject({ contactId: id, channelId: id }))
      .min(1, "Pick someone")
      .max(NOTIFY_MAX),
    text: z.string().trim().min(1, "Write a message").max(CRM_TEXT_MAX),
  }),
  z.strictObject({ type: z.literal("stage"), stageId: id }),
  z.strictObject({ type: z.literal("tag"), tags: some(tagNameSchema) }),
  z.strictObject({ type: z.literal("untag"), tags: some(tagNameSchema) }),
  z.strictObject({ type: z.literal("assign"), userId: id }),
  z.strictObject({ type: z.literal("hand"), to: z.enum(["AI", "TEAM"]) }),
  /** Unless they have an open one already. */
  z.strictObject({ type: z.literal("deal"), stageId: id }),
  /** Unless the same one is still to be done for them. */
  z.strictObject({
    type: z.literal("task"),
    title: z.string().trim().min(1, "Say what to do").max(TASK_TITLE_MAX),
    /** Due this many days from then. */
    days: z.number().int().min(0).max(365),
    /** Null: whoever has the deal or the chat. */
    userId: id.nullable(),
  }),
]);
export type TAutomationAction = z.output<typeof automationActionSchema>;
export type TActionType = TAutomationAction["type"];

const CHAT = {
  conditions: ["account", "hours", "stage", "tag"],
  actions: [
    "message",
    "task",
    "deal",
    "stage",
    "tag",
    "untag",
    "assign",
    "hand",
    "notify",
  ],
} satisfies TTakes;
const DEAL = {
  conditions: ["stage", "tag", "account"],
  actions: [
    "message",
    "notify",
    "task",
    "stage",
    "tag",
    "untag",
    "assign",
    "hand",
  ],
} satisfies TTakes;
type TTakes = { conditions: TConditionField[]; actions: TActionType[] };
/** What goes with each trigger, in the order it is offered. */
export const TRIGGER_TAKES: Record<TAutomationTrigger, TTakes> = {
  comment: {
    conditions: ["words", "post", "account", "hours", "stage", "tag"],
    actions: [
      "message",
      "comment",
      "deal",
      "task",
      "stage",
      "tag",
      "untag",
      "notify",
    ],
  },
  "first-message": {
    ...CHAT,
    conditions: ["words", ...CHAT.conditions, "follows"],
  },
  message: {
    ...CHAT,
    conditions: ["words", ...CHAT.conditions, "follows"],
  },
  "missed-call": CHAT,
  stage: { ...CHAT, conditions: ["stage", "tag", "account"] },
  tag: { ...CHAT, conditions: ["tag", "stage", "account"] },
  "deal-stage": { ...DEAL, conditions: ["deal-stage", ...DEAL.conditions] },
  "deal-won": DEAL,
  "deal-lost": DEAL,
};

export const automationSchema = z
  .strictObject({
    trigger: z.enum(AUTOMATION_TRIGGERS),
    conditions: z.array(automationConditionSchema).max(10),
    actions: z.array(automationActionSchema).min(1, "Say what to do").max(10),
  })
  .superRefine(({ trigger, conditions, actions }, ctx) => {
    const takes = TRIGGER_TAKES[trigger];
    const refuse = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });
    for (const [i, { field }] of conditions.entries()) {
      if (!takes.conditions.includes(field)) {
        refuse(["conditions", i], "This does not go with it");
      }
    }
    for (const [i, action] of actions.entries()) {
      if (!takes.actions.includes(action.type)) {
        refuse(["actions", i], "This does not go with it");
      }
      if (
        trigger === "comment" &&
        action.type === "message" &&
        action.text.length > COMMENT_MESSAGE_MAX
      ) {
        refuse(
          ["actions", i, "text"],
          `${COMMENT_MESSAGE_MAX} letters at most`
        );
      }
      const twice = actions.findIndex(({ type }) => type === action.type) < i;
      if (twice) refuse(["actions", i], "Once is enough");
    }
  });
export type TAutomationRequest = z.input<typeof automationSchema>;

export const automationSwitchSchema = z.strictObject({ isActive: z.boolean() });
export type TAutomationSwitchRequest = z.input<typeof automationSwitchSchema>;

/** A post or video of ours. */
export type TPost = {
  id: string;
  channelId: string;
  url: string;
  caption: string;
  /** The platform's own address of it, good for a few days; ours once it is kept. */
  picture: string | null;
};

export type TAutomation = {
  id: string;
  trigger: TAutomationTrigger;
  conditions: TAutomationCondition[];
  actions: TAutomationAction[];
  /** The posts its conditions name, to be recognised by. */
  posts: TPost[];
  /** Whoever it tells of it, to be recognised by. */
  people: TContactRef[];
  isActive: boolean;
  /** How often it did something. */
  runs: number;
  /** Why the last time failed; null when it did not. */
  problem: string | null;
};
