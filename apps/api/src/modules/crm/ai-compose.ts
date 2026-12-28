import type { TCrmMessageSource } from "@palaloe/contracts";
import type { OwnTool } from "$generated/prisma/client/client";
import * as Ai from "$pkg/ai";
import { log } from "$pkg/logger";
import {
  buildSystemPrompt,
  DEFAULT_PERSONA,
  historyMessages,
  REPLY_SCHEMA,
  readReply,
  type TChatPlatform,
  type TPersona,
  type TReplyVerdict,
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
import * as OwnTools from "./own-tools.service";
import { isSample } from "./sample-id";

/**
 * Writes one answer to a chat: reads the thread, looks up the knowledge base,
 * lets the model call its tools, and says what the answer was based on. The
 * auto-reply engine sends what comes back; a draft goes to the composer.
 * Nothing is stored or sent here.
 */

const MAX_TOOL_ROUNDS = 4;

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
  tools: Ai.TTool[];
  /** What the company's own service has to offer. */
  own: OwnTool[];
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
    tools: customerTools(mergeToolConfigs(config.toolConfigs)),
    own: await OwnTools.active(),
  };
}

type THistory = Awaited<
  ReturnType<typeof ConversationRepository.recentMessages>
>;

export type TComposed = {
  text: string;
  verdict: TReplyVerdict;
  sources: TCrmMessageSource[];
  /** Set when the model asked for a person to take over. */
  escalation: { reason: string } | null;
  /** The best knowledge-base match, even one too weak to use. */
  topScore: number | null;
  /** The knowledge base could not be searched. */
  searchFailed: boolean;
};

async function searchKnowledge(
  question: string,
  settings: TAiSettings,
  withSample: boolean
) {
  const nothing = { hits: [], topScore: null, failed: false };
  if (!settings.rag || !question) return nothing;
  try {
    const found = await KnowledgeIndexer.search(question, {
      topK: settings.ragTopK,
      minScore: settings.ragMinScore,
      withSample,
    });
    return { ...found, failed: false };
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

export async function compose(input: {
  conversation: TConversationForSending;
  platform: TChatPlatform;
  settings: TAiSettings;
  history: THistory;
  /** What the customer is asking, for the knowledge base. */
  question: string;
  /** For a draft: what the agent has typed so far, "" when nothing. */
  draft?: string;
}): Promise<TComposed> {
  const { conversation, platform, settings, history, question } = input;
  const isDraft = input.draft !== undefined;
  const { contact } = conversation;
  const { model } = settings;
  if (!model) throw new Error(Providers.NOT_READY);
  const knowledge = await searchKnowledge(
    question,
    settings,
    isSample(conversation.id)
  );
  // Whoever asked for the draft is the person it would be handed to, and nothing
  // comes of a draft until it is sent. A group is nobody to sell to.
  const own = OwnTools.offered(settings.own, {
    isDraft,
    isGroup: contact.isGroup,
  });
  const tools = [
    ...without(settings.tools, {
      handOver: isDraft,
      writes: isDraft || contact.isGroup,
    }),
    ...own.map(OwnTools.asTool),
  ];

  const ctx: TToolContext = {
    platform,
    phone: contact.noWhatsapp,
    contactId: contact.id,
    assignedTo: conversation.assignedTo,
    escalation: null,
    used: new Set(),
    own,
    usedOwn: new Set(),
    chat: OwnTools.chatOf(conversation),
  };
  const messages: Ai.TChatMessage[] = [
    {
      role: "system",
      content: buildSystemPrompt({
        persona: settings.persona,
        platform,
        customerName: contact.isGroup ? null : contact.name || null,
        groupName: contact.isGroup ? contact.name : null,
        passages: knowledge.hits,
        toolNames: tools.map((tool) => tool.function.name),
        ownTools: own,
        draft: input.draft,
        now: new Date(),
      }),
    },
    ...historyMessages(history),
  ];

  let answer = "";
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const lastRound = round === MAX_TOOL_ROUNDS;
    const result = await Ai.chat(model.to, {
      model: model.model,
      messages,
      tools: lastRound ? undefined : tools,
      temperature: settings.temperature,
      maxTokens: settings.maxTokens,
      responseSchema: REPLY_SCHEMA,
    });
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
  return {
    text: read.text,
    verdict: read.verdict,
    sources: sourcesOf(knowledge.hits, read.excerpts, ctx.used, ctx.usedOwn),
    escalation: ctx.escalation,
    topScore: knowledge.topScore,
    searchFailed: knowledge.failed,
  };
}
