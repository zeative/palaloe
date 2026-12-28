/** What a server sends as server-sent events, one JSON after the other. */
export async function* eventsOf(res: Response): AsyncGenerator<unknown> {
  const decoder = new TextDecoder();
  let kept = "";
  for await (const piece of res.body as unknown as AsyncIterable<Uint8Array>) {
    const lines = (kept + decoder.decode(piece, { stream: true })).split("\n");
    kept = lines.pop() ?? "";
    for (const line of lines) yield* read(line);
  }
  yield* read(kept);
}

function* read(line: string): Generator<unknown> {
  if (!line.startsWith("data:")) return;
  let json: unknown;
  try {
    json = JSON.parse(line.slice(5));
  } catch {
    // "[DONE]"
    return;
  }
  yield json;
}

/** Sent in pieces, or whole after all. */
export const isEvents = (res: Response) =>
  res.headers.get("content-type")?.includes("event-stream") ?? false;
