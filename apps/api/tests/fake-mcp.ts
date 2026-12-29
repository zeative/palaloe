import type { TCall } from "./stub-fetch";

/** An MCP server, of the new kind or of the one with a handshake. */

type TBody = {
  id?: string;
  method: string;
  params: Record<string, unknown> & { arguments?: Record<string, unknown> };
};
type TFake = {
  tools: Record<string, unknown>[];
  /** What a tool gives back. */
  use?: (name: string, given: Record<string, unknown>) => unknown;
  isOld?: boolean;
  /** Whom it lets in. */
  key?: string;
};

export const bodyOf = ({ body }: TCall) => body as TBody;
const events = (json: unknown) =>
  new Response(
    `: hello\r\n\r\nevent: message\r\ndata: {"jsonrpc":"2.0","method":"notifications/progress","params":{}}\r\n\r\nevent: message\r\ndata: ${JSON.stringify(json)}\r\n\r\n`,
    { headers: { "Content-Type": "text/event-stream" } }
  );

export const text = (value: string) => ({
  content: [{ type: "text", text: value }],
});

export function fakeMcp({ tools, use = () => text("ok"), isOld, key }: TFake) {
  let session: string | null = null;
  let sessions = 0;
  const answer = (call: TCall): Response => {
    const { id, method, params } = bodyOf(call);
    const said = (result: unknown) => ({ jsonrpc: "2.0", id, result });
    const no = (status: number, code: number, message: string, data?: object) =>
      Response.json(
        { jsonrpc: "2.0", id, error: { code, message, data } },
        { status }
      );
    if (key && call.headers.get("authorization") !== `Bearer ${key}`) {
      return new Response("", { status: 401 });
    }
    if (isOld) {
      if (method === "initialize") {
        session = `s-${++sessions}`;
        return Response.json(
          said({
            protocolVersion: "2025-06-18",
            capabilities: { tools: {} },
            serverInfo: { name: "scraper", title: "Scraper", version: "1" },
          }),
          { headers: { "Mcp-Session-Id": session } }
        );
      }
      if (call.headers.get("mcp-session-id") !== session || !session) {
        return no(400, -32_000, "Bad Request: Server not initialized");
      }
      if (method.startsWith("notifications/")) {
        return new Response(null, { status: 202 });
      }
    } else {
      if (call.headers.get("mcp-protocol-version") !== "2026-07-28") {
        return no(400, -32_022, "Unsupported protocol version", {
          supported: ["2026-07-28"],
        });
      }
      if (call.headers.get("mcp-method") !== method) {
        return no(400, -32_020, "Header mismatch");
      }
      if (method === "server/discover") {
        return Response.json(
          said({
            resultType: "complete",
            supportedVersions: ["2026-07-28"],
            capabilities: { tools: {} },
            _meta: {
              "io.modelcontextprotocol/serverInfo": { name: "scraper" },
            },
          })
        );
      }
    }
    if (method === "tools/list") {
      // One at a time, to see that all of them are asked for.
      const at = Number(params.cursor ?? 0);
      const more = at + 1 < tools.length;
      return events(
        said({
          tools: tools.slice(at, at + 1),
          ...(more ? { nextCursor: String(at + 1) } : {}),
        })
      );
    }
    if (method === "tools/call") {
      const given = use(String(params.name), params.arguments ?? {});
      return given instanceof Response ? given : events(said(given));
    }
    return no(404, -32_601, "Method not found");
  };
  return Object.assign(answer, {
    /** As after a restart. */
    forget: () => {
      session = null;
    },
  });
}
