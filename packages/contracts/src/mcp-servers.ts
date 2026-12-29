import { z } from "zod";
import { serviceKeySchema, serviceUrlSchema } from "./services";
import { TOOL_NAME_MAX, TOOL_WHEN_MAX } from "./tools";

/**
 * MCP servers whose tools the AI may use (modelcontextprotocol.io). What each tool is
 * called and asks for comes from the server; which of them are on is said here.
 */

export const MCP_SERVERS_MAX = 10;
/** On at one server. A model reads what each does before every answer. */
export const MCP_TOOLS_MAX = 40;

/** What the server says a tool does there; null when it does not say. */
export type TMcpEffect =
  /** Looks something up. */
  | "reads"
  /** Adds to what is there, and takes nothing away. */
  | "adds"
  /** Changes or deletes. */
  | "changes";

export type TMcpTool = {
  name: string;
  title: string;
  about: string;
  effect: TMcpEffect | null;
};

/** On from the start: what cannot do harm, should a customer talk the AI into it. */
export const isHarmless = ({ effect }: Pick<TMcpTool, "effect">) =>
  effect === "reads" || effect === "adds";

export const mcpServerSchema = z.strictObject({
  name: z.string().trim().min(1, "Give it a name").max(TOOL_NAME_MAX),
  /** When the AI should turn to it. Its tools say what they do themselves. */
  when: z.string().trim().max(TOOL_WHEN_MAX).default(""),
  url: serviceUrlSchema,
  key: serviceKeySchema,
  /** The names of those that are on. */
  tools: z
    .array(z.string().min(1).max(200))
    .max(MCP_TOOLS_MAX, `${MCP_TOOLS_MAX} is the most that can be on`)
    .transform((all) => [...new Set(all)]),
  /** In groups as well, where everyone reads the answer. */
  inGroups: z.boolean().default(false),
  /** It is told who is writing, as the platform says. */
  tellsWho: z.boolean().default(false),
  isOn: z.boolean().default(true),
});
export type TMcpServerRequest = z.input<typeof mcpServerSchema>;

export const mcpSwitchSchema = z.strictObject({ isOn: z.boolean() });

/** What is at an address, before it is saved. */
export const lookMcpSchema = z.strictObject({
  /** The one it is, for the key that is kept already. */
  id: z.string().max(64).optional(),
  url: serviceUrlSchema,
  key: serviceKeySchema,
});
export type TLookMcpRequest = z.input<typeof lookMcpSchema>;
export type TMcpOffer = {
  /** What the server calls itself; "" when it does not say. */
  name: string;
  tools: TMcpTool[];
};

export type TMcpServer = {
  id: string;
  name: string;
  when: string;
  /** Only where it is, for who may not change it: some have their key in there. */
  url: string;
  hasKey: boolean;
  /** All it has, on or not. */
  tools: TMcpTool[];
  /** The names of those that are on. */
  on: string[];
  inGroups: boolean;
  tellsWho: boolean;
  isOn: boolean;
  /** How often one of them was used. */
  runs: number;
  /** Why the last time failed; null when it did not. */
  problem: string | null;
};

/**
 * Where a server that is told who is writing finds it: in `_meta` of a call, under
 * these names. What the AI passes as arguments is only what someone typed.
 */
export const MCP_META = {
  customer: "io.github.zeative.palaloe/customer",
  chat: "io.github.zeative.palaloe/chat",
  isTest: "io.github.zeative.palaloe/isTest",
} as const;
