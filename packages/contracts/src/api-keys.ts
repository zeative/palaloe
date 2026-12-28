import { z } from "zod";
import { can, type TAccess, type TFeature } from "./roles";

/** Keys for a company's own systems, to read and change what is here (open.ts). */

/** What the open API is about; a key has a level for each. */
export const API_FEATURES = [
  "contacts",
  "deals",
  "tasks",
  "inbox",
] as const satisfies readonly TFeature[];
export type TApiFeature = (typeof API_FEATURES)[number];
export type TApiAccess = Pick<TAccess, TApiFeature>;

export const API_KEYS_MAX = 50;
/** What one starts with, so that a leaked one is found by whoever looks for them. */
export const API_KEY_PREFIX = "plk_";

const level = z.enum(["none", "view", "edit"]).default("none");
export const apiKeySchema = z.strictObject({
  name: z.string().trim().min(1, "Give it a name").max(60),
  access: z
    .strictObject({
      contacts: level,
      deals: level,
      tasks: level,
      inbox: level,
    })
    .refine(
      (access) => API_FEATURES.some((feature) => access[feature] !== "none"),
      "Let it see something"
    ),
});
export type TApiKeyRequest = z.input<typeof apiKeySchema>;

/** Nobody gives a key more than they have themselves. */
export const isKeyWithin = (theirs: TApiAccess, mine: TAccess): boolean =>
  API_FEATURES.every((feature) => can(mine, feature, theirs[feature]));

export type TApiKey = {
  id: string;
  name: string;
  /** Its last characters, to tell two apart. */
  hint: string;
  access: TApiAccess;
  createdAt: string;
  /** Null: never. */
  usedAt: string | null;
};
/** Where they knock, and the keys there are. */
export type TApiKeys = {
  /** Null while this install does not know the address it is reached at. */
  address: string | null;
  keys: TApiKey[];
};
/** The one time the key itself is seen. */
export type TNewApiKey = TApiKey & { key: string };
