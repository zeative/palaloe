import {
  COLOURS,
  connectionBehind,
  type crmChannelAgentSchema,
  type crmChannelAutomationSchema,
  type crmCreateAiAgentSchema,
  type crmUpdateAiAgentSchema,
  type crmUpdateAiConfigSchema,
  isCrmMarketplacePlatform,
  isViaPhone,
  type TCrmChannel,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { isLive, stateOf, whyNot } from "$pkg/connections";
import * as Providers from "./ai-providers.service";
import * as AiReach from "./ai-reach.service";
import * as AiSettingsRepository from "./ai-settings.repository";
import { mergeToolConfigs } from "./ai-tools";
import type { TAgentListQuery } from "./crm.validation";
import * as Memory from "./memory.service";
import { isSample } from "./sample-id";

type TCreateAgent = z.output<typeof crmCreateAiAgentSchema>;
type TUpdateAgent = z.output<typeof crmUpdateAiAgentSchema>;
type TUpdateConfig = z.output<typeof crmUpdateAiConfigSchema>;

const AGENT_NOT_FOUND = () => fail("AI agent not found", 404);
const CHANNEL_NOT_FOUND = () => fail("Channel not found", 404);

/** Drops the keys left out of a partial update, so they stay as they are. */
function defined<T extends Record<string, unknown>>(data: T) {
  return Object.fromEntries(
    Object.entries(data).filter(([, value]) => value !== undefined)
  ) as Partial<T>;
}

// --- Agents ---------------------------------------------------------------

export async function listAgents(
  query: TAgentListQuery
): Promise<Result<unknown>> {
  return ok(await AiSettingsRepository.listAgents(query));
}

export async function getAgent(id: string): Promise<Result<unknown>> {
  const agent = await AiSettingsRepository.findAgent(id);
  return agent ? ok(agent) : AGENT_NOT_FOUND();
}

export async function createAgent(
  data: TCreateAgent,
  authorId: string
): Promise<Result<unknown>> {
  const agent = await AiSettingsRepository.createAgent({
    ...data,
    modelOverride: data.modelOverride ?? null,
    temperatureOverride: data.temperatureOverride ?? null,
    maxTokensOverride: data.maxTokensOverride ?? null,
    ragEnabledOverride: data.ragEnabledOverride ?? null,
    createdById: authorId,
  });
  return ok(agent);
}

export async function updateAgent(
  id: string,
  data: TUpdateAgent
): Promise<Result<unknown>> {
  if (!(await AiSettingsRepository.findAgent(id))) return AGENT_NOT_FOUND();
  const agent = await AiSettingsRepository.updateAgent(id, defined(data));
  return ok(agent);
}

export async function removeAgent(id: string): Promise<Result<unknown>> {
  if (!(await AiSettingsRepository.findAgent(id))) return AGENT_NOT_FOUND();
  await AiSettingsRepository.removeAgent(id);
  return ok({});
}

// --- Defaults -------------------------------------------------------------

async function configView(
  row: Awaited<ReturnType<typeof AiSettingsRepository.getConfig>>
) {
  return {
    ...row,
    toolConfigs: mergeToolConfigs(row.toolConfigs),
    /** Whether a provider is connected; nothing answers without one. */
    aiConfigured: await Providers.isReady(),
    /** How many people it remembers something of. */
    remembered: await Memory.people(),
  };
}

export async function getConfig(): Promise<Result<unknown>> {
  return ok(await configView(await AiSettingsRepository.getConfig()));
}

export async function updateConfig(
  data: TUpdateConfig
): Promise<Result<unknown>> {
  const { toolConfigs, ...rest } = data;
  const current = await AiSettingsRepository.getConfig();
  const row = await AiSettingsRepository.updateConfig({
    ...defined(rest),
    ...(toolConfigs
      ? {
          // A partial list changes only the tools it names. Stored
          // without descriptions: those come from the code.
          toolConfigs: mergeToolConfigs([
            ...mergeToolConfigs(current.toolConfigs),
            ...toolConfigs,
          ]).map(({ name, enabled, accessLevel }) => ({
            name,
            enabled,
            accessLevel,
          })),
        }
      : {}),
  });
  if (rest.team) {
    // Only of those who came or went: the others are where someone left them.
    const { team } = row;
    const changed = [
      ...team.filter((one) => !current.team.includes(one)),
      ...current.team.filter((one) => !team.includes(one)),
    ];
    if (changed.length > 0) await AiReach.settle({ people: changed });
  }
  return ok(await configView(row));
}

export async function listTools(): Promise<Result<unknown>> {
  const config = await AiSettingsRepository.getConfig();
  return ok(mergeToolConfigs(config.toolConfigs));
}

// --- Channels -------------------------------------------------------------

type TChannelRow = NonNullable<
  Awaited<ReturnType<typeof AiSettingsRepository.findChannel>>
>;

const iso = (value: Date | null) => (value ? value.toISOString() : null);

function marketplaceView(
  shop: TChannelRow["marketplaceShop"]
): TCrmChannel["marketplace"] {
  if (!shop) return null;
  if (!isCrmMarketplacePlatform(shop.platform)) return null;
  return {
    platform: shop.platform,
    shopId: shop.shopId,
    region: shop.region,
    status: shop.status,
    authorizationExpiresAt: iso(shop.authorizationExpiresAt),
    accessTokenExpiresAt: shop.accessTokenExpiresAt.toISOString(),
    lastError: shop.lastError,
    lastRefreshedAt: iso(shop.lastRefreshedAt),
    lastSyncedAt: iso(shop.lastSyncedAt),
  };
}

/** Whether messages can go in and out of this channel with what is set up now. */
const isConnected = (row: TChannelRow): boolean =>
  connectionBehind(row)
    ? isLive(row)
    : row.marketplaceShop?.status === "ACTIVE";

const canSend = (row: TChannelRow): boolean =>
  connectionBehind(row) ? whyNot(row) === null : isConnected(row);

/** How the account behind a connected channel is doing. */
function tokenView(row: TChannelRow): TCrmChannel["token"] {
  const behind = connectionBehind(row);
  const state = behind && stateOf(behind.id);
  if (!behind || !state) return null;
  // Only Meta has to be told where to deliver.
  const isMetas = ["whatsapp", "instagram"].includes(behind.service);
  const isWaiting = isMetas && !state.heard;
  return {
    expiresAt: iso(state.expiresAt),
    problem:
      state.problem ??
      (isWaiting ? "Meta doesn't know yet where to deliver" : null),
  };
}

export function channelView(row: TChannelRow): TCrmChannel {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    phone: row.phone,
    instagramUsername: row.instagramUsername,
    externalChannelId: row.externalChannelId,
    connected: isConnected(row),
    canSend: isSample(row.id) || canSend(row),
    label: row.label,
    colour: COLOURS.find((colour) => colour === row.colour) ?? null,
    groups: row.groups,
    automatic: row.automatic,
    calls: row.calls,
    token: tokenView(row),
    sample: isSample(row.id),
    lastUpdated: row.lastUpdated.toISOString(),
    agentConfigId: row.agentConfigId,
    agentConfig: row.agentConfig,
    chatbotEnabled: row.chatbotEnabled,
    answersGroups: row.answersGroups,
    answersNewGroups: row.answersNewGroups,
    callWords: row.callWords,
    answersTo: row.answersTo,
    replyGuardMode: row.replyGuardMode,
    marketplace: marketplaceView(row.marketplaceShop),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function setChannelAgent(
  id: string,
  data: z.output<typeof crmChannelAgentSchema>
): Promise<Result<unknown>> {
  if (!(await AiSettingsRepository.findChannel(id))) return CHANNEL_NOT_FOUND();
  if (
    data.agentConfigId &&
    !(await AiSettingsRepository.findAgent(data.agentConfigId))
  ) {
    return fail("AI agent not found", 400, [
      { field: "agentConfigId", message: "No such agent" },
    ]);
  }
  const channel = await AiSettingsRepository.setChannelAgent(
    id,
    data.agentConfigId
  );
  return ok(channelView(channel));
}

export async function setChannelAutomation(
  id: string,
  data: z.output<typeof crmChannelAutomationSchema>
): Promise<Result<unknown>> {
  const existing = await AiSettingsRepository.findChannel(id);
  if (!existing) return CHANNEL_NOT_FOUND();
  // Shopee's Chat API terms name chatbot replies as a prohibited function:
  // using one risks the shop's API access. Its buyers are answered by people.
  if (data.chatbotEnabled && existing.type === "SHOPEE") {
    return fail(
      "Shopee does not allow chatbot replies through its chat API, so AI replies stay off for Shopee shops",
      409
    );
  }
  if (data.chatbotEnabled && !(await Providers.isReady())) {
    return fail(Providers.NOT_READY, 409);
  }
  const isAboutGroups =
    data.answersGroups ||
    data.answersNewGroups !== undefined ||
    data.callWords !== undefined;
  if (isAboutGroups && !isViaPhone(existing)) {
    return fail("Only a number linked by its QR code has groups", 422);
  }
  const channel = await AiSettingsRepository.setChannelAutomation(id, data);
  const isTurned =
    (data.answersTo === "TEAM" && existing.answersTo !== "TEAM") ||
    (data.chatbotEnabled === true && !existing.chatbotEnabled);
  if (isTurned) await AiReach.settle({ channelId: id });
  return ok(channelView(channel));
}

const GUARD_WINDOW_DAYS = 7;
const GUARD_VERDICTS = [
  "answer",
  "off_topic",
  "no_knowledge",
  "no_answer",
  "unavailable",
] as const;

export async function replyGuardLogs(id: string): Promise<Result<unknown>> {
  if (!(await AiSettingsRepository.findChannel(id))) return CHANNEL_NOT_FOUND();
  const since = new Date(Date.now() - GUARD_WINDOW_DAYS * 24 * 60 * 60_000);
  const logs = await AiSettingsRepository.guardLogs(id, since, 100);
  const counts = Object.fromEntries(
    GUARD_VERDICTS.map((verdict) => [
      verdict,
      logs.byVerdict.find((row) => row.verdict === verdict)?.count ?? 0,
    ])
  ) as Record<(typeof GUARD_VERDICTS)[number], number>;
  return ok({
    windowDays: GUARD_WINDOW_DAYS,
    summary: {
      ...counts,
      total: logs.byVerdict.reduce((sum, row) => sum + row.count, 0),
      silenced: logs.silenced,
    },
    entries: logs.entries.map((entry) => ({
      id: entry.id,
      conversationId: entry.conversationId,
      platform: entry.platform,
      mode: entry.mode,
      verdict: entry.verdict,
      silenced: entry.silenced,
      intent: null,
      confidence: null,
      topScore: entry.topScore,
      message: entry.message,
      createdAt: entry.createdAt.toISOString(),
    })),
  });
}
