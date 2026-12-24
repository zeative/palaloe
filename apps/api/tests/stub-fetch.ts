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
