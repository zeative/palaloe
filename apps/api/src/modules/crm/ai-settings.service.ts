import type {
  crmChannelAgentSchema,
  crmChannelAutomationSchema,
  crmCreateAiAgentSchema,
  crmUpdateAiAgentSchema,
  crmUpdateAiConfigSchema,
  TCrmChannel,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import {
  env,
  isAiConfigured,
  isInstagramConfigured,
  isWhatsappConfigured,
} from "$pkg/config";
import * as AiSettingsRepository from "./ai-settings.repository";
import { mergeToolConfigs } from "./ai-tools";
import type { TAgentListQuery } from "./crm.validation";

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

function configView(
  row: Awaited<ReturnType<typeof AiSettingsRepository.getConfig>>
) {
  return {
    ...row,
    toolConfigs: mergeToolConfigs(row.toolConfigs),
    /** Whether the API has an OpenAI key; nothing answers without one. */
    aiConfigured: isAiConfigured(),
  };
}

export async function getConfig(): Promise<Result<unknown>> {
  return ok(configView(await AiSettingsRepository.getConfig()));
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
  return ok(configView(row));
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
  if (shop.platform !== "SHOPEE" && shop.platform !== "TIKTOK_SHOP")
    return null;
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
function isConnected(row: TChannelRow): boolean {
  if (row.type === "WHATSAPP") {
    return (
      isWhatsappConfigured() &&
      row.externalChannelId === env.WHATSAPP_PHONE_NUMBER_ID
    );
  }
  if (row.type === "INSTAGRAM") {
    return (
      isInstagramConfigured() &&
      row.externalChannelId === env.INSTAGRAM_ACCOUNT_ID
    );
  }
  return row.marketplaceShop?.status === "ACTIVE";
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
    lastUpdated: row.lastUpdated.toISOString(),
    agentConfigId: row.agentConfigId,
    agentConfig: row.agentConfig,
    chatbotEnabled: row.chatbotEnabled,
    replyGuardMode: row.replyGuardMode,
    commentAutomationEnabled: false,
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
  if (data.chatbotEnabled && !isAiConfigured()) {
    return fail(
      "Set OPENAI_API_KEY on the API before turning on AI replies",
      409
    );
  }
  const channel = await AiSettingsRepository.setChannelAutomation(id, data);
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
