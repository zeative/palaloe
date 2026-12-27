import {
  AiError,
  asString,
  isObject,
  LIST_TIMEOUT_MS,
  type TAiConnection,
  type TJson,
} from "$pkg/ai";

/** Plain fetch, and each one's way of saying no. */

const SAY_MS = 20_000;
const WRITE_MS = 60_000;

/** `{detail:{message}}`, `{error:{message}}`, `{err_msg}`, `{title,message}`… */
export function reasonIn(json: unknown): string | undefined {
  if (!isObject(json)) return undefined;
  for (const inner of [json.detail, json.error]) {
    if (isObject(inner)) return reasonIn(inner);
    if (asString(inner)) return asString(inner);
  }
  return asString(json.message) ?? asString(json.err_msg);
}

export async function send(
  to: TAiConnection,
  path: string,
  init: RequestInit & { timeoutMs?: number }
): Promise<Response> {
  const { timeoutMs = SAY_MS, signal, ...rest } = init;
  const late = AbortSignal.timeout(timeoutMs);
  const response = await fetch(`${to.baseUrl}${path}`, {
    ...rest,
    signal: signal ? AbortSignal.any([signal, late]) : late,
    // A key goes to the address it was given for and nowhere else.
    redirect: "error",
  });
  if (response.ok) return response;
  const json: unknown = await response.json().catch(() => null);
  throw new AiError(
    reasonIn(json) ?? `It answered HTTP ${response.status}`,
    response.status,
    to.provider
  );
}

export async function getJson(
  to: TAiConnection,
  path: string,
  headers: Record<string, string>
): Promise<TJson> {
  const response = await send(to, path, {
    headers,
    timeoutMs: LIST_TIMEOUT_MS,
  });
  const json: unknown = await response.json().catch(() => null);
  if (!isObject(json)) {
    throw new AiError("It did not answer with JSON", 502, to.provider);
  }
  return json;
}

/** What a recording says, from an answer in JSON. */
export async function writeOut(
  to: TAiConnection,
  path: string,
  init: RequestInit,
  textIn: (json: TJson) => unknown
): Promise<string> {
  const response = await send(to, path, {
    method: "POST",
    timeoutMs: WRITE_MS,
    ...init,
  });
  const json: unknown = await response.json().catch(() => null);
  const text = isObject(json) ? textIn(json) : undefined;
  if (typeof text !== "string") {
    throw new AiError("It did not say what it heard", 502, to.provider);
  }
  return text.trim();
}

/** A recording as a form with a file in it. */
export function formOf(
  { bytes, mimeType }: { bytes: Uint8Array<ArrayBuffer>; mimeType: string },
  fields: Record<string, string>
): FormData {
  const form = new FormData();
  const type = mimeType.split(";")[0] ?? "audio/ogg";
  const ending =
    { "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "aac" }[type] ??
    type.split("/")[1]?.replace(/^x-/, "") ??
    "ogg";
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  form.append("file", new Blob([bytes], { type }), `voice.${ending}`);
  return form;
}

export async function* bytesIn(response: Response): AsyncGenerator<Uint8Array> {
  if (response.body)
    yield* response.body as unknown as AsyncIterable<Uint8Array>;
}

export const listIn = (value: unknown): TJson[] =>
  Array.isArray(value) ? value.filter(isObject) : [];
export const words = (...parts: unknown[]): string[] =>
  parts.flatMap((part) => {
    const text = asString(part)?.replace(/[_-]+/g, " ").trim();
    return text ? [`${text[0]?.toUpperCase()}${text.slice(1)}`] : [];
  });
