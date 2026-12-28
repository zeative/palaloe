const realFetch = globalThis.fetch;

export type TCall = {
  url: URL;
  method: string;
  headers: Headers;
  body: unknown;
};

/**
 * Answers every outgoing request with `respond`, and keeps what was asked.
 * A request `respond` does not know should throw: nothing in a test may reach
 * the network. Undone after each test (tests/setup.ts).
 */
export function stubFetch(
  respond: (call: TCall) => unknown | Response | Promise<unknown | Response>
): TCall[] {
  const calls: TCall[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init = {}) => {
    const request = new Request(input as string, init as RequestInit);
    const text = await request.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // Not JSON: keep the text.
    }
    const call = {
      url: new URL(request.url),
      method: request.method,
      headers: request.headers,
      body,
    };
    calls.push(call);
    const answer = await respond(call);
    return answer instanceof Response ? answer : Response.json(answer);
  }) as typeof fetch;
  return calls;
}

export function restoreFetch() {
  globalThis.fetch = realFetch;
}

type TMessage = {
  content?: string | null;
  tool_calls?: {
    id: string;
    function: { name: string; arguments: string };
  }[];
};

/** What OpenAI answers with, for a message as every other provider writes it. */
export function openAiSays(message: unknown = {}) {
  const { content, tool_calls = [] } = message as TMessage;
  return {
    status: "completed",
    output: [
      ...(content
        ? [
            {
              type: "message",
              content: [{ type: "output_text", text: content }],
            },
          ]
        : []),
      ...tool_calls.map(({ id, function: fn }) => ({
        type: "function_call",
        call_id: id,
        ...fn,
      })),
    ],
  };
}
