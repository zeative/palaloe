import {
  CRM_AI_TOOLS,
  fieldValueOf,
  inputsAsJson,
  normalizeWhatsappNumber,
  OWN_TOOLS_MAX,
  openChannelOf,
  type ownToolSchema,
  type TCrmPlatform,
  type TOpenContact,
  type TOwnTool,
  type TServiceTry,
  type TToolInput,
  toolKeyOf,
  type tryToolSchema,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import type { OwnTool } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import * as Shapes from "$modules/open/shapes";
import type { TTool } from "$pkg/ai";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import { canKeepSecrets } from "$pkg/secrets";
import * as Service from "$pkg/service";
import { isObject } from "./read";
import { isSample } from "./sample-id";
import { filesIn, type TToolFile } from "./tool-files";

/**
 * What the AI can ask of a company's own service while it talks to a customer: whether
 * someone is a member, what they bought elsewhere, to book them in. Palaloe sends what
 * the AI found out, and who it is talking to as the platform itself says, so the
 * service never has to take a customer's word for who they are.
 */

const NOT_FOUND = () => fail("This is gone already", 404);
/** A customer is waiting, on the phone even. */
const TIMEOUT_MS = 8_000;
const MAX_ANSWER = 8_000;
/** The names of tools that are ours, in a chat or on the phone. */
export const TAKEN: ReadonlySet<string> = new Set<string>([
  ...CRM_AI_TOOLS,
  "search_knowledge",
  "hang_up",
]);

const inputsOf = (row: OwnTool) => row.inputs as TToolInput[];
const view = (row: OwnTool): TOwnTool => ({
  id: row.id,
  name: row.name,
  key: row.key,
  when: row.when,
  url: row.url,
  hasKey: row.encryptedKey !== null,
  inputs: inputsOf(row),
  isAction: row.isAction,
  inGroups: row.inGroups,
  isOn: row.isOn,
  runs: row.runs,
  problem: row.problem,
});

// --- Which there are ------------------------------------------------------------------

export const list = async (): Promise<Result<TOwnTool[]>> =>
  ok(
    (await prisma.ownTool.findMany({ orderBy: { createdAt: "asc" } })).map(view)
  );

export async function add({
  key: secret,
  ...data
}: z.output<typeof ownToolSchema>): Promise<Result<TOwnTool>> {
  if (!canKeepSecrets()) {
    return fail("Set SECRETS_KEY first: keys are kept encrypted with it", 422);
  }
  const all = await prisma.ownTool.findMany({ select: { key: true } });
  if (all.length >= OWN_TOOLS_MAX) {
    return fail(`${OWN_TOOLS_MAX} tools is the most there can be`, 422);
  }
  const key = toolKeyOf(data.name);
  if (TAKEN.has(key) || all.some((one) => one.key === key)) {
    return fail("There is one with this name", 409, [
      { field: "name", message: "There is one with this name" },
    ]);
  }
  const row = await prisma.ownTool.create({
    data: { id: ulid(), key, ...data, ...Service.keyChange(secret, data.url) },
  });
  await Activity.note("tool_added", { about: row.name });
  return ok(view(row));
}

export async function change(
  id: string,
  { key: secret, ...data }: z.output<typeof ownToolSchema>
): Promise<Result<TOwnTool>> {
  const before = await prisma.ownTool.findUnique({ where: { id } });
  if (!before) return NOT_FOUND();
  const row = await prisma.ownTool.update({
    where: { id },
    data: {
      ...data,
      ...Service.keyChange(secret, data.url, before),
      problem: null,
    },
  });
  await Activity.note("tool_changed", { about: row.name });
  return ok(view(row));
}

export async function turn(id: string, isOn: boolean): Promise<Result<null>> {
  const { count } = await prisma.ownTool.updateMany({
    where: { id },
    data: { isOn },
  });
  return count > 0 ? ok(null) : NOT_FOUND();
}

export async function remove(id: string): Promise<Result<null>> {
  const row = await prisma.ownTool.findUnique({ where: { id } });
  if (!row) return NOT_FOUND();
  await prisma.ownTool.deleteMany({ where: { id } });
  await Activity.note("tool_removed", { about: row.name });
  return ok(null);
}

// --- For the AI -------------------------------------------------------------------------

export const active = () =>
  prisma.ownTool.findMany({
    where: { isOn: true },
    orderBy: { createdAt: "asc" },
  });

/**
 * In a group only those that were let in, as everyone there reads the answer; and
 * not for a draft, which is not for one person who asked.
 */
export const offered = (
  tools: OwnTool[],
  { isDraft, isGroup }: { isDraft: boolean; isGroup: boolean }
) =>
  tools.filter(({ isAction, inGroups }) =>
    isGroup ? inGroups && !isDraft : !(isDraft && isAction)
  );

export const asTool = (row: OwnTool): TTool => ({
  type: "function",
  function: {
    name: row.key,
    description: `${row.name}. ${row.when}`,
    parameters: inputsAsJson(inputsOf(row)),
  },
});

/** The chat a question comes from. */
export type TToolChat = {
  id: string;
  channel: string;
  account: { id: string; name: string };
  /** Who writes, as the platform itself says: a number, a username, an address. */
  from: string | null;
  isCall: boolean;
  /** Others read it as well; `from` is the one who asked. */
  isGroup: boolean;
};
export const chatOf = (
  chat: {
    id: string;
    platform: TCrmPlatform;
    externalId: string;
    channel: { id: string; name: string };
    contact: {
      isGroup: boolean;
      noWhatsapp: string | null;
      instagramUsername: string | null;
      tiktokUsername: string | null;
      discordUsername: string | null;
      threadsUsername: string | null;
    };
  },
  {
    isCall = false,
    asker = null,
  }: {
    isCall?: boolean /** The number or username of who asked in a group. */;
    asker?: string | null;
  } = {}
): TToolChat => ({
  id: chat.id,
  channel: openChannelOf(chat.platform),
  account: { id: chat.channel.id, name: chat.channel.name },
  from:
    chat.platform === "WHATSAPP"
      ? (asker ?? chat.contact.noWhatsapp)
      : chat.platform === "INSTAGRAM"
        ? chat.contact.instagramUsername
        : chat.platform === "TIKTOK"
          ? chat.contact.tiktokUsername
          : chat.platform === "DISCORD"
            ? (asker ?? chat.contact.discordUsername)
            : chat.platform === "THREADS"
              ? chat.contact.threadsUsername
              : chat.externalId,
  isCall,
  isGroup: chat.contact.isGroup,
});

/** What the AI gave, as the inputs want it; or what to ask the customer for. */
export function valuesFor(
  inputs: readonly TToolInput[],
  given: Record<string, unknown>
): { values: Record<string, unknown> } | { error: string } {
  const values: Record<string, unknown> = {};
  for (const input of inputs) {
    const value = fieldValueOf(input, given[input.name]);
    if (value === undefined) {
      return {
        error:
          input.kind === "choice"
            ? `${input.name} is one of: ${input.options.join(", ")}`
            : `${input.name} has to be a ${input.kind === "check" ? "yes or no" : input.kind}`,
      };
    }
    if (value === null && input.isRequired) {
      return { error: `Ask the customer for this first: ${input.name}` };
    }
    if (value !== null) values[input.name] = value;
  }
  return { values };
}

type TAsk = {
  tool: string;
  arguments: Record<string, unknown>;
  customer: TOpenContact | null;
  chat: TToolChat;
  isTest: boolean;
};
const ask = (to: Service.TTarget, what: TAsk) => {
  const id = `req_${ulid()}`;
  const body = { id, type: "tool", at: new Date().toISOString(), ...what };
  return Service.ask(to, {
    id,
    body: JSON.stringify(body),
    timeoutMs: TIMEOUT_MS,
  });
};

/** What came of a tool, for the model to read. */
export type TToolAnswer = {
  answer: string;
  /** Why a person has to go on with this. */
  handOver: string | null;
  isFine: boolean;
  /** What of it may go out to the customer as a file. */
  files: TToolFile[];
};

/** What it said, and whether it wants a person to go on with this. */
export function readAnswer(
  text: string,
  { data, max = MAX_ANSWER }: { data?: unknown; max?: number } = {}
): Omit<TToolAnswer, "isFine" | "files"> {
  const json = isObject(data) ? data : Service.jsonOf(text);
  const handOver =
    isObject(json) && typeof json.handOver === "string" && json.handOver.trim()
      ? json.handOver.trim().slice(0, 300)
      : null;
  return {
    answer: (text.trim() || '{"ok":true}').slice(0, max),
    handOver,
  };
}

/** Asks it for the AI. A failure is told to the model, not thrown. */
export async function run(
  row: OwnTool,
  given: Record<string, unknown>,
  about: { contactId: string; chat: TToolChat }
): Promise<TToolAnswer> {
  const filled = valuesFor(inputsOf(row), given);
  if ("error" in filled) {
    return {
      answer: JSON.stringify(filled),
      handOver: null,
      isFine: false,
      files: [],
    };
  }
  let problem: string | null = null;
  try {
    const { text } = await ask(Service.targetOf(row), {
      tool: row.key,
      arguments: filled.values,
      customer: await Shapes.contact(about.contactId),
      chat: about.chat,
      isTest: isSample(about.contactId),
    });
    return {
      ...readAnswer(text),
      isFine: true,
      files: filesIn({ data: Service.jsonOf(text), text }),
    };
  } catch (error) {
    problem = error instanceof Error ? error.message : "It failed";
    log.warn("A tool of the company's own did not answer", {
      tool: row.key,
      reason: problem,
    });
    return {
      answer: JSON.stringify({ error: "The lookup failed; try again later" }),
      handOver: null,
      isFine: false,
      files: [],
    };
  } finally {
    await prisma.ownTool
      .updateMany({
        where: { id: row.id },
        data: { runs: { increment: 1 }, problem },
      })
      .catch(() => undefined);
  }
}

/** Someone who does not exist, to try it with. */
const SOMEONE: TOpenContact = {
  id: "test",
  externalId: null,
  name: "Test customer",
  channel: "whatsapp",
  phone: "6281234567890",
  email: null,
  instagram: null,
  discord: null,
  threads: null,
  stage: null,
  tags: [],
  company: null,
  owner: null,
  fields: {},
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};
/** Whom a try is about, for the service to see. */
export const testCustomer = (phone?: string) => {
  const digits = normalizeWhatsappNumber(phone ?? "") || SOMEONE.phone;
  return {
    customer: { ...SOMEONE, phone: digits },
    chat: {
      id: "test",
      channel: "whatsapp",
      account: { id: "test", name: "Test" },
      from: digits,
      isCall: false,
      isGroup: false,
    },
    isTest: true,
  };
};

/** What came of a try, for whoever set it up to read. */
export async function tried(
  asking: Promise<Service.TAnswer>
): Promise<TServiceTry> {
  try {
    const { status, ms, text } = await asking;
    return { isFine: true, status, ms, answer: text.slice(0, MAX_ANSWER) };
  } catch (error) {
    const status = error instanceof Service.ServiceError ? error.status : null;
    const answer = error instanceof Error ? error.message : "It failed";
    return { isFine: false, status, ms: 0, answer };
  }
}

export async function tryOut({
  id,
  tool,
  arguments: given,
  phone,
}: z.output<typeof tryToolSchema>): Promise<Result<TServiceTry>> {
  const row = id ? await prisma.ownTool.findUnique({ where: { id } }) : null;
  const filled = valuesFor(tool.inputs, given);
  if ("error" in filled) return fail(filled.error, 422);
  return ok(
    await tried(
      ask(
        { url: tool.url, key: Service.keyFor(tool.key, tool.url, row) },
        {
          tool: row?.key ?? toolKeyOf(tool.name),
          arguments: filled.values,
          ...testCustomer(phone),
        }
      )
    )
  );
}
