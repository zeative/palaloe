import { beforeEach, describe, expect, test } from "bun:test";
import type { McpServer } from "$generated/prisma/client/client";
import { linesOf, offered } from "$modules/crm/mcp.service";
import * as Mcp from "$pkg/mcp";
import { asHeader, headersOf, paramHeaders } from "$pkg/mcp/schema";
import { eventsOf } from "$pkg/mcp/wire";
import { bodyOf, fakeMcp, text } from "../fake-mcp";
import { stubFetch } from "../stub-fetch";

const TO = { url: "https://mcp.acme.test/mcp", key: "k" };
const FIND = {
  name: "find_order",
  description: "Finds an order",
  inputSchema: {
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "object",
    properties: { number: { type: "string", "x-mcp-header": "Number" } },
    required: ["number"],
  },
  annotations: { readOnlyHint: true },
};
const CANCEL = { name: "orders.cancelOrder", inputSchema: { type: "object" } };

beforeEach(Mcp.forget);
const look = () => Mcp.look(TO, 1_000);
const use = (name: string, given = {}, meta?: Record<string, unknown>) =>
  Mcp.call(
    TO,
    { name, schema: FIND.inputSchema },
    { arguments: given, meta, timeoutMs: 1_000 }
  );

describe("what an MCP server has", () => {
  test.each([true, false])("all pages of it, old kind: %p", async (isOld) => {
    stubFetch(fakeMcp({ tools: [FIND, CANCEL], isOld, key: "k" }));
    const { name, tools } = await look();
    expect(name.toLowerCase()).toBe("scraper");
    expect(tools).toMatchObject([
      {
        name: "find_order",
        title: "Find order",
        about: "Finds an order",
        effect: "reads",
      },
      {
        name: "orders.cancelOrder",
        title: "Orders cancel order",
        effect: null,
      },
    ]);
  });

  test("what each does there, as far as it says", async () => {
    const effectOf = async (annotations: object) => {
      stubFetch(fakeMcp({ tools: [{ ...CANCEL, annotations }] }));
      return (await look()).tools[0]?.effect;
    };
    expect(await effectOf({ readOnlyHint: true })).toBe("reads");
    expect(await effectOf({ readOnlyHint: false, destructiveHint: false })) //
      .toBe("adds");
    expect(await effectOf({ readOnlyHint: false })).toBe("changes");
    expect(await effectOf({ destructiveHint: true })).toBe("changes");
    expect(await effectOf({ title: "Cancel" })).toBeNull();
  });

  test("a tool that breaks the rules is left out, and only that one", async () => {
    const bad = {
      ...FIND,
      name: "bad",
      inputSchema: {
        type: "object",
        properties: { a: { type: "string", "x-mcp-header": "Bad Name" } },
      },
    };
    stubFetch(fakeMcp({ tools: [bad, FIND] }));
    expect((await look()).tools.map(({ name }) => name)).toEqual([
      "find_order",
    ]);
  });
});

describe("using one", () => {
  test("a new one hears all it needs with every message", async () => {
    const calls = stubFetch(fakeMcp({ tools: [FIND] }));
    expect(
      await use("find_order", { number: "Á-1" }, { "acme.test/x": 1 })
    ).toEqual({ text: "ok", data: undefined, files: [], isError: false });
    const [, called] = calls;
    expect(Object.fromEntries(called!.headers)).toMatchObject({
      authorization: "Bearer k",
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": "tools/call",
      "mcp-name": "find_order",
      "mcp-param-number": asHeader("Á-1"),
    });
    expect(bodyOf(called!).params).toMatchObject({
      name: "find_order",
      arguments: { number: "Á-1" },
      _meta: {
        "acme.test/x": 1,
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientCapabilities": {},
      },
    });
    // The second time there is nothing to find out.
    await use("find_order");
    expect(calls).toHaveLength(3);
  });

  test("an old one is greeted once, and again when it forgot us", async () => {
    const server = fakeMcp({ tools: [FIND], isOld: true });
    const calls = stubFetch(server);
    const methods = () => calls.map((call) => bodyOf(call).method);
    await use("find_order");
    await use("find_order");
    expect(methods()).toEqual([
      "server/discover",
      "initialize",
      "notifications/initialized",
      "tools/call",
      "tools/call",
    ]);
    expect(calls.at(-1)?.headers.get("mcp-session-id")).toBe("s-1");
    expect(calls.at(-1)?.headers.get("mcp-protocol-version")).toBe(
      "2025-06-18"
    );
    server.forget();
    expect((await use("find_order")).text).toBe("ok");
    expect(calls.at(-1)?.headers.get("mcp-session-id")).toBe("s-2");
  });

  test("what it says, whatever it is made of", async () => {
    const said = async (result: unknown) => {
      Mcp.forget();
      stubFetch(fakeMcp({ tools: [FIND], use: () => result }));
      return use("find_order");
    };
    expect(
      await said({
        content: [
          { type: "text", text: "Here" },
          { type: "image", data: "aGk=", mimeType: "image/png" },
          { type: "resource_link", name: "Bill", uri: "https://acme.test/1" },
          { type: "resource", resource: { uri: "x:1", text: "Inside" } },
        ],
      })
    ).toMatchObject({
      text: "Here\n[A picture]\nBill: https://acme.test/1\nInside",
      files: [
        { type: "image/png", bytes: new Uint8Array([0x68, 0x69]) },
        { label: "Bill", url: "https://acme.test/1" },
      ],
    });
    expect(await said({ content: [], structuredContent: { paid: true } })) //
      .toMatchObject({ text: '{"paid":true}', data: { paid: true } });
    expect(await said({ ...text("No such order"), isError: true })) //
      .toMatchObject({ text: "No such order", isError: true });
    expect(said({ resultType: "input_required" })).rejects.toThrow(
      "ask someone first"
    );
  });

  test("a slash that is missing is no reason to fail, another place is", async () => {
    const server = fakeMcp({ tools: [FIND] });
    let location = "http://mcp.acme.test/mcp/";
    const calls = stubFetch((call) =>
      call.url.pathname.endsWith("/")
        ? server(call)
        : new Response(null, { status: 307, headers: { location } })
    );
    expect((await look()).tools).toHaveLength(1);
    expect(calls.every(({ url }) => url.protocol === "https:")).toBe(true);
    location = "https://elsewhere.test/mcp/";
    calls.length = 0;
    await expect(look()).rejects.toThrow("It redirects elsewhere (307)");
    expect(calls).toHaveLength(1);
  });

  test("why there is nothing, in words", async () => {
    const why = async (answer: () => Response, key: string | null = "k") => {
      stubFetch(answer);
      return Mcp.look({ ...TO, key }, 1_000).then(
        () => "",
        (error: Error) => error.message
      );
    };
    const empty =
      (status: number, headers = {}) =>
      () =>
        new Response("", { status, headers });
    expect(await why(empty(401))).toBe(
      "It does not let us in (401). Check the key."
    );
    expect(await why(empty(401), null)).toBe("It wants a key (401)");
    expect(
      await why(
        empty(401, { "WWW-Authenticate": 'Bearer resource_metadata="x"' }),
        null
      )
    ).toContain("Signing in there is not possible yet");
    expect(await why(empty(405))).toContain("often ends in /mcp");
    expect(await why(() => new Response("<html>"))).toBe(
      "It does not speak MCP at this address"
    );
    expect(await why(empty(503))).toBe("It answered with an error (503)");
  });
});

describe("what goes to a model and what goes in a header", () => {
  test("a schema as every model takes it", () => {
    expect(
      Mcp.forModel({
        ...FIND.inputSchema,
        oneOf: [{ required: ["number"] }],
        $defs: { a: { type: "string" } },
      })
    ).toEqual({
      type: "object",
      properties: { number: { type: "string" } },
      required: ["number"],
      $defs: { a: { type: "string" } },
    });
    expect(Mcp.forModel({})).toEqual({ type: "object", properties: {} });
  });

  test("the examples of the specification", () => {
    expect(asHeader("us-west1")).toBe("us-west1");
    expect(asHeader("Hello, 世界")).toBe("=?base64?SGVsbG8sIOS4lueVjA==?=");
    expect(asHeader(" padded ")).toBe("=?base64?IHBhZGRlZCA=?=");
    expect(asHeader("line1\nline2")).toBe("=?base64?bGluZTEKbGluZTI=?=");
    expect(asHeader("=?base64?literal?=")).toBe(
      "=?base64?PT9iYXNlNjQ/bGl0ZXJhbD89?="
    );
  });

  test("which arguments, and where they may be", () => {
    const deep = {
      type: "object",
      properties: {
        at: {
          type: "object",
          properties: { id: { type: "integer", "x-mcp-header": "Id" } },
        },
        // One that is only called that.
        "x-mcp-header": { type: "string" },
      },
    };
    expect(paramHeaders(deep, { at: { id: 7 } })).toEqual({
      "Mcp-Param-Id": "7",
    });
    expect(paramHeaders(deep, { at: null })).toEqual({});
    const list = { type: "string", "x-mcp-header": "A" };
    expect(
      headersOf({ properties: { all: { type: "array", items: list } } })
    ).toBeNull();
    expect(headersOf({ properties: { a: list, b: list } })).toBeNull();
    expect(
      headersOf({ properties: { a: { ...list, type: "number" } } })
    ).toBeNull();
  });

  test("events that come in pieces", async () => {
    async function* pieces() {
      yield 'data: {"a":\r';
      yield "\ndata: 1}\r\n\r";
      yield "\n: still here\n\nda";
      yield "ta: two";
    }
    expect(await Array.fromAsync(eventsOf(pieces()))).toEqual([
      '{"a":\n1}',
      "two",
    ]);
  });
});

describe("which of them the AI may use", () => {
  const server = (name: string, more: Partial<McpServer> = {}) =>
    ({
      id: name,
      name,
      when: "",
      inGroups: false,
      on: ["check_order", "find", "add"],
      tools: [
        { name: "check_order", effect: "reads" },
        { name: "find", effect: "reads" },
        { name: "add", effect: "adds" },
        { name: "off", effect: "reads" },
      ].map((tool) => ({ ...tool, title: tool.name, about: "", schema: {} })),
      ...more,
    }) as unknown as McpServer;
  const names = (
    servers: McpServer[],
    where: { isDraft?: boolean; isGroup?: boolean } = {}
  ) =>
    offered(servers, {
      isDraft: false,
      isGroup: false,
      own: [{ key: "add" }],
      ...where,
    }).map(({ as }) => as);

  test("those that are on, by names nobody else has", () => {
    expect(names([server("Acme"), server("Töko 2")])).toEqual([
      "Acme_check_order",
      "find",
      "Acme_add",
      "T_ko_2_check_order",
      "T_ko_2_find",
      "T_ko_2_add",
    ]);
  });

  test("a draft only looks things up, a group only where that was allowed", () => {
    expect(names([server("Acme")], { isDraft: true })).toEqual([
      "Acme_check_order",
      "find",
    ]);
    const both = [server("Acme"), server("Bot", { inGroups: true })];
    expect(names(both, { isGroup: true })).toEqual([
      "Bot_check_order",
      "find",
      "Bot_add",
    ]);
  });

  test("the AI is told when to turn to each", () => {
    const all = offered([server("Acme", { when: "Someone asks for data" })], {
      isDraft: false,
      isGroup: false,
      own: [],
    });
    expect(linesOf(all)).toEqual([
      {
        key: "Acme_check_order, find, add",
        when: "Acme. Someone asks for data",
      },
    ]);
  });
});
