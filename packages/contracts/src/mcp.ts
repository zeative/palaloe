import { z } from "zod";
import type { TApiFeature } from "./api-keys";
import type { TFeature, TLevel } from "./roles";

/**
 * Palaloe as an MCP server (modelcontextprotocol.io): Claude, ChatGPT and other AI
 * apps work in it as whoever let them in, and never with more than that person's role.
 */

/** Its address, after this install's own. */
export const MCP_PATH = "/mcp";

/** What an AI app can be let into. */
export const MCP_FEATURES = [
  "inbox",
  "contacts",
  "deals",
  "tasks",
  "knowledge",
  "dashboard",
] as const satisfies readonly TFeature[];
export type TMcpFeature = (typeof MCP_FEATURES)[number];
export type TMcpAccess = Record<TMcpFeature, TLevel>;
/** An API key opens these of them. */
export type TMcpKeyFeature = TMcpFeature & TApiFeature;

/** Only to look, or to change things as well. */
export const MCP_LEVELS = ["view", "edit"] as const;
export type TMcpLevel = (typeof MCP_LEVELS)[number];

const text = z.string().max(2000);
/**
 * What an app puts in the address of the page where someone lets it in (OAuth 2.1).
 * The names are the standard's, and whatever else it sends does not matter.
 */
export const mcpAskSchema = z.object({
  client_id: text.min(1),
  redirect_uri: text.min(1),
  response_type: text.optional(),
  code_challenge: text.optional(),
  code_challenge_method: text.optional(),
  resource: text.optional(),
  state: text.optional(),
});
export type TMcpAsk = z.output<typeof mcpAskSchema>;

/** Null: they would rather not. */
export const mcpAnswerSchema = z.strictObject({
  ask: mcpAskSchema,
  level: z.enum(MCP_LEVELS).nullable(),
});
export type TMcpAnswer = z.input<typeof mcpAnswerSchema>;

/** Back to the app, with what came of it. */
export type TMcpWayBack = { redirect: string };
/** Who asks, or the way back when it asked for something that cannot be. */
export type TMcpAsked =
  | (TMcpWayBack & {
      name: string;
      host: string;
      /** What it asked for that cannot be. */
      trouble: string;
    })
  | {
      name: string;
      /** Where it goes back to: "claude.ai", "localhost", or the name of a program. */
      host: string;
      /** A program on the computer of whoever is asked. */
      isLocal: boolean;
      /** What there is for it, as far as their role goes. */
      access: TMcpAccess;
    };

/** One that someone let in. */
export type TMcpApp = {
  id: string;
  name: string;
  host: string;
  level: TMcpLevel;
  /** As whom it works. */
  who: { id: string; name: string };
  createdAt: string;
  usedAt: string | null;
};
export type TMcpApps = {
  /** Null while this install does not know the address it is reached at. */
  address: string | null;
  /** Claude and ChatGPT come from outside, and only to https. */
  isReachable: boolean;
  /** Yours, and everyone's for whoever connects things. The last used first. */
  apps: TMcpApp[];
};
