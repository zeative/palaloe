import "server-only";
import { answer, unreachable } from "./answers";
import { originOf } from "./origin";
import { callApi } from "./session";

/**
 * What AI apps ask for at this address, passed on to the API: the MCP server, and how
 * to sign in to it. They come in with a token of their own. The cookie of whoever has
 * a browser open here never goes along.
 */

const ASKED = [
  "accept",
  "authorization",
  "content-type",
  "mcp-method",
  "mcp-name",
  "mcp-protocol-version",
  "origin",
  "user-agent",
  "x-forwarded-for",
];
const ANSWERED = [
  "access-control-allow-origin",
  "allow",
  "cache-control",
  "content-type",
  "retry-after",
  "www-authenticate",
];
const pick = (from: Headers, names: string[]) =>
  names.flatMap((name) => {
    const value = from.get(name);
    return value ? [[name, value] as [string, string]] : [];
  });

const MAX_BODY_BYTES = 1024 * 1024;
/** All of it, or null when that is too much. Some send it without saying how long it is. */
async function bodyOf({ body }: Request): Promise<string | null> {
  const pieces: Uint8Array[] = [];
  let size = 0;
  const reader = body?.getReader();
  for (;;) {
    const piece = await reader?.read();
    if (!piece || piece.done) break;
    size += piece.value.length;
    if (size > MAX_BODY_BYTES) {
      await reader?.cancel();
      return null;
    }
    pieces.push(piece.value);
  }
  return Buffer.concat(pieces).toString("utf8");
}

export async function passOn(request: Request, path: string) {
  const body = request.method === "POST" ? await bodyOf(request) : undefined;
  if (body === null) return answer(413, "The request is too large");
  const { isSafe, host } = originOf(request.headers);
  try {
    const response = await callApi(path, {
      method: request.method,
      headers: [
        ...pick(request.headers, ASKED),
        // The address they came to, for one that has not been told its own.
        ["x-forwarded-host", host],
        ["x-forwarded-proto", isSafe ? "https" : "http"],
      ],
      body,
    });
    return new Response(response.body, {
      status: response.status,
      headers: pick(response.headers, ANSWERED),
    });
  } catch {
    return unreachable();
  }
}

/** A page elsewhere may read how to sign in, and trade its tokens. */
export const preflight = () =>
  new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers":
        "Authorization, Content-Type, MCP-Protocol-Version",
      "Access-Control-Max-Age": "86400",
    },
  });

export const nothing = () => answer(404, "Not found");
