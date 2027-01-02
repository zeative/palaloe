import { z } from "zod";

/**
 * Who may see and change what. A role is a name and a level for each part of
 * Palaloe; the ones it comes with can be changed, copied and thrown away, all but
 * the owner's, who may do everything.
 */

export const FEATURES = [
  "inbox",
  "calls",
  "contacts",
  "deals",
  "tasks",
  "labels",
  "snippets",
  "campaigns",
  "automations",
  "dashboard",
  "ai",
  "knowledge",
  "connections",
  "team",
  "app",
] as const;
export type TFeature = (typeof FEATURES)[number];

/** Each has what is before it as well. */
export const LEVELS = ["none", "view", "edit"] as const;
export type TLevel = (typeof LEVELS)[number];
export type TAccess = Record<TFeature, TLevel>;

/** Nothing on it can be changed: seeing is all there is. */
export const VIEW_ONLY: readonly TFeature[] = ["dashboard"];

export const OWNER = "OWNER";

const every = (level: TLevel): TAccess =>
  Object.fromEntries(FEATURES.map((feature) => [feature, level])) as TAccess;
export const FULL_ACCESS = every("edit");

export const can = (
  access: TAccess,
  feature: TFeature,
  level: TLevel = "view"
): boolean => LEVELS.indexOf(access[feature]) >= LEVELS.indexOf(level);

/** Nobody hands out more than they have themselves. */
export const isWithin = (theirs: TAccess, mine: TAccess): boolean =>
  FEATURES.every((feature) => can(mine, feature, theirs[feature]));

export type TTeamRole = {
  id: string;
  name: string;
  access: TAccess;
} & TRolePlaces;
/** Where someone with it works. */
export type TRolePlaces = {
  /** Which accounts; null for every one there is, and those to come. */
  channels: string[] | null;
  /**
   * What of those is closed to them: a server, a category or a channel of Discord by its
   * number, all private chats (`dmsOf`) or groups (`groupsOf`) of an account, each with
   * whatever comes into it later, or a single chat (`oneChat`).
   */
  closed: string[];
};
export const EVERYWHERE: TRolePlaces = { channels: null, closed: [] };
/** The private chats of an account, by its channel here. */
export const dmsOf = (channelId: string) => `dm:${channelId}`;
/** Its groups. What Discord has instead goes by a number of its own. */
export const groupsOf = (channelId: string) => `group:${channelId}`;
/** One chat, which is not on Discord, with a person or a group. */
export const oneChat = (conversationId: string) => `chat:${conversationId}`;
export type TTeamRoleInUse = TTeamRole & {
  /** How many people have it. One in use cannot be deleted. */
  people: number;
};

const role = (id: string, name: string, access: Partial<TAccess>) => ({
  id,
  name,
  access: { ...every("none"), ...access },
  ...EVERYWHERE,
});

/** What an install starts with. The first two are older than roles are. */
export const DEFAULT_ROLES: readonly TTeamRole[] = [
  { id: OWNER, name: "Owner", access: FULL_ACCESS, ...EVERYWHERE },
  role("ADMIN", "Admin", {
    inbox: "edit",
    calls: "edit",
    contacts: "edit",
    deals: "edit",
    tasks: "edit",
    labels: "edit",
    snippets: "edit",
    campaigns: "edit",
    automations: "edit",
    dashboard: "view",
    ai: "edit",
    knowledge: "edit",
    connections: "view",
    team: "view",
  }),
  role("MANAGER", "Manager", {
    inbox: "edit",
    calls: "edit",
    contacts: "edit",
    deals: "edit",
    tasks: "edit",
    labels: "edit",
    snippets: "edit",
    campaigns: "edit",
    automations: "edit",
    dashboard: "view",
    ai: "view",
    knowledge: "edit",
    connections: "view",
    team: "edit",
  }),
  role("AGENT", "Agent", {
    inbox: "edit",
    calls: "edit",
    contacts: "edit",
    deals: "edit",
    tasks: "edit",
    labels: "view",
    snippets: "edit",
    knowledge: "view",
  }),
  role("MARKETING", "Marketing", {
    inbox: "view",
    contacts: "edit",
    deals: "edit",
    tasks: "edit",
    labels: "edit",
    snippets: "view",
    campaigns: "edit",
    automations: "edit",
    dashboard: "view",
    knowledge: "view",
  }),
  role("TRAINER", "AI trainer", {
    inbox: "view",
    snippets: "view",
    dashboard: "view",
    ai: "edit",
    knowledge: "edit",
  }),
  role("VIEWER", "Viewer", {
    inbox: "view",
    calls: "view",
    contacts: "view",
    deals: "view",
    tasks: "view",
    labels: "view",
    snippets: "view",
    campaigns: "view",
    automations: "view",
    dashboard: "view",
    ai: "view",
    knowledge: "view",
  }),
];

/** As it is stored: what a role was made without, it does not have. */
export function accessOf(id: string, stored: unknown): TAccess {
  if (id === OWNER) return FULL_ACCESS;
  const levels = (stored ?? {}) as Partial<Record<TFeature, unknown>>;
  return Object.fromEntries(
    FEATURES.map((feature) => {
      const level = LEVELS.find((one) => one === levels[feature]) ?? "none";
      const isTooMuch = level === "edit" && VIEW_ONLY.includes(feature);
      return [feature, isTooMuch ? "view" : level];
    })
  ) as TAccess;
}

const accessSchema = z
  .strictObject(
    Object.fromEntries(
      FEATURES.map((feature) => [feature, z.enum(LEVELS)])
    ) as Record<
      TFeature,
      z.ZodEnum<{ none: "none"; view: "view"; edit: "edit" }>
    >
  )
  .partial();

const name = z
  .string()
  .trim()
  .min(2, "Enter at least 2 characters")
  .max(40, "Use at most 40 characters");

const placesSchema = {
  channels: z
    .array(z.string().min(1).max(64))
    .min(1, "Choose at least one channel")
    .max(500)
    .nullable()
    .optional(),
  closed: z
    .array(z.string().regex(/^(\d{1,20}|(dm|group|chat):[0-9A-Za-z_-]{1,64})$/))
    .max(2000)
    .optional(),
};
export const addRoleSchema = z.strictObject({
  name,
  access: accessSchema,
  ...placesSchema,
});
export type TAddRoleRequest = z.input<typeof addRoleSchema>;
export const updateRoleSchema = addRoleSchema.partial();
export type TUpdateRoleRequest = z.input<typeof updateRoleSchema>;
