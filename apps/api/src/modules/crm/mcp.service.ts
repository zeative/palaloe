import {
  type lookMcpSchema,
  MCP_META,
  MCP_SERVERS_MAX,
  type mcpServerSchema,
  type TMcpOffer,
  type TMcpServer,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import type { McpServer, Prisma } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import * as Shapes from "$modules/open/shapes";
import type { TTool } from "$pkg/ai";
import { log } from "$pkg/logger";
import * as Mcp from "$pkg/mcp";
import { prisma } from "$pkg/prisma";
import { canKeepSecrets } from "$pkg/secrets";
import * as Service from "$pkg/service";
import {
  readAnswer,
  TAKEN,
  type TToolAnswer,
  type TToolChat,
} from "./own-tools.service";
import { isSample } from "./sample-id";
import { filesIn } from "./tool-files";

/**
 * MCP servers whose tools the AI may use. An owner gives an address and says which of
 * the tools there are on. What each is for and asks for is kept as the server told it,
 * and asked again twice a day, so a chat does not wait for that.
 */

const NOT_FOUND = () => fail("This is gone already", 404);
/** Several messages, while somebody watches. */
const LOOK_MS = 20_000;
/** A customer is waiting; one who is on the phone cannot wait long. */
const CALL_MS = 40_000;
const PHONE_MS = 8_000;
/** One answer may take several tools. */
const ALL_MS = 90_000;
const MAX_ANSWER = 16_000;
const OLD_MS = 12 * 60 * 60_000;
/** What a model takes at once, with room for the tools that are ours. */
const MAX_OFFERED = 100;

const toolsOf = (row: McpServer) => row.tools as unknown as Mcp.TKnownTool[];
const asJson = (tools: Mcp.TKnownTool[]) =>
  tools as unknown as Prisma.InputJsonValue;
const shown = (tools: Mcp.TKnownTool[]) =>
  tools.map(({ name, title, about, effect }) => ({
    name,
    title,
    about,
    effect,
  }));
/** Some have their key in the address, so it is not for everyone to see. */
const view = (row: McpServer, isWhole = true): TMcpServer => ({
  id: row.id,
  name: row.name,
  when: row.when,
  url: isWhole ? row.url : new URL(row.url).origin,
  hasKey: row.encryptedKey !== null,
  tools: shown(toolsOf(row)),
  on: row.on,
  inGroups: row.inGroups,
  tellsWho: row.tellsWho,
  isOn: row.isOn,
  runs: row.runs,
  problem: row.problem,
});

const wordsOf = (error: unknown) =>
  error instanceof Error ? error.message : "It failed";

// --- Which there are ------------------------------------------------------------------

export const list = async (isWhole: boolean): Promise<Result<TMcpServer[]>> =>
  ok(
    (await prisma.mcpServer.findMany({ orderBy: { createdAt: "asc" } })).map(
      (row) => view(row, isWhole)
    )
  );

/** What it has, or why that cannot be told. */
async function ask(
  to: Service.TTarget
): Promise<Result<Awaited<ReturnType<typeof Mcp.look>>>> {
  try {
    const found = await Mcp.look(to, LOOK_MS);
    return found.tools.length > 0 ? ok(found) : fail("It has no tools", 422);
  } catch (error) {
    if (!(error instanceof Service.ServiceError)) throw error;
    return fail(error.message, 422);
  }
}

/** Before it is saved: what is there. */
export async function lookAt({
  id,
  url,
  key,
}: z.output<typeof lookMcpSchema>): Promise<Result<TMcpOffer>> {
  const row = id ? await prisma.mcpServer.findUnique({ where: { id } }) : null;
  const found = await ask({ url, key: Service.keyFor(key, url, row) });
  return found.ok
    ? ok({ name: found.data.name, tools: shown(found.data.tools) })
    : found;
}

const NO_NAME = "There is one with this name";
const isTaken = async (name: string, id?: string) =>
  (await prisma.mcpServer.count({
    where: { name: { equals: name, mode: "insensitive" }, NOT: { id } },
  })) > 0;
const taken = () => fail(NO_NAME, 409, [{ field: "name", message: NO_NAME }]);

const kept = (tools: Mcp.TKnownTool[], on: string[]) => ({
  tools: asJson(tools),
  on: on.filter((name) => tools.some((tool) => tool.name === name)),
  lookedAt: new Date(),
  problem: null,
});

export async function add({
  key,
  tools: on,
  ...data
}: z.output<typeof mcpServerSchema>): Promise<Result<TMcpServer>> {
  if (!canKeepSecrets()) {
    return fail("Set SECRETS_KEY first: keys are kept encrypted with it", 422);
  }
  if ((await prisma.mcpServer.count()) >= MCP_SERVERS_MAX) {
    return fail(`${MCP_SERVERS_MAX} servers is the most there can be`, 422);
  }
  if (await isTaken(data.name)) return taken();
  const found = await ask({ url: data.url, key: key ?? null });
  if (!found.ok) return found;
  const row = await prisma.mcpServer.create({
    data: {
      id: ulid(),
      ...data,
      ...Service.keyChange(key, data.url),
      ...kept(found.data.tools, on),
    },
  });
  await Activity.note("mcp_added", { about: row.name });
  return ok(view(row));
}

export async function change(
  id: string,
  { key, tools: on, ...data }: z.output<typeof mcpServerSchema>
): Promise<Result<TMcpServer>> {
  const before = await prisma.mcpServer.findUnique({ where: { id } });
  if (!before) return NOT_FOUND();
  if (await isTaken(data.name, id)) return taken();
  const found = await ask({
    url: data.url,
    key: Service.keyFor(key, data.url, before),
  });
  // Its name can be changed while it is down, but not where it is.
  const isElsewhere = data.url !== before.url || key !== undefined;
  if (!found.ok && isElsewhere) return found;
  const row = await prisma.mcpServer.update({
    where: { id },
    data: {
      ...data,
      ...Service.keyChange(key, data.url, before),
      ...(found.ok
        ? kept(found.data.tools, on)
        : { on, problem: found.message }),
    },
  });
  await Activity.note("mcp_changed", { about: row.name });
  return ok(view(row));
}

export async function turn(id: string, isOn: boolean): Promise<Result<null>> {
  const { count } = await prisma.mcpServer.updateMany({
    where: { id },
    data: { isOn },
  });
  return count > 0 ? ok(null) : NOT_FOUND();
}

export async function remove(id: string): Promise<Result<null>> {
  const row = await prisma.mcpServer.findUnique({ where: { id } });
  if (!row) return NOT_FOUND();
  await prisma.mcpServer.deleteMany({ where: { id } });
  await Activity.note("mcp_removed", { about: row.name });
  return ok(null);
}

// --- Staying up to date ---------------------------------------------------------------

const looking = new Set<string>();
/** A tool that came since is there to be turned on, and not on by itself. */
async function refresh(row: McpServer) {
  if (looking.has(row.id)) return;
  looking.add(row.id);
  try {
    const { tools } = await Mcp.look(Service.targetOf(row), LOOK_MS);
    if (tools.length === 0) return;
    await prisma.mcpServer.updateMany({
      // Not when someone gave it another address or key meanwhile.
      where: { id: row.id, url: row.url, encryptedKey: row.encryptedKey },
      data: { tools: asJson(tools), lookedAt: new Date() },
    });
  } catch (error) {
    log.warn("An MCP server did not say what it has", {
      server: row.name,
      reason: wordsOf(error),
    });
    await prisma.mcpServer
      .updateMany({ where: { id: row.id }, data: { lookedAt: new Date() } })
      .catch(() => undefined);
  } finally {
    looking.delete(row.id);
  }
}

export async function active(): Promise<McpServer[]> {
  const rows = await prisma.mcpServer.findMany({
    where: { isOn: true },
    orderBy: { createdAt: "asc" },
  });
  for (const row of rows) {
    if (Date.now() - row.lookedAt.getTime() > OLD_MS) void refresh(row);
  }
  return rows;
}

// --- For the AI -------------------------------------------------------------------------

export type TOffered = {
  /** What the model calls it. */
  as: string;
  server: McpServer;
  tool: Mcp.TKnownTool;
};

const nameFor = (name: string) =>
  name.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 64);

/**
 * Those the AI may use here. Tools speak of each other by name, so they keep theirs
 * unless there is another one called that.
 */
export function offered(
  servers: McpServer[],
  {
    isDraft,
    isGroup,
    own,
  }: { isDraft: boolean; isGroup: boolean; own: { key: string }[] }
): TOffered[] {
  const used = new Set([...TAKEN, ...own.map(({ key }) => key)]);
  const all: TOffered[] = [];
  for (const server of servers) {
    if (isGroup && (!server.inGroups || isDraft)) continue;
    for (const tool of toolsOf(server)) {
      if (all.length >= MAX_OFFERED) return all;
      if (!server.on.includes(tool.name)) continue;
      // Nothing comes of a draft until someone sends it.
      if (isDraft && tool.effect !== "reads") continue;
      const own = nameFor(tool.name);
      let as = own;
      if (used.has(as)) as = nameFor(`${nameFor(server.name)}_${own}`);
      for (let i = 2; used.has(as); i++) as = `${own.slice(0, 60)}_${i}`;
      used.add(as);
      all.push({ as, server, tool });
    }
  }
  return all;
}

export const asTool = ({ as, tool }: TOffered): TTool => ({
  type: "function",
  function: {
    name: as,
    description: tool.about || tool.title,
    parameters: Mcp.forModel(tool.schema),
  },
});

/** For the prompt: one line for each server, with when to turn to it. */
export function linesOf(all: TOffered[]): { key: string; when: string }[] {
  const lines = new Map<string, { names: string[]; server: McpServer }>();
  for (const { as, server } of all) {
    const line = lines.get(server.id) ?? { names: [], server };
    line.names.push(as);
    lines.set(server.id, line);
  }
  return [...lines.values()].map(({ names, server: { name, when } }) => ({
    key: names.join(", "),
    when: [name, when].filter(Boolean).join(". "),
  }));
}

/** Until when the tools of one answer may take. */
export const deadline = () => Date.now() + ALL_MS;

/** Uses one for the AI. A failure is told to the model, not thrown. */
export async function run(
  { server, tool }: TOffered,
  given: Record<string, unknown>,
  about: { contactId: string; chat: TToolChat; until: number }
): Promise<TToolAnswer> {
  const left = about.until - Date.now();
  if (left < 1_000) {
    return {
      answer: JSON.stringify({
        error: "This took too long already; answer with what you have",
      }),
      handOver: null,
      isFine: false,
      files: [],
    };
  }
  let problem: string | null = null;
  try {
    const { text, data, files, isError } = await Mcp.call(
      Service.targetOf(server),
      tool,
      {
        arguments: given,
        timeoutMs: Math.min(left, about.chat.isCall ? PHONE_MS : CALL_MS),
        ...(server.tellsWho
          ? {
              meta: {
                [MCP_META.customer]: await Shapes.contact(about.contactId),
                [MCP_META.chat]: about.chat,
                [MCP_META.isTest]: isSample(about.contactId),
              },
            }
          : {}),
      }
    );
    if (isError) {
      return {
        answer: JSON.stringify({ error: text.slice(0, MAX_ANSWER) }),
        handOver: null,
        isFine: false,
        files: [],
      };
    }
    return {
      ...readAnswer(text, { data, max: MAX_ANSWER }),
      isFine: true,
      files: filesIn({ data: data ?? Service.jsonOf(text), text }, files),
    };
  } catch (error) {
    problem = wordsOf(error);
    log.warn("An MCP server did not answer", {
      server: server.name,
      tool: tool.name,
      reason: problem,
    });
    // It asks for more than it did when its tools were written down.
    if (error instanceof Mcp.McpError) {
      if (error.code === Mcp.HEADER_MISMATCH) void refresh(server);
      return {
        answer: JSON.stringify({ error: problem }),
        handOver: null,
        isFine: false,
        files: [],
      };
    }
    return {
      answer: JSON.stringify({ error: "It failed; try again later" }),
      handOver: null,
      isFine: false,
      files: [],
    };
  } finally {
    await prisma.mcpServer
      .updateMany({
        where: { id: server.id },
        data: { runs: { increment: 1 }, problem },
      })
      .catch(() => undefined);
  }
}

/** About how a tool is described, and so the same for every customer. */
const ABOUT_TOOLS =
  /schema|parameters|properties|invalid_function|tools?\s*[.[]\s*\d|functions?\s*[.[]\s*\d/i;
/** About this one answer: how long the chat is, or how the model went about it. */
const ABOUT_ANSWER =
  /tool_use_failed|failed_generation|context|too long|tokens/i;

/**
 * The model would not take these tools, and answered without them. When it is about
 * the tools they are switched off, or every answer would take twice. The one that is to
 * blame is mostly named. What a customer can bring about switches nothing off.
 */
export async function refuse(all: TOffered[], reason: string) {
  log.warn("A model answered without the tools of MCP servers", { reason });
  if (!ABOUT_TOOLS.test(reason) || ABOUT_ANSWER.test(reason)) return;
  const named = all.filter(({ as }) => reason.includes(as));
  const ids = new Set(
    (named.length > 0 ? named : all).map(({ server }) => server.id)
  );
  await prisma.mcpServer.updateMany({
    where: { id: { in: [...ids] } },
    data: { isOn: false, problem: `Turned off: ${reason}`.slice(0, 300) },
  });
}
