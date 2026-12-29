import { ServiceError, type TTarget } from "$pkg/service";

/**
 * One message to an MCP server and the answer to it, over "Streamable HTTP": a POST
 * of JSON-RPC, answered with JSON or with events of which one is the answer.
 */

export type TJson = Record<string, unknown>;
export const isJson = (value: unknown): value is TJson =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Pictures come within the answer, so it takes some room. */
const MAX_ANSWER = 2 * 1024 * 1024;

/** The server understood us and says no. */
export class McpError extends ServiceError {
  constructor(
    message: string,
    status: number,
    readonly code: number
  ) {
    super(message, status);
    this.name = "McpError";
  }
}

async function* piecesOf(response: Response): AsyncGenerator<string> {
  if (!response.body) return;
  const decoder = new TextDecoder();
  let size = 0;
  for await (const piece of response.body) {
    size += piece.length;
    if (size > MAX_ANSWER) {
      throw new ServiceError("It answered with too much", response.status);
    }
    yield decoder.decode(piece, { stream: true });
  }
}

/** The data of each server-sent event, which may be on several lines. */
export async function* eventsOf(
  pieces: AsyncIterable<string>
): AsyncGenerator<string> {
  let kept = "";
  let data: string[] = [];
  for await (const piece of pieces) {
    kept += piece;
    // A \r at the end may be half of a line's end.
    const lines = kept.split(/\r\n|\n|\r(?!$)/);
    kept = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      else if (line === "" && data.length > 0) {
        yield data.join("\n");
        data = [];
      }
    }
  }
  const last = kept.trimEnd();
  if (last.startsWith("data:")) data.push(last.slice(5).trim());
  if (data.length > 0) yield data.join("\n");
}

/** The answer to `id` in what came; undefined when it is not in there. */
function answerIn(text: string, id: string): TJson | undefined {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return undefined;
  }
  // Older servers may put several in a list.
  return (Array.isArray(json) ? json : [json]).find(
    (one): one is TJson =>
      isJson(one) &&
      ("result" in one || "error" in one) &&
      // An error about a message it could not read has no id.
      (one.id === id || (one.id == null && "error" in one))
  );
}

async function read(response: Response, id: string) {
  const type = response.headers.get("content-type") ?? "";
  if (type.includes("event-stream")) {
    // Left as soon as the answer is there: some keep the stream open.
    for await (const event of eventsOf(piecesOf(response))) {
      const answer = answerIn(event, id);
      if (answer) return answer;
    }
    return undefined;
  }
  let text = "";
  for await (const piece of piecesOf(response)) text += piece;
  return answerIn(text, id);
}

/**
 * Where a redirect leads, when that is the same place: many add or drop the slash at
 * the end, and say http where a proxy does the https. A key goes nowhere else.
 */
function sameHost(from: string, location: string | null): string | null {
  if (!location || !URL.canParse(location, from)) return null;
  const here = new URL(from);
  const there = new URL(location, from);
  if (there.host !== here.host || there.href === here.href) return null;
  there.protocol = here.protocol;
  return there.href === here.href ? null : there.href;
}

/** Why there is no answer, in words; null when there is one. */
function whyRefused({ status, headers }: Response, key: string | null) {
  if (status >= 200 && status < 300) return null;
  if (status >= 300 && status < 400) {
    return `It redirects elsewhere (${status}). Enter the address it leads to.`;
  }
  if (status === 401 || status === 403) {
    if (key) return `It does not let us in (${status}). Check the key.`;
    // It names where to sign in, as those made for an app of one person do.
    return headers.get("www-authenticate")?.includes("resource_metadata")
      ? `It wants a key (${status}). Signing in there is not possible yet.`
      : `It wants a key (${status})`;
  }
  if (status === 400 || (status >= 404 && status <= 406)) {
    return `No MCP server answers here (${status}). The address often ends in /mcp.`;
  }
  return `It answered with an error (${status})`;
}

type TMessage = {
  /** Left out: nobody waits for an answer. */
  id?: string;
  method: string;
  params: TJson;
};
export type TWay = { headers: Record<string, string>; signal: AbortSignal };

/** The result, or why there is none. */
export async function send(
  { url, key }: TTarget,
  message: TMessage,
  { headers, signal }: TWay
): Promise<{ result: TJson; headers: Headers }> {
  const ask = (to: string) =>
    fetch(to, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "User-Agent": "Palaloe",
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: "2.0", ...message }),
      redirect: "manual",
      signal,
    });
  try {
    let response = await ask(url);
    if (response.status === 307 || response.status === 308) {
      const next = sameHost(url, response.headers.get("location"));
      if (next) response = await ask(next);
    }
    const { status } = response;
    const answer = message.id
      ? await read(response, message.id).catch((error) => {
          // What an error page says does not matter.
          if (status >= 400) return undefined;
          throw error;
        })
      : undefined;
    if (isJson(answer?.error)) {
      const { code, message: said } = answer.error;
      throw new McpError(
        typeof said === "string" && said.trim()
          ? said.trim().slice(0, 300)
          : "It refused, without saying why",
        status,
        Number(code) || 0
      );
    }
    const refused = whyRefused(response, key);
    if (refused) throw new ServiceError(refused, status);
    if (!message.id) return { result: {}, headers: response.headers };
    if (!isJson(answer?.result)) {
      throw new ServiceError("It does not speak MCP at this address", status);
    }
    return { result: answer.result, headers: response.headers };
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    const isLate = error instanceof Error && error.name === "TimeoutError";
    throw new ServiceError(
      isLate ? "It did not answer in time" : "It could not be reached"
    );
  }
}
