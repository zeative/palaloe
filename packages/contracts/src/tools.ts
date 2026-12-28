import { z } from "zod";
import { FIELD_KINDS, type TFieldKind } from "./fields";
import { serviceKeySchema, serviceUrlSchema } from "./services";

/**
 * What the AI can ask of a company's own service while it talks to a customer, and
 * who looks at its answer before it goes out.
 */

export const OWN_TOOLS_MAX = 20;
export const TOOL_INPUTS_MAX = 10;
export const TOOL_NAME_MAX = 60;
export const TOOL_WHEN_MAX = 500;

/** "Cek member" is `cek_member` to the AI and to the service. */
export const toolKeyOf = (name: string): string =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/, "");

const named = (max: number) =>
  z
    .string()
    .trim()
    .min(1, "Give it a name")
    .max(max)
    .refine((name) => toolKeyOf(name) !== "", "Use a letter or a number");

/** One thing the AI has to find out before it can ask. */
export const toolInputSchema = z
  .strictObject({
    name: named(40).transform(toolKeyOf),
    kind: z.enum(FIELD_KINDS),
    /** What to choose from, for that kind. */
    options: z
      .array(z.string().trim().min(1).max(60))
      .max(30)
      .default([])
      .transform((all) => [...new Set(all)]),
    /** For the AI: what it is, and what one looks like. */
    about: z.string().trim().max(200).default(""),
    isRequired: z.boolean().default(true),
  })
  .refine(({ kind, options }) => kind !== "choice" || options.length > 0, {
    path: ["options"],
    message: "Add something to choose from",
  });
export type TToolInput = z.output<typeof toolInputSchema>;

export const ownToolSchema = z
  .strictObject({
    name: named(TOOL_NAME_MAX),
    /** When the AI should use it, in words. */
    when: z.string().trim().min(1, "Say when to use it").max(TOOL_WHEN_MAX),
    url: serviceUrlSchema,
    key: serviceKeySchema,
    inputs: z.array(toolInputSchema).max(TOOL_INPUTS_MAX).default([]),
    /** It changes something there, so it is never used only to try out a draft. */
    isAction: z.boolean().default(false),
    /** In groups as well, where everyone reads the answer. */
    inGroups: z.boolean().default(false),
    isOn: z.boolean().default(true),
  })
  .superRefine(({ inputs }, ctx) => {
    for (const [i, { name }] of inputs.entries()) {
      if (inputs.findIndex((one) => one.name === name) < i) {
        ctx.addIssue({
          code: "custom",
          path: ["inputs", i, "name"],
          message: "There is one with this name",
        });
      }
    }
  });
export type TOwnToolRequest = z.input<typeof ownToolSchema>;

export const ownToolSwitchSchema = z.strictObject({ isOn: z.boolean() });

export type TOwnTool = {
  id: string;
  name: string;
  /** What the AI and the service call it. It stays when the name changes. */
  key: string;
  when: string;
  url: string;
  hasKey: boolean;
  inputs: TToolInput[];
  isAction: boolean;
  inGroups: boolean;
  isOn: boolean;
  /** How often it was used. */
  runs: number;
  /** Why the last time failed; null when it did not. */
  problem: string | null;
};

/** Before it is saved: with these values, as this customer. */
export const tryToolSchema = z.strictObject({
  /** The one it is, for the key that is kept already. */
  id: z.string().max(64).optional(),
  tool: ownToolSchema,
  arguments: z.record(
    z.string().max(40),
    z.union([z.string().max(2000), z.number(), z.boolean()])
  ),
  phone: z.string().trim().max(32).optional(),
});
export type TTryToolRequest = z.input<typeof tryToolSchema>;

const JSON_TYPE: Record<TFieldKind, Record<string, unknown>> = {
  text: { type: "string" },
  number: { type: "number" },
  date: { type: "string", description: "A day, like 2026-12-30" },
  choice: { type: "string" },
  check: { type: "boolean" },
};
/** The same as the JSON Schema a model takes. */
export const inputsAsJson = (inputs: readonly TToolInput[]) => ({
  type: "object",
  properties: Object.fromEntries(
    inputs.map(({ name, kind, options, about }) => [
      name,
      {
        ...JSON_TYPE[kind],
        ...(kind === "choice" ? { enum: options } : {}),
        ...(about ? { description: about } : {}),
      },
    ])
  ),
  required: inputs.flatMap(({ name, isRequired }) => (isRequired ? name : [])),
  additionalProperties: false,
});

// --- Before a reply goes out --------------------------------------------------------

/** When nothing comes back in time: a person takes the chat, or it goes out as it is. */
export const WHEN_SILENT = ["hand", "send"] as const;
export type TWhenSilent = (typeof WHEN_SILENT)[number];

export const replyCheckSchema = z.strictObject({
  url: serviceUrlSchema,
  key: serviceKeySchema,
  whenSilent: z.enum(WHEN_SILENT).default("hand"),
  isOn: z.boolean().default(true),
});
export type TReplyCheckRequest = z.input<typeof replyCheckSchema>;
export const replyCheckSwitchSchema = z.strictObject({ isOn: z.boolean() });

/** One install has one; null: none. */
export type TReplyCheck = {
  url: string;
  hasKey: boolean;
  whenSilent: TWhenSilent;
  isOn: boolean;
  /** Why the last time failed; null when it did not. */
  problem: string | null;
};

export const tryReplyCheckSchema = z.strictObject({
  check: replyCheckSchema,
  reply: z.string().trim().min(1).max(4096),
});
export type TTryReplyCheckRequest = z.input<typeof tryReplyCheckSchema>;
