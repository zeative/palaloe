import type { TCallLine, TVoiceModel } from "@palaloe/contracts";
import { asString, describeError, isObject, type TAiConnection } from "$pkg/ai";
import { log } from "$pkg/logger";
import { GEMINI, gemini } from "./realtime/gemini";
import { openAi } from "./realtime/openai";
import type { TAs } from "./realtime/shared";
import type { TBrief, THandlers, TListed, TVoice } from "./types";

/**
 * Models that hear and speak by themselves, over the socket OpenAI and Gemini
 * each have for it. What they hear and say comes back as text too.
 */

const LIST_MS = 10_000;
const MODEL_MS = 60 * 60_000;

const headersOf = (to: TAiConnection): Record<string, string> =>
  to.provider === "openai"
    ? { Authorization: `Bearer ${to.apiKey}` }
    : { "x-goog-api-key": to.apiKey ?? "" };

const named = (names: string, traits: (trait: string) => string[]) =>
  names.split(" ").map((one): TListed => {
    const [name = "", trait = ""] = one.split(":");
    return {
      id: name,
      name: `${name[0]?.toUpperCase()}${name.slice(1)}`,
      traits: traits(trait),
      language: null,
    };
  });
/** Neither has more to list than these, and theirs all speak every language. */
const LISTED = {
  // The first two are the ones OpenAI recommends.
  openai: named(
    "marin cedar alloy ash ballad coral echo sage shimmer verse",
    () => []
  ),
  google: named(
    "Zephyr:Bright Puck:Upbeat Charon:Informative Kore:Firm Fenrir:Excitable Leda:Youthful Orus:Firm Aoede:Breezy Callirrhoe:Easy-going Autonoe:Bright Enceladus:Breathy Iapetus:Clear Umbriel:Easy-going Algieba:Smooth Despina:Smooth Erinome:Clear Algenib:Gravelly Rasalgethi:Informative Laomedeia:Upbeat Achernar:Soft Alnilam:Firm Schedar:Even Gacrux:Mature Pulcherrima:Forward Achird:Friendly Zubenelgenubi:Casual Vindemiatrix:Gentle Sadachbia:Lively Sadaltager:Knowledgeable Sulafat:Warm",
    (trait) => [trait]
  ),
};
export const voicesOf = (speaker: keyof typeof LISTED) => LISTED[speaker];

const lists = new Map<string, { at: number; models: TVoiceModel[] }>();

/**
 * Its models that can do it, the newest first. Asked from the provider, so no
 * name in here grows old; the last resort is what was new in December 2026.
 */
export async function modelsOf(to: TAiConnection): Promise<TVoiceModel[]> {
  const key = `${to.provider} ${to.apiKey?.slice(-6)}`;
  const known = lists.get(key);
  if (known && Date.now() - known.at < MODEL_MS) return known.models;
  const isOpenAi = to.provider === "openai";
  let models = [isOpenAi ? "gpt-realtime-2.1" : "gemini-live-1"];
  try {
    const response = await fetch(
      isOpenAi
        ? `${to.baseUrl}/models`
        : `${GEMINI}/v1beta/models?pageSize=1000`,
      {
        headers: headersOf(to),
        signal: AbortSignal.timeout(LIST_MS),
      }
    );
    const json = (await response.json()) as Record<string, unknown>;
    const names = [json.data, json.models]
      .flatMap((list) => (Array.isArray(list) ? list.filter(isObject) : []))
      .filter(
        (one) =>
          isOpenAi ||
          (Array.isArray(one.supportedGenerationMethods) &&
            one.supportedGenerationMethods.includes("bidiGenerateContent"))
      )
      .flatMap((one) => asString(one.id) ?? asString(one.name) ?? [])
      .map((name) => name.replace(/^models\//, ""));
    const fits = isOpenAi
      ? /^gpt-realtime(-\d+(\.\d+)?)?$/
      : /^gemini-live-\d+(\.\d+)?$/;
    // The others listen in, translate, or are of a certain day.
    const isOther = /transcri|whisper|translat|-\d{4}-\d\d-\d\d$/;
    const version = (name: string) =>
      Number(/(\d+(\.\d+)?)$/.exec(name)?.[1]) || 0;
    const found = names
      .filter((name) => !isOpenAi || name.startsWith("gpt-realtime"))
      .filter((name) => !isOther.test(name))
      .toSorted(
        (a, b) =>
          Number(fits.test(b)) - Number(fits.test(a)) ||
          version(b) - version(a) ||
          a.localeCompare(b)
      );
    if (found.length > 0) models = found;
  } catch {
    // The one we know may well do.
  }
  const listed = models.map((id): TVoiceModel => ({ id, name: id }));
  lists.set(key, { at: Date.now(), models: listed });
  return listed;
}

/** A line that breaks this often is not worth opening once more. */
const MOST_OPENED = 3;
const HISTORY = 40;

/** All that was said, for whoever takes over from a line that broke. */
const soFar = (lines: TCallLine[]) =>
  [
    "## This call so far",
    "The line broke for a moment, and you go on with the same call. Do not greet them or introduce yourself again.",
    ...lines
      .slice(-HISTORY)
      .map(({ who, text }) => `${who === "us" ? "You" : "They"}: ${text}`),
  ].join("\n");

/**
 * The call goes on when the line to the model breaks, or when its time is up: another
 * one is opened, and told what was said.
 */
export async function converse(
  to: TAiConnection,
  { model: chosen, ...as }: TAs & { model: string | null },
  brief: TBrief,
  on: THandlers
): Promise<TVoice> {
  const model = chosen ?? (await modelsOf(to))[0]?.id ?? "";
  const engine = to.provider === "openai" ? openAi : gemini;
  const lines: TCallLine[] = [];
  let now: TVoice | null = null;
  let opened = 0;
  let isOver = false;

  const open = (brief: TBrief): Promise<TVoice> =>
    engine(to, model, as, brief, {
      ...on,
      said: (line) => {
        lines.push(line);
        on.said(line);
      },
      lost: (reason) => void again(reason),
    });

  async function again(reason: string) {
    now = null;
    if (isOver) return;
    if (lines.length === 0 || ++opened > MOST_OPENED) return on.lost(reason);
    log.warn("The line to the AI on a call is opened again", { reason });
    try {
      const isOurTurn = lines.at(-1)?.who === "customer";
      const next = await open({
        ...brief,
        instructions: `${brief.instructions}\n\n${soFar(lines)}`,
        greeting: undefined,
        opening: isOurTurn ? "Answer what they said last." : null,
      });
      if (isOver) next.close();
      else now = next;
    } catch (error) {
      if (!isOver) on.lost(describeError(error));
    }
  }

  now = await open(brief);
  return {
    hear: (frame) => now?.hear(frame),
    close() {
      isOver = true;
      now?.close();
    },
  };
}
