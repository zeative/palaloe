/** Discord's HTTP API, version 10: https://docs.discord.com/developers/reference */

const BASE = "https://discord.com/api/v10";
const TIMEOUT_MS = 20_000;
/** Asked to wait longer than this in all, a message counts as not sent. */
const MOST_WAIT_MS = 15_000;

export type TJson = Record<string, unknown>;

export class DiscordError extends Error {
  constructor(
    message: string,
    /** 0 when Discord was not reached at all. */
    readonly status: number,
    /** Discord's own: 50013 is a permission that is missing. */
    readonly code: number | null = null
  ) {
    super(message);
    this.name = "DiscordError";
  }
}

/** What went wrong and what to do about it, for the ones that happen. */
const IN_WORDS: Record<number, string> = {
  10003: "This channel is gone",
  10008: "The message is gone",
  40005: "The file is too large for Discord",
  50001: "The bot has no access to this channel",
  50007: "This person takes no messages from the bot",
  50013: "The bot may not do that here. Give it the permission in Discord.",
  50083: "This thread is archived",
};

const words = (status: number, code: number | null, said: unknown) =>
  (code !== null && IN_WORDS[code]) ||
  (status === 401
    ? "Discord no longer takes this token"
    : typeof said === "string" && said
      ? `Discord says: ${said}`.slice(0, 300)
      : `Discord answered with an error (${status})`);

/** Its answer; null when there is none to give. */
export async function request<T = TJson>(
  token: string,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: TJson | FormData
): Promise<T> {
  let waited = 0;
  while (true) {
    let response: Response;
    try {
      response = await fetch(`${BASE}${path}`, {
        method,
        headers: {
          Authorization: `Bot ${token}`,
          "User-Agent": "DiscordBot (https://palaloe.kejaa.id, 1)",
          ...(body && !(body instanceof FormData)
            ? { "Content-Type": "application/json" }
            : {}),
        },
        body: body instanceof FormData ? body : body && JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new DiscordError("Discord could not be reached", 0);
    }
    if (response.status === 204) return null as T;
    const answer = (await response.json().catch(() => ({}))) as TJson;
    if (response.ok) return answer as T;
    if (response.status === 429) {
      const ms = Math.max(250, Number(answer.retry_after ?? 1) * 1000);
      waited += ms;
      if (waited <= MOST_WAIT_MS) {
        await Bun.sleep(ms);
        continue;
      }
    }
    const code = typeof answer.code === "number" ? answer.code : null;
    throw new DiscordError(
      words(response.status, code, answer.message),
      response.status,
      code
    );
  }
}
