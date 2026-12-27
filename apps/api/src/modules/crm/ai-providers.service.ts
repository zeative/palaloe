import {
  AI_PROVIDER_INFO,
  EMBEDDINGS_AUTO,
  EMBEDDINGS_OFF,
  isAiProvider,
  isProvider,
  isVoiceProvider,
  modelRef,
  parseModelRef,
  parseVoiceRef,
  SPEAKERS,
  type TAiModel,
  type TAiModelTest,
  type TAiProvider,
  type TAiProviderConnection,
  type TAiProviders,
  type TConnectAiProviderRequest,
  type TProvider,
  type TVoiceList,
  type TVoiceProvider,
  VOICE_AUTO,
} from "@palaloe/contracts";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import * as Ai from "$pkg/ai";
import { env } from "$pkg/config";
import { log } from "$pkg/logger";
import { canKeepSecrets, decrypt, encrypt } from "$pkg/secrets";
import * as Voice from "$pkg/voice";
import { toWav } from "$pkg/voice/pcm";
import { DEFAULT_PERSONA } from "./ai-prompt";
import * as ProvidersRepository from "./ai-providers.repository";
import * as AiSettingsRepository from "./ai-settings.repository";

/**
 * Whose models the AI runs on. The owner pastes a key in the app; it is
 * checked with the provider, encrypted and stored. OPENAI_API_KEY in the
 * environment still works, as an OpenAI connection the app cannot change; a
 * key pasted for OpenAI wins over it.
 *
 * Everyone else asks here: `resolve` for a model to call, `embedder` for the
 * knowledge base, `speaking` for a voice on the phone, `writer` for who writes out
 * a voice message, `isReady` for whether the AI can answer at all.
 */

const CACHE_MS = 15_000;
/** What an install that only sets OPENAI_API_KEY runs on. */
const SERVER_DEFAULT = modelRef("openai", "gpt-4.1-mini");

type TKnown = {
  id: TProvider;
  source: "app" | "server";
  keyHint: string | null;
  baseUrl: string | null;
  models: TAiModel[];
  embeddings: TAiModel[];
  problem: string | null;
  /** Null when the stored key no longer opens. */
  to: Ai.TAiConnection | null;
};

let cache: { at: number; known: TKnown[] } | null = null;

const baseUrlOf = (id: TProvider, own: string | null) =>
  id === "custom" ? (own ?? "") : Ai.BASE_URLS[id];

const modelsOf = (value: unknown): TAiModel[] =>
  Array.isArray(value) ? (value as TAiModel[]) : [];

/** Its list, or before it was asked for one, the model it is known to have. */
function embeddingsOf(to: Ai.TAiConnection | null, value?: unknown) {
  const listed = modelsOf(value);
  const usual = to && listed.length === 0 ? Ai.embedderOf(to) : null;
  return usual ? [{ id: usual.model, name: usual.model }] : listed;
}

function fromEnvironment(): TKnown | null {
  if (!env.OPENAI_API_KEY) return null;
  const to: Ai.TAiConnection = {
    provider: "openai",
    baseUrl: env.OPENAI_BASE_URL,
    apiKey: env.OPENAI_API_KEY,
  };
  return {
    id: "openai",
    source: "server",
    keyHint: env.OPENAI_API_KEY.slice(-4),
    baseUrl: null,
    models: [],
    embeddings: embeddingsOf(to),
    problem: null,
    to,
  };
}

async function known(): Promise<TKnown[]> {
  // Another instance may have changed them: look again before long.
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.known;
  const rows = (await ProvidersRepository.list()).flatMap((row): TKnown[] => {
    if (!isProvider(row.id)) return [];
    let apiKey: string | null = null;
    let problem: string | null = null;
    try {
      apiKey = row.encryptedKey ? decrypt(row.encryptedKey) : null;
    } catch {
      problem = "The stored key can no longer be read. Paste it again.";
    }
    const to = problem
      ? null
      : {
          provider: row.id,
          baseUrl: baseUrlOf(row.id, row.baseUrl),
          apiKey,
        };
    return [
      {
        id: row.id,
        source: "app",
        keyHint: row.keyHint,
        baseUrl: row.baseUrl,
        models: modelsOf(row.models),
        embeddings: embeddingsOf(to, row.embeddings),
        problem,
        to,
      },
    ];
  });
  const server = fromEnvironment();
  const all =
    server && !rows.some((row) => row.id === "openai")
      ? [server, ...rows]
      : rows;
  cache = { at: Date.now(), known: all };
  return all;
}

export function forget() {
  cache = null;
}

const connectionTo = async (provider: TProvider) =>
  (await known()).find((one) => one.id === provider)?.to ?? null;

async function defaultRef(): Promise<string> {
  const { defaultModel } = await AiSettingsRepository.getConfig();
  if (defaultModel) return defaultModel;
  // Nobody chose yet; a key in the environment is a choice of its own.
  return (await known()).some((one) => one.source === "server")
    ? SERVER_DEFAULT
    : "";
}

export type TModel = { to: Ai.TAiConnection; model: string };

async function usable(ref: string | null): Promise<TModel | null> {
  const parsed = ref ? parseModelRef(ref) : null;
  if (!parsed) return null;
  const to = await connectionTo(parsed.provider);
  return to ? { to, model: parsed.model } : null;
}

/** The model to answer with: the agent's own when it can be used, else the default. */
export async function resolve(own: string | null): Promise<TModel | null> {
  return (await usable(own)) ?? (await usable(await defaultRef()));
}

/**
 * Who speaks on the phone, and in which voice; null when nobody can. `own` is the
 * model of the agent on it: a voice alone has nothing to say.
 */
export async function speaking(
  own: TModel | null = null
): Promise<Voice.TSpeaking | null> {
  const { voice: choice } = await AiSettingsRepository.getConfig();
  const chosen = parseVoiceRef(choice);
  const brain = own ?? (await resolve(null));
  for (const speaker of chosen ? [chosen.speaker, ...SPEAKERS] : SPEAKERS) {
    const to = await connectionTo(speaker);
    if (!to || (Voice.needsBrain(speaker) && !brain)) continue;
    return {
      to: { ...to, provider: speaker },
      voice: chosen?.speaker === speaker ? chosen.voice : null,
      brain,
    };
  }
  return null;
}
export const NO_VOICE =
  "The AI has no voice yet: connect one in AI settings, under Voice";

/** Who writes out voice messages: whoever speaks when they can, or the best. */
export async function writer(): Promise<Ai.TAiConnection | null> {
  const all = await known();
  const { voice: choice } = await AiSettingsRepository.getConfig();
  const chosen = parseVoiceRef(choice)?.speaker;
  const order = Voice.WRITING.toSorted(
    (a, b) => Number(b === chosen) - Number(a === chosen)
  );
  for (const provider of order) {
    const to = all.find(({ id }) => id === provider)?.to;
    if (to) return to;
  }
  return null;
}
export const NO_WRITER =
  "None of the AI providers can hear: connect a voice in AI settings";

/** Whether the AI can answer right now. */
export const isReady = async () => (await resolve(null)) !== null;

/** What to say where the AI is asked for and cannot answer. */
export const NOT_READY =
  "The AI is not set up yet: connect a provider in AI settings";

/** What a choice comes down to with the providers there are now. */
async function embedderFor(choice: string): Promise<Ai.TEmbedder | null> {
  if (choice === EMBEDDINGS_OFF) return null;
  const chosen = await usable(choice);
  if (chosen) return Ai.embedderOf(chosen.to, chosen.model);
  const all = await known();
  for (const provider of Ai.EMBEDDING_PROVIDERS) {
    const one = all.find((entry) => entry.id === provider);
    if (!one?.to) continue;
    const found = Ai.embedderOf(
      one.to,
      provider === "openai"
        ? env.OPENAI_EMBEDDING_MODEL
        : provider === "custom"
          ? Ai.bestOf(one.embeddings.map(({ id }) => id))
          : undefined
    );
    if (found) return found;
  }
  return null;
}

/** What the knowledge base is embedded with; null searches it by words. */
export async function embedder(): Promise<Ai.TEmbedder | null> {
  return embedderFor((await AiSettingsRepository.getConfig()).embeddingModel);
}

// --- The settings page ----------------------------------------------------

const isText = (one: TKnown): one is TKnown & { id: TAiProvider } =>
  isAiProvider(one.id);
const isVoice = (one: TKnown): one is TKnown & { id: TVoiceProvider } =>
  isVoiceProvider(one.id);

/** Where a key ends and an own server is, are for who may change them. */
export async function list(seesKeys = true): Promise<Result<TAiProviders>> {
  const view = <T extends TProvider>({
    to: _to,
    ...one
  }: TKnown & { id: T }): TAiProviderConnection<T> =>
    seesKeys ? one : { ...one, keyHint: null, baseUrl: null };
  const [connections, defaultModel, ready, by, config] = await Promise.all([
    known(),
    defaultRef(),
    isReady(),
    embedder(),
    AiSettingsRepository.getConfig(),
  ]);
  const speaker = await speaking();
  return ok({
    connections: connections.filter(isText).map(view),
    defaultModel,
    ready,
    search: {
      choice: config.embeddingModel,
      model: by ? `${by.to.provider}:${by.model}` : null,
    },
    voice: {
      connections: connections.filter(isVoice).map(view),
      choice: config.voice,
      now: speaker && {
        speaker: speaker.to.provider,
        voice: speaker.voice,
        name: speaker.voice && config.voiceName,
      },
      canRead: (await writer()) !== null,
    },
  });
}

/** The knowledge base is embedded again when what embeds it has changed. */
let onEmbedderChange: () => void = () => undefined;
export function whenEmbedderChanges(run: () => void) {
  onEmbedderChange = run;
}

async function changing(change: () => Promise<unknown>) {
  const key = async () => {
    const one = await embedder();
    return one ? Ai.embedderKey(one) : null;
  };
  const before = await key();
  await change();
  forget();
  if ((await key()) !== before) onEmbedderChange();
}

/**
 * Connects a provider, or checks the one that is connected. Asking for its
 * models is the test: a key that cannot do that is not stored.
 */
export async function connect(
  id: string,
  data: TConnectAiProviderRequest
): Promise<Result<TAiProviders>> {
  if (!isProvider(id)) return fail("No such provider", 404);
  const { name } = AI_PROVIDER_INFO[id];
  const existing = (await known()).find((one) => one.id === id);
  const isOwn = id === "custom";
  const baseUrl = isOwn
    ? (data.baseUrl?.replace(/\/+$/, "") ?? existing?.baseUrl ?? null)
    : null;
  if (isOwn && !baseUrl) {
    return fail("Enter the server's address", 400, [
      { field: "baseUrl", message: "Enter the server's address" },
    ]);
  }
  // A stored key goes only where it was meant to go: a new address needs its
  // key typed again, or anyone could have it sent to a server of theirs.
  const moved = isOwn && existing !== undefined && baseUrl !== existing.baseUrl;
  const key = data.key ?? (moved ? null : (existing?.to?.apiKey ?? null));
  if (!key && !isOwn) {
    return fail(`Paste your ${name} key`, 400, [
      { field: "key", message: `Paste your ${name} key` },
    ]);
  }
  if (key && !canKeepSecrets()) {
    return fail(
      "This server cannot keep a key safely yet. Set SECRETS_KEY on it.",
      422
    );
  }

  const to: Ai.TAiConnection = {
    provider: id,
    baseUrl:
      existing?.source === "server" && !data.key
        ? env.OPENAI_BASE_URL
        : baseUrlOf(id, baseUrl),
    apiKey: key,
  };
  let has: Ai.TModels = { models: [], embeddings: [] };
  try {
    if (isVoiceProvider(id)) await Voice.check(to);
    else has = await Ai.listModels(to);
  } catch (error) {
    // A small server may have no list of models; their names are then typed.
    const noList =
      isOwn &&
      error instanceof Ai.AiError &&
      [404, 405, 501].includes(error.status);
    if (!noList) {
      const reason = Ai.describeError(error);
      log.warn("An AI provider was not connected", { provider: id, reason });
      return fail(
        reason,
        422,
        error instanceof Ai.AiError && error.keyRefused
          ? [{ field: "key", message: reason }]
          : []
      );
    }
  }

  // Checked, and it stays where it is: in the environment.
  if (existing?.source === "server" && !data.key) {
    if (cache) {
      existing.models = has.models;
      existing.embeddings = embeddingsOf(to, has.embeddings);
    }
    return list();
  }
  await changing(() =>
    ProvidersRepository.save(id, {
      encryptedKey: key ? encrypt(key) : null,
      keyHint: key ? key.slice(-4) : null,
      baseUrl,
      models: has.models.slice(0, 600),
      embeddings: has.embeddings.slice(0, 200),
    })
  );
  await Activity.note("ai_connected", { about: name });
  return list();
}

export async function disconnect(id: string): Promise<Result<TAiProviders>> {
  const existing = (await known()).find((one) => one.id === id);
  if (!existing) return fail("This provider is not connected", 404);
  if (existing.source === "server") {
    return fail(
      "This key is set on the server. Remove OPENAI_API_KEY there.",
      409
    );
  }
  await changing(() => ProvidersRepository.remove(id));
  if (isProvider(id)) {
    await Activity.note("ai_disconnected", {
      about: AI_PROVIDER_INFO[id].name,
    });
  }
  return list();
}

/**
 * Chooses what the knowledge base is searched with. It is tried on a few words
 * first: every document is embedded again after this, and a name with a typing
 * error would leave all of them unread.
 */
export async function chooseEmbeddings(
  choice: string,
  seesKeys = true
): Promise<Result<TAiProviders>> {
  const isOne = choice !== EMBEDDINGS_AUTO && choice !== EMBEDDINGS_OFF;
  if (isOne) {
    const chosen = await usable(choice);
    if (!chosen) return fail("Connect this provider first", 422);
    const one = Ai.embedderOf(chosen.to, chosen.model);
    if (!one) {
      const { name } = AI_PROVIDER_INFO[chosen.to.provider];
      return fail(`${name} has no embeddings`, 422);
    }
    try {
      await Ai.embeddingFloor(one);
    } catch (error) {
      return fail(Ai.describeError(error), 422);
    }
  }
  await changing(() =>
    AiSettingsRepository.updateConfig({ embeddingModel: choice })
  );
  return list(seesKeys);
}

// --- Voices ---------------------------------------------------------------

/** What it speaks when a customer calls, unless they speak another. */
const spoken = async () =>
  (await AiSettingsRepository.spokenLanguage()) ?? DEFAULT_PERSONA.language;

/** Every voice of everyone who is connected, those of its language first. */
export async function voices(): Promise<Result<TVoiceList[]>> {
  const language = await spoken();
  const lists = await Promise.all(
    SPEAKERS.map(async (speaker): Promise<TVoiceList | null> => {
      const to = await connectionTo(speaker);
      if (!to) return null;
      try {
        const all = await Voice.voices({ ...to, provider: speaker }, language);
        return { speaker, voices: all.slice(0, MOST_VOICES), problem: null };
      } catch (error) {
        return { speaker, voices: [], problem: Ai.describeError(error) };
      }
    })
  );
  return ok(lists.filter((one) => one !== null));
}
const MOST_VOICES = 500;

export async function chooseVoice(
  choice: string,
  seesKeys = true
): Promise<Result<TAiProviders>> {
  let voiceName: string | null = null;
  const chosen = parseVoiceRef(choice);
  if (chosen) {
    const to = await connectionTo(chosen.speaker);
    if (!to) return fail("Connect this provider first", 422);
    try {
      const all = await Voice.voices(
        { ...to, provider: chosen.speaker },
        await spoken()
      );
      const voice = all.find(({ id }) => id === chosen.voice);
      if (!voice) return fail("This voice is not there any more", 422);
      voiceName = voice.name;
    } catch (error) {
      return fail(Ai.describeError(error), 422);
    }
  }
  await AiSettingsRepository.updateConfig({
    voice: chosen ? choice : VOICE_AUTO,
    voiceName,
  });
  return list(seesKeys);
}

const HELLO: Record<string, string> = {
  id: "Halo kak, terima kasih sudah menelepon. Ada yang bisa aku bantu?",
  en: "Hi, thanks for calling. How can I help you today?",
};

/** What someone hears when they call, as a file. */
export async function tryVoice(
  ref: string
): Promise<Result<Uint8Array<ArrayBuffer>>> {
  const chosen = parseVoiceRef(ref);
  const to = chosen && (await connectionTo(chosen.speaker));
  if (!to) return fail("Connect this provider first", 422);
  const own = await spoken();
  const language = HELLO[own] ? own : "en";
  try {
    const sound = await Voice.say(
      { ...to, provider: chosen.speaker },
      chosen.voice,
      { text: HELLO[language] as string, language }
    );
    return ok(toWav(sound));
  } catch (error) {
    return fail(Ai.describeError(error), 422);
  }
}

/**
 * Asks each connected provider again what its key can use. Once after a start:
 * new models come out, and what was stored before a version knew of embeddings
 * has none.
 */
export async function refreshModels(): Promise<void> {
  for (const { id, to, source } of await known()) {
    if (!to || source === "server" || isVoiceProvider(id)) continue;
    try {
      const { models, embeddings } = await Ai.listModels(to);
      if (models.length + embeddings.length === 0) continue;
      await ProvidersRepository.saveModels(id, {
        models: models.slice(0, 600),
        embeddings: embeddings.slice(0, 200),
      });
    } catch (error) {
      log.warn("A provider did not list its models", {
        provider: id,
        reason: Ai.describeError(error),
      });
    }
  }
  forget();
}

/** One short question, so a model is known to answer before customers ask. */
export async function test(ref: string): Promise<Result<TAiModelTest>> {
  const model = await usable(ref);
  if (!model) return fail("Connect this provider first", 422);
  const started = performance.now();
  try {
    const { content } = await Ai.chat(model.to, {
      model: model.model,
      messages: [
        {
          role: "system",
          content: "You are a friendly shop assistant. Answer in one sentence.",
        },
        { role: "user", content: "Hi! Are you there?" },
      ],
      maxTokens: 200,
    });
    if (!content?.trim()) return fail("It answered with nothing", 422);
    return ok({
      reply: content.trim().slice(0, 300),
      ms: Math.round(performance.now() - started),
    });
  } catch (error) {
    return fail(Ai.describeError(error), 422);
  }
}
