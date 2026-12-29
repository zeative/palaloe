import type { TMcpTool } from "@palaloe/contracts";
import { log } from "$pkg/logger";
import { ServiceError, type TTarget } from "$pkg/service";
import { version as own } from "../../../../../package.json";
import { asHeader, headersOf, paramHeaders } from "./schema";
import { isJson, McpError, send, type TJson } from "./wire";

/**
 * A client for MCP servers (modelcontextprotocol.io), as far as an AI in a chat needs
 * one: what tools there are, and using them. There are two kinds of servers. Since
 * 2026-07-28 every message stands on its own; before that the two shook hands first,
 * and some want to see the session they gave out then. Which one it is shows by asking.
 */

export { forModel } from "./schema";
export { McpError } from "./wire";

const MODERN = "2026-07-28";
/** The last one with a handshake. A server may answer with one before it. */
const LEGACY = "2025-11-25";

const META = "io.modelcontextprotocol";
const UNSUPPORTED = -32022;
/** It wants an argument as a header that we did not know of. */
export const HEADER_MISMATCH = -32020;
/** Only servers of the new kind say these. */
const MODERN_ONLY = new Set([HEADER_MISMATCH, -32021, UNSUPPORTED]);

const clientInfo = { name: "Palaloe", version: own };

/** How to talk to it. */
type TSpeech =
  | { isModern: true }
  | { isModern: false; version: string; session: string | null };
type TMet = { speech: TSpeech; name: string };

let count = 0;
const nextId = () => `p${++count}`;

const nameIn = (info: unknown) => {
  if (!isJson(info)) return "";
  const { title, name } = info;
  return String(title || name || "")
    .trim()
    .slice(0, 60);
};

async function ask(
  to: TTarget,
  speech: TSpeech,
  method: string,
  params: TJson,
  {
    headers = {},
    ...way
  }: { headers?: Record<string, string>; signal: AbortSignal }
) {
  if (!speech.isModern) {
    const { version, session } = speech;
    return send(
      to,
      { id: nextId(), method, params },
      {
        ...way,
        headers: {
          "MCP-Protocol-Version": version,
          ...(session ? { "Mcp-Session-Id": session } : {}),
        },
      }
    );
  }
  return send(
    to,
    {
      id: nextId(),
      method,
      params: {
        ...params,
        _meta: {
          ...(isJson(params._meta) ? params._meta : {}),
          [`${META}/protocolVersion`]: MODERN,
          [`${META}/clientInfo`]: clientInfo,
          [`${META}/clientCapabilities`]: {},
        },
      },
    },
    {
      ...way,
      headers: {
        "MCP-Protocol-Version": MODERN,
        "Mcp-Method": method,
        ...(typeof params.name === "string"
          ? { "Mcp-Name": asHeader(params.name) }
          : {}),
        ...headers,
      },
    }
  );
}

// --- Getting to know it -------------------------------------------------------------

const TOO_NEW =
  "It only speaks a version of MCP that Palaloe does not know yet";

/** Null when it is one of the old kind. */
async function meetModern(
  to: TTarget,
  signal: AbortSignal
): Promise<TMet | null> {
  const speech: TSpeech = { isModern: true };
  let versions: unknown;
  let found: TJson = {};
  try {
    ({ result: found } = await ask(
      to,
      speech,
      "server/discover",
      {},
      {
        signal,
      }
    ));
    versions = found.supportedVersions;
  } catch (error) {
    if (!(error instanceof ServiceError)) throw error;
    const { status } = error;
    // Nobody there, somewhere else, or not for us: the old way ends the same.
    if (
      status === null ||
      status === 401 ||
      status === 403 ||
      (status >= 300 && status < 400)
    ) {
      throw error;
    }
    if (!(error instanceof McpError) || !MODERN_ONLY.has(error.code)) {
      return null;
    }
    // It knows neither this version nor any we could name; an old one it may.
    if (error.code === UNSUPPORTED) return null;
    throw error;
  }
  if (!Array.isArray(versions) || !versions.includes(MODERN)) return null;
  const meta = isJson(found._meta) ? found._meta : {};
  return { speech, name: nameIn(meta[`${META}/serverInfo`]) };
}

async function shakeHands(to: TTarget, signal: AbortSignal): Promise<TMet> {
  const { result, headers } = await send(
    to,
    {
      id: nextId(),
      method: "initialize",
      params: { protocolVersion: LEGACY, capabilities: {}, clientInfo },
    },
    { headers: {}, signal }
  ).catch((error) => {
    throw error instanceof McpError &&
      (error.code === UNSUPPORTED || /protocol version/i.test(error.message))
      ? new ServiceError(TOO_NEW, error.status)
      : error;
  });
  const { protocolVersion: version } = result;
  const speech = {
    isModern: false as const,
    version: typeof version === "string" ? version : LEGACY,
    session: headers.get("mcp-session-id"),
  };
  await send(
    to,
    { method: "notifications/initialized", params: {} },
    {
      signal,
      headers: {
        "MCP-Protocol-Version": speech.version,
        ...(speech.session ? { "Mcp-Session-Id": speech.session } : {}),
      },
    }
    // Not every server listens to this, and those that need it say so later.
  ).catch(() => undefined);
  return { speech, name: nameIn(result.serverInfo) };
}

const meet = async (to: TTarget, signal: AbortSignal) =>
  (await meetModern(to, signal)) ?? (await shakeHands(to, signal));

/** How we talk to those we met, so a customer does not wait for that again. */
const known = new Map<string, { speech: TSpeech; at: number }>();
const KNOWN_MAX = 50;
/** A session that was not used for this long may be gone. */
const REMEMBERED_MS = 10 * 60_000;
const keyOf = ({ url, key }: TTarget) => `${url}\n${key ?? ""}`;

function remember(to: TTarget, speech: TSpeech) {
  const key = keyOf(to);
  known.delete(key);
  known.set(key, { speech, at: Date.now() });
  const [oldest] = known.keys();
  if (known.size > KNOWN_MAX && oldest) known.delete(oldest);
}
/** As after a start. */
export const forget = () => known.clear();

/** It does not know us any more. Nothing was done yet, so it can be asked again. */
const isStranger = (error: unknown) =>
  error instanceof McpError
    ? error.code === UNSUPPORTED ||
      ((error.status === 404 || error.status === 400) &&
        // A server of the old kind on a session it lost.
        !MODERN_ONLY.has(error.code) &&
        /session|initiali[sz]ed/i.test(error.message))
    : error instanceof ServiceError &&
      (error.status === 404 || error.status === 400);

/** Asks one we know, or gets to know it first. */
async function request(
  to: TTarget,
  method: string,
  params: TJson,
  way: { headers?: Record<string, string>; signal: AbortSignal }
): Promise<TJson> {
  const kept = known.get(keyOf(to));
  if (kept && Date.now() - kept.at < REMEMBERED_MS) {
    try {
      const { result } = await ask(to, kept.speech, method, params, way);
      remember(to, kept.speech);
      return result;
    } catch (error) {
      if (!isStranger(error)) throw error;
    }
  }
  known.delete(keyOf(to));
  const { speech } = await meet(to, way.signal);
  const { result } = await ask(to, speech, method, params, way);
  remember(to, speech);
  return result;
}

// --- Its tools --------------------------------------------------------------------------

/** With what a model has to know to use it. */
export type TKnownTool = TMcpTool & { schema: TJson };

const MAX_PAGES = 10;
const MAX_TOOLS = 300;
/** More than this is no description of what a tool asks for. */
const MAX_SCHEMA = 40_000;
const MAX_ABOUT = 4_000;

/** "get_order-status" is "Get order status" to a person. */
const inWords = (name: string) => {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_.\-/]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function toolOf(value: unknown): TKnownTool | null {
  if (!isJson(value) || typeof value.name !== "string") return null;
  const { name, title, description } = value;
  const hints = isJson(value.annotations) ? value.annotations : {};
  const schema = isJson(value.inputSchema) ? value.inputSchema : {};
  const why = !name
    ? "it has no name"
    : name.length > 200
      ? "its name is too long"
      : headersOf(schema) === null
        ? "it asks for headers that are not allowed"
        : JSON.stringify(schema).length > MAX_SCHEMA
          ? "what it asks for is too long"
          : null;
  if (why) {
    log.warn("A tool of an MCP server is left out", {
      tool: name.slice(0, 200),
      reason: why,
    });
    return null;
  }
  const said = [title, hints.title].find(
    (one): one is string => typeof one === "string" && one.trim() !== ""
  );
  return {
    name,
    title: (said?.trim() ?? inWords(name)).slice(0, 100),
    about:
      typeof description === "string"
        ? description.trim().slice(0, MAX_ABOUT)
        : "",
    effect:
      hints.readOnlyHint === true
        ? "reads"
        : hints.destructiveHint === false
          ? "adds"
          : hints.destructiveHint === true || hints.readOnlyHint === false
            ? "changes"
            : null,
    schema,
  };
}

/** What it is called and all it has to offer. */
export async function look(
  to: TTarget,
  timeoutMs: number
): Promise<{ name: string; tools: TKnownTool[] }> {
  const signal = AbortSignal.timeout(timeoutMs);
  const { speech, name } = await meet(to, signal);
  const tools = new Map<string, TKnownTool>();
  let cursor: unknown;
  for (let page = 0; page < MAX_PAGES && tools.size < MAX_TOOLS; page++) {
    const { result } = await ask(
      to,
      speech,
      "tools/list",
      typeof cursor === "string" ? { cursor } : {},
      { signal }
    ).catch((error) => {
      // "Method not found": it is there for something else.
      if (error instanceof McpError && error.code === -32601) {
        return { result: {} as TJson };
      }
      throw error;
    });
    for (const one of Array.isArray(result.tools) ? result.tools : []) {
      const tool = toolOf(one);
      if (tool) tools.set(tool.name, tool);
    }
    if (typeof result.nextCursor !== "string" || result.nextCursor === cursor) {
      break;
    }
    cursor = result.nextCursor;
  }
  remember(to, speech);
  return { name, tools: [...tools.values()].slice(0, MAX_TOOLS) };
}

// --- Using one ----------------------------------------------------------------------------

/** One part of an answer, in words. */
function partOf(part: unknown): string {
  if (!isJson(part)) return "";
  const resource = isJson(part.resource) ? part.resource : {};
  switch (part.type) {
    case "text":
      return typeof part.text === "string" ? part.text : "";
    case "resource":
      return typeof resource.text === "string"
        ? resource.text
        : `[A file: ${String(resource.uri ?? "")}]`;
    case "resource_link":
      return `${String(part.title ?? part.name ?? "A file")}: ${String(part.uri ?? "")}`;
    case "image":
    case "audio":
      return `[${part.type === "image" ? "A picture" : "Sound"}]`;
    default:
      return "";
  }
}

/** What came along with an answer: a picture, a sound, or where a file is. */
export type TMcpFile = { label: string } & (
  | { bytes: Uint8Array; type: string }
  | { url: string }
);

function fileOf(part: unknown): TMcpFile | [] {
  if (!isJson(part)) return [];
  if (part.type === "resource_link") {
    const url = String(part.uri ?? "");
    const label = String(part.title ?? part.name ?? "file").slice(0, 60);
    return /^https?:\/\//.test(url) && URL.canParse(url) ? { label, url } : [];
  }
  const resource = isJson(part.resource) ? part.resource : {};
  const [data, type, label] =
    part.type === "resource"
      ? [resource.blob, resource.mimeType, resource.uri]
      : [part.data, part.mimeType, part.type];
  if (typeof data !== "string" || !data) return [];
  return {
    label: String(label ?? "file").slice(-60),
    bytes: new Uint8Array(Buffer.from(data, "base64")),
    type: String(type ?? "").toLowerCase(),
  };
}

export type TMcpAnswer = {
  text: string;
  /** The same as data, when it gave that. */
  data: unknown;
  files: TMcpFile[];
  /** It did not work out, and the text says why: for the model to do better. */
  isError: boolean;
};

export async function call(
  to: TTarget,
  { name, schema }: Pick<TKnownTool, "name" | "schema">,
  {
    arguments: given,
    meta,
    timeoutMs,
  }: { arguments: TJson; meta?: TJson; timeoutMs: number }
): Promise<TMcpAnswer> {
  const result = await request(
    to,
    "tools/call",
    { name, arguments: given, ...(meta ? { _meta: meta } : {}) },
    {
      headers: paramHeaders(schema, given),
      signal: AbortSignal.timeout(timeoutMs),
    }
  );
  if (result.resultType === "input_required") {
    throw new ServiceError(
      "It wants to ask someone first, which is not possible"
    );
  }
  const parts = Array.isArray(result.content) ? result.content : [];
  const text = parts.map(partOf).filter(Boolean).join("\n").trim();
  const data = result.structuredContent;
  return {
    text: text || (data === undefined ? "" : JSON.stringify(data)),
    data,
    files: parts.flatMap(fileOf),
    isError: result.isError === true,
  };
}
