import {
  apiUrl,
  CONNECTIONS,
  type TConnection,
  type TOnboarding,
} from "@palaloe/contracts";
import { isReachable } from "$lib/reachable";
import { ok, type Result } from "$lib/result";
import * as Providers from "$modules/crm/ai-providers.service";
import * as AiSettings from "$modules/crm/ai-settings.repository";
import { channelView } from "$modules/crm/ai-settings.service";
import * as KnowledgeIndexer from "$modules/crm/knowledge.indexer";
import * as Sample from "$modules/crm/sample";
import { SAMPLE_PREFIX } from "$modules/crm/sample-id";
import { apiAddress } from "$pkg/address";
import { isOn } from "$pkg/connections";
import { prisma } from "$pkg/prisma";
import { isStorageConfigured } from "$pkg/storage";

/** How far this install is, and the sample shop to look around in meanwhile. */

export async function status(): Promise<Result<TOnboarding>> {
  const real = { NOT: { id: { startsWith: SAMPLE_PREFIX } } };
  const [rows, message, knowledge, people, sample, aiReady] = await Promise.all(
    [
      AiSettings.listChannels(),
      prisma.crmMessage.findFirst({
        where: { sender: "USER", ...real },
        select: { id: true },
      }),
      prisma.crmKnowledgeDocument.findFirst({
        where: { isActive: true, ...real },
        select: { id: true },
      }),
      prisma.user.count(),
      Sample.status(),
      Providers.isReady(),
    ]
  );
  const channels = rows
    .map(channelView)
    .filter((channel) => channel.connected && !channel.sample);
  const ai = {
    key: aiReady,
    knowledge: knowledge !== null,
    answering: channels.some((channel) => channel.chatbotEnabled),
  };

  const base = apiAddress();
  return ok({
    steps: {
      channel: channels.length > 0,
      message: message !== null,
      ai: ai.key && ai.knowledge && ai.answering,
      team: people > 1,
    },
    ai,
    features: {
      ...(Object.fromEntries(CONNECTIONS.map((id) => [id, isOn(id)])) as Record<
        TConnection,
        boolean
      >),
      // On this server's own disk, when there is no bucket.
      storage: isStorageConfigured(),
    },
    metaWebhookUrl: base && `${base}${apiUrl.crm.metaWebhook}`,
    reachable: isReachable(base),
    sample,
  });
}

export async function loadSample(callerId: string): Promise<Result<null>> {
  const loaded = await Sample.load(callerId);
  if (!loaded.ok) return loaded;
  for (const id of loaded.data) KnowledgeIndexer.enqueue(id);
  return ok(null);
}

export const removeSample = Sample.remove;
