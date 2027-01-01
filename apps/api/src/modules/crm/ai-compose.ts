import {
  isPublicPlatform,
  type TCrmKnowledgeFile,
  type TCrmMessageSource,
} from "@palaloe/contracts";
import type { McpServer, OwnTool } from "$generated/prisma/client/client";
import * as Ai from "$pkg/ai";
import { log } from "$pkg/logger";
import {
  buildSystemPrompt,
  DEFAULT_PERSONA,
  historyMessages,
  maxFiles,
  readReply,
  replySchema,
  type TAsker,
  type TChatPlatform,
  type TOfferedFile,
  type TPersona,
  type TReplyVerdict,
  takesFile,
} from "./ai-prompt";
import * as Providers from "./ai-providers.service";
import * as AiSettingsRepository from "./ai-settings.repository";
import {
  customerTools,
  mergeToolConfigs,
  runTool,
  type TToolContext,
  without,
} from "./ai-tools";
import type * as ConversationRepository from "./conversation.repository";
import type { TConversationForSending } from "./conversation.service";
import * as KnowledgeIndexer from "./knowledge.indexer";
import * as KnowledgeRepository from "./knowledge.repository";
import * as McpServers from "./mcp.service";
import * as Memory from "./memory.service";
import * as OwnTools from "./own-tools.service";
import { isSample } from "./sample-id";
import type { TToolFile } from "./tool-files";

/**
 * Writes one answer to a chat: reads the thread, looks up the knowledge base,
 * lets the model call its tools, and says what the answer was based on. The
 * auto-reply engine sends what comes back; a draft goes to the composer.
 * Nothing is stored or sent here.
 */

const MAX_TOOL_ROUNDS = 4;
/** With MCP, where one tool looks for what the next one needs. */
const MAX_MCP_ROUNDS = 7;
/** Files the model is told of at once. */
const MAX_OFFERED = 12;

export type TAiSettings = {
  persona: TPersona;
  welcomeMessage: string | null;
  fallbackMessage: string | null;
  escalationMessage: string | null;
  /** Null when no provider is connected. */
  model: Providers.TModel | null;
  temperature: number;
  maxTokens: number;
  rag: boolean;
  ragTopK: number;
  ragMinScore: number;
  historySize: number;
  /** It writes down what people tell about themselves. */
  remembers: boolean;
  tools: Ai.TTool[];
  /** What the company's own service has to offer. */
  own: OwnTool[];
  /** The MCP servers whose tools it may use. */
  mcp: McpServer[];
};

/** The channel's agent over the AI defaults. */
export async function settingsFor(
  conversation: TConversationForSending
): Promise<TAiSettings> {
  const config = await AiSettingsRepository.getConfig();
  const assigned = conversation.channel.agentConfigId
    ? await AiSettingsRepository.findAgent(conversation.channel.agentConfigId)
    : null;
  // A switched-off agent stands aside for the defaults.
  const agent = assigned?.isActive ? assigned : null;
  return {
    persona: agent ?? DEFAULT_PERSONA,
    welcomeMessage: agent?.welcomeMessage ?? null,
    fallbackMessage: agent?.fallbackMessage ?? null,
    escalationMessage: agent?.escalationMessage ?? null,
    model: await Providers.resolve(agent?.modelOverride ?? null),
    temperature: agent?.temperatureOverride ?? config.defaultTemperature,
    maxTokens: agent?.maxTokensOverride ?? config.defaultMaxTokens,
    rag: agent?.ragEnabledOverride ?? config.ragEnabled,
    ragTopK: config.ragTopK,
    ragMinScore: config.ragMinScore,
    historySize: config.maxHistoryMessages,
    remembers: config.remembers,
    tools: customerTools(mergeToolConfigs(config.toolConfigs)),
    own: await OwnTools.active(),
    mcp: await McpServers.active(),
  };
}

type THistory = Awaited<
  ReturnType<typeof ConversationRepository.recentMessages>
>;

export type TComposed = {
  text: string;
  verdict: TReplyVerdict;
  sources: TCrmMessageSource[];
  /** What goes out after it. */
  files: TCrmKnowledgeFile[];
  /** And of what its tools came up with, still to be fetched. */
  found: TToolFile[];
  /** To remember of whoever it answers; null when nothing changed. */
  learned: { facts: string[]; forgotten: string[] } | null;
  /** Set when the model asked for a person to take over. */
  escalation: { reason: string } | null;
  /** The best knowledge-base match, even one too weak to use. */
  topScore: number | null;
  /** The knowledge base could not be searched. */
  searchFailed: boolean;
};

/** Passages the second look adds to those of the first. */
const MORE_IN_CONTEXT = 3;

async function searchKnowledge(
  question: string,
  settings: TAiSettings,
  withSample: boolean,
  history: THistory
) {
  const nothing = { hits: [], topScore: null, failed: false };
  if (!settings.rag || !question) return nothing;
  const look = (text: string, about: string[] = []) =>
    KnowledgeIndexer.search(text, {
      topK: settings.ragTopK,
      minScore: settings.ragMinScore,
      withSample,
      about,
    });
  const wider = inContext(history, question);
  try {
    const [found, more] = await Promise.all([
      look(question, talkedAbout(history)),
      wider ? look(wider) : null,
    ]);
    const known = new Set(found.hits.map(({ content }) => content));
    const added = (more?.hits ?? [])
      .filter(({ content }) => !known.has(content))
      .slice(0, MORE_IN_CONTEXT);
    return { ...found, hits: [...found.hits, ...added], failed: false };
  } catch (error) {
    log.warn("The knowledge base could not be searched", {
      reason: Ai.describeError(error),
    });
    return { ...nothing, failed: true };
  }
}

/** The excerpts the model says it used, one entry per document. */
export function sourcesOf(
  passages: KnowledgeIndexer.TKnowledgeHit[],
  used: number[],
  tools: TToolContext["used"],
  own: ReadonlySet<string> = new Set()
): TCrmMessageSource[] {
  const documents = new Map<string, TCrmMessageSource & { score: number }>();
  for (const number of used) {
    const passage = passages[number - 1];
    if (!passage) continue;
    const known = documents.get(passage.documentId);
    if (known && known.score >= passage.score) continue;
    documents.set(passage.documentId, {
      type: "knowledge",
      documentId: passage.documentId,
      kind: passage.type,
      title: passage.title,
      score: passage.score,
    });
  }
  return [
    ...documents.values(),
    ...[...tools].map((name) => ({ type: "tool" as const, name })),
    ...[...own].map((name) => ({ type: "own-tool" as const, name })),
  ];
}

/** Answers looked back on, and the most entries they bring along. */
const LOOK_BACK = 2;
const MAX_ABOUT = 3;

/** The entries the last answers came from: "can I see it?" names none of them. */
export const talkedAbout = (
  history: { sender: string; aiSources?: unknown }[]
): string[] =>
  [
    ...new Set(
      history
        .filter(({ sender, aiSources }) => sender === "AI" && aiSources)
        .slice(-LOOK_BACK)
        .reverse()
        .flatMap(({ aiSources }) => aiSources as TCrmMessageSource[])
        .flatMap((source) =>
          source.type === "knowledge" ? source.documentId : []
        )
    ),
  ].slice(0, MAX_ABOUT);

/** Longer than this, a message says by itself what it is about. */
const SHORT_WORDS = 8;

/**
 * A short message together with what they wrote before our last reply: "when is
 * it?", "Are you coming?", "yes, I am". Null when it stands on its own.
 */
export function inContext(
  history: { sender: string; content: string }[],
  question: string
): string | null {
  if (question.trim().split(/\s+/).length > SHORT_WORDS) return null;
  const ours = history.findLastIndex(({ sender }) => sender !== "USER");
  const end = history
    .slice(0, Math.max(0, ours))
    .findLastIndex(({ sender }) => sender === "USER");
  if (end < 0) return null;
  const start = history
    .slice(0, end)
    .findLastIndex(({ sender }) => sender !== "USER");
  const before = history.slice(start + 1, end + 1).map((m) => m.content);
  return [...before, question].filter(Boolean).join("\n");
}

/** What goes with the entries this is about, as far as the platform takes it. */
async function filesFor(
  hits: KnowledgeIndexer.TKnowledgeHit[],
  history: THistory,
  platform: TChatPlatform
): Promise<TOfferedFile[]> {
  const ids = [...new Set(hits.map(({ documentId }) => documentId))];
  if (ids.length === 0) return [];
  const sent = new Set(
    history.flatMap(({ sender, mediaUrl }) =>
      sender !== "USER" && mediaUrl ? mediaUrl : []
    )
  );
  return (await KnowledgeRepository.filesOf(ids))
    .filter(({ mimeType }) => takesFile(platform, mimeType))
    .slice(0, MAX_OFFERED)
    .map((file) => ({ ...file, isSent: sent.has(file.url) }));
}

type TComposeInput = {
  conversation: TConversationForSending;
  platform: TChatPlatform;
  settings: TAiSettings;
  history: THistory;
  /** What the customer is asking, for the knowledge base. */
  question: string;
  /** Whom it answers (person.ts). Without it nothing is remembered of them. */
  person?: string;
  /** In a group: whose question it is. */
  asker?: TAsker;
  /** For a draft: what the agent has typed so far, "" when nothing. */
  draft?: string;
};

export async function compose(input: TComposeInput): Promise<TComposed> {
  const { conversation, platform, settings, history, question, asker } = input;
  const isDraft = input.draft !== undefined;
  const { contact } = conversation;
  /** What is said here is not between the two of them. */
  const isOpen = contact.isGroup || isPublicPlatform(platform);
  const { model } = settings;
  if (!model) throw new Error(Providers.NOT_READY);
  const knowledge = await searchKnowledge(
    question,
    settings,
    isSample(conversation.id),
    history
  );
  // A draft is text for the composer: whoever sends it attaches things there.
  const files = isDraft
    ? []
    : await filesFor(knowledge.hits, history, platform);
  const memories =
    settings.remembers && input.person
      ? await Memory.of(input.person, { inGroup: isOpen })
      : [];
  const learns = settings.remembers && Boolean(input.person) && !isDraft;
  // Whoever asked for the draft is the person it would be handed to, and nothing
  // comes of a draft until it is sent. A group is nobody to sell to.
  const own = OwnTools.offered(settings.own, { isDraft, isGroup: isOpen });
  const mcp = McpServers.offered(settings.mcp, {
    isDraft,
    isGroup: isOpen,
    own,
  });
  const tools = [
    ...without(settings.tools, {
      // One of them asking for a person must not end it for everyone.
      handOver: isDraft || contact.isGroup,
      writes: isDraft || isOpen,
      orders: isOpen,
    }),
    ...own.map(OwnTools.asTool),
    ...mcp.map(McpServers.asTool),
  ];

  const ctx: TToolContext = {
    platform,
    phone: contact.noWhatsapp,
    contactId: contact.id,
    assignedTo: conversation.assignedTo,
    escalation: null,
    offered: new Set(tools.map((tool) => tool.function.name)),
    used: new Set(),
    own,
    mcp,
    until: McpServers.deadline(),
    usedOwn: new Set(),
    found: isDraft ? null : { files: [], first: files.length + 1 },
    chat: OwnTools.chatOf(conversation, { asker: asker?.phone }),
  };
  const messages: Ai.TChatMessage[] = [
    {
      role: "system",
      content: buildSystemPrompt({
        persona: settings.persona,
        platform,
        customerName: contact.isGroup ? null : contact.name || null,
        groupName: contact.isGroup ? contact.name : null,
        asker,
        passages: knowledge.hits,
        files,
        isGreeted:
          (Boolean(settings.welcomeMessage) && platform !== "EMAIL") ||
          history.some(({ sender }) => sender !== "USER"),
        toolNames: tools.map((tool) => tool.function.name),
        ownTools: [...own, ...McpServers.linesOf(mcp)],
        memories: memories.map(({ fact }) => fact),
        learns,
        draft: input.draft,
        now: new Date(),
      }),
    },
    ...historyMessages(history),
  ];

  let answer = "";
  const rounds = mcp.length > 0 ? MAX_MCP_ROUNDS : MAX_TOOL_ROUNDS;
  for (let round = 0; round <= rounds; round++) {
    const lastRound = round === rounds;
    let result: Ai.TChatResult;
    try {
      result = await Ai.chat(model.to, {
        model: model.model,
        messages,
        tools: lastRound ? undefined : tools,
        temperature: settings.temperature,
        maxTokens: settings.maxTokens,
        responseSchema: replySchema({ learns }),
      });
    } catch (error) {
      // Later on a tool may have done something, which must not be done twice.
      if (round > 0 || mcp.length === 0) throw error;
      return withoutMcp(input, mcp, error);
    }
    if (result.toolCalls.length === 0 || lastRound) {
      answer = result.content ?? "";
      break;
    }
    messages.push({
      role: "assistant",
      content: result.content,
      tool_calls: result.toolCalls,
      raw: result.raw,
    });
    for (const call of result.toolCalls) {
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: await runTool(
          call.function.name,
          call.function.arguments,
          ctx
        ),
      });
    }
  }

  const read = readReply(answer);
  const chosen = [...new Set(read.files)];
  const most = maxFiles(platform);
  const picked = chosen.flatMap((number) => files[number - 1] ?? []);
  const found = chosen.flatMap(
    (number) => ctx.found?.files[number - ctx.found.first] ?? []
  );
  const forgotten = [...new Set(read.forget)].flatMap(
    (number) => memories[number - 1]?.id ?? []
  );
  return {
    text: read.text,
    verdict: read.verdict,
    sources: sourcesOf(knowledge.hits, read.excerpts, ctx.used, ctx.usedOwn),
    files: picked.slice(0, most),
    found: found.slice(0, Math.max(0, most - picked.length)),
    learned:
      learns && read.remember.length + forgotten.length > 0
        ? { facts: read.remember, forgotten }
        : null,
    escalation: ctx.escalation,
    topScore: knowledge.topScore,
    searchFailed: knowledge.failed,
  };
}

/**
 * A model that cannot read one tool refuses them all, and the customer would hear
 * nothing. When it answers without those of MCP servers, it was them.
 */
async function withoutMcp(
  input: TComposeInput,
  mcp: McpServers.TOffered[],
  error: unknown
): Promise<TComposed> {
  const isRefused =
    error instanceof Ai.AiError &&
    (error.status === 400 || error.status === 422) &&
    !error.keyRefused;
  if (!isRefused) throw error;
  const composed = await compose({
    ...input,
    settings: { ...input.settings, mcp: [] },
  });
  await McpServers.refuse(mcp, Ai.describeError(error));
  return composed;
}
