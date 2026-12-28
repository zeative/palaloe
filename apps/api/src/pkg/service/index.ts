import { createHmac, randomBytes } from "node:crypto";
import { prisma } from "$pkg/prisma";
import { decrypt, encrypt } from "$pkg/secrets";

/**
 * Asks a company's own service something, over HTTP: always a POST of JSON, signed the
 * way of https://www.standardwebhooks.com so that it can tell it was us. What it is
 * asked is up to whoever calls this: the AI's tools, the check on a reply, webhooks.
 */

const OWN = "own";
const PREFIX = "whsec_";
/** More than this is no answer to a question. */
const MAX_ANSWER = 64 * 1024;

export type TTarget = {
  url: string;
  /** Sent as a bearer token, for whoever cannot check a signature. */
  key: string | null;
};
export type TAnswer = { status: number; text: string; ms: number };

/** Nothing that can be worked with came back; the message says why. */
export class ServiceError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

// --- The key ----------------------------------------------------------------------------

type TKept = { url: string; encryptedKey: string | null };
/** A key is for one place: another one does not get to see it. */
const isSamePlace = (a: string, b: string) =>
  new URL(a).origin === new URL(b).origin;

/** What to keep of what was typed: left out it stays, and null takes it away. */
export const keyChange = (
  typed: string | null | undefined,
  url: string,
  before: TKept | null = null
): { encryptedKey?: string | null } =>
  typed
    ? { encryptedKey: encrypt(typed) }
    : typed === null || (before && !isSamePlace(before.url, url))
      ? { encryptedKey: null }
      : {};

/** The one that was typed, or the one that is kept for this very place. */
export const keyFor = (
  typed: string | null | undefined,
  url: string,
  kept: TKept | null
): string | null =>
  typed !== undefined || !kept?.encryptedKey || !isSamePlace(kept.url, url)
    ? (typed ?? null)
    : decrypt(kept.encryptedKey);

export const targetOf = ({ url, encryptedKey }: TKept): TTarget => ({
  url,
  key: encryptedKey ? decrypt(encryptedKey) : null,
});

// --- The signature ------------------------------------------------------------------

let kept: string | null = null;

/** The one of this install, made the first time it is needed. */
export async function signingKey(): Promise<string> {
  if (kept) return kept;
  const read = () => prisma.signingKey.findUnique({ where: { id: OWN } });
  let row = await read();
  if (!row) {
    // Two may need it at once; one of them makes it.
    await prisma.signingKey.createMany({
      data: { id: OWN, encryptedKey: encrypt(newKey()) },
      skipDuplicates: true,
    });
    row = await read();
  }
  kept = decrypt((row as NonNullable<typeof row>).encryptedKey);
  return kept;
}
const newKey = () => `${PREFIX}${randomBytes(32).toString("base64")}`;

/** The one before is worth nothing from now on. */
export async function changeSigningKey(): Promise<string> {
  const key = newKey();
  const encryptedKey = encrypt(key);
  await prisma.signingKey.upsert({
    where: { id: OWN },
    create: { id: OWN, encryptedKey },
    update: { encryptedKey },
  });
  kept = key;
  return key;
}
/** As after a start. */
export const forget = () => {
  kept = null;
};

export const signatureOf = (
  key: string,
  id: string,
  seconds: number,
  body: string
) =>
  `v1,${createHmac("sha256", Buffer.from(key.slice(PREFIX.length), "base64"))
    .update(`${id}.${seconds}.${body}`)
    .digest("base64")}`;

// --- Asking -------------------------------------------------------------------------

async function textOf(response: Response): Promise<string> {
  if (!response.body) return "";
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.length;
    if (size > MAX_ANSWER) {
      throw new ServiceError("It answered with too much", response.status);
    }
    parts.push(part);
  }
  return new TextDecoder().decode(Buffer.concat(parts));
}

/** Whatever it answers, a refusal too. Throws a ServiceError when nothing comes back. */
export async function post(
  { url, key }: TTarget,
  { id, body, timeoutMs }: { id: string; body: string; timeoutMs: number }
): Promise<TAnswer> {
  const startedAt = performance.now();
  const seconds = Math.floor(Date.now() / 1000);
  const signature = signatureOf(await signingKey(), id, seconds, body);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": "Palaloe",
        "webhook-id": id,
        "webhook-timestamp": String(seconds),
        "webhook-signature": signature,
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body,
      // What is about a customer does not follow a redirect to someone else.
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return {
      status: response.status,
      text: await textOf(response),
      ms: Math.round(performance.now() - startedAt),
    };
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    const isLate = error instanceof Error && error.name === "TimeoutError";
    throw new ServiceError(
      isLate
        ? `It did not answer in ${Math.round(timeoutMs / 1000)} seconds`
        : "It could not be reached"
    );
  }
}

/** Why an answer is of no use, in words; null when it is fine. */
export function whyRefused({ status }: TAnswer): string | null {
  if (status >= 200 && status < 300) return null;
  if (status >= 300 && status < 400) {
    return `It redirects elsewhere (${status}). Enter the address it leads to.`;
  }
  if (status === 401 || status === 403) {
    return `It does not let us in (${status}). Check the key.`;
  }
  if (status === 404) return "There is nothing at this address (404)";
  return `It answered with an error (${status})`;
}

/** A question with an answer: what it says, or a ServiceError. */
export async function ask(
  to: TTarget,
  what: { id: string; body: string; timeoutMs: number }
): Promise<TAnswer> {
  const answer = await post(to, what);
  const refused = whyRefused(answer);
  if (refused) throw new ServiceError(refused, answer.status);
  return answer;
}

/** Its JSON; undefined when it is something else. */
export function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
