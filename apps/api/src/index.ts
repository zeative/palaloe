import "dotenv/config";

import { onShutdown, shutdown } from "$lib/shutdown";
import { scheduleAiHousekeeping, stopAiReplies } from "$modules/crm/ai-reply";
import { scheduleCampaigns, stopCampaigns } from "$modules/crm/broadcast.queue";
import { syncChannelsFromEnv } from "$modules/crm/channel.service";
import {
  scheduleKnowledgeIndexer,
  stopKnowledgeIndexer,
} from "$modules/crm/knowledge.indexer";
import {
  scheduleMarketplaceJobs,
  stopMarketplaceJobs,
} from "$modules/crm/marketplace.service";
import * as Realtime from "$modules/crm/realtime";
import { syncAll as syncTemplates } from "$modules/crm/template.service";
import { ensureOwner } from "$modules/team/service";
import { env } from "$pkg/config";
import { log } from "$pkg/logger";
import { createApp } from "./server";

const app = createApp();
const server = Bun.serve({
  port: env.PORT,
  hostname: env.HOST,
  // The live inbox socket is authenticated by its single-use ticket, so its
  // upgrade is taken here and never reaches the HTTP app.
  fetch(req, server) {
    if (Realtime.isUpgradeRequest(req)) return Realtime.upgrade(req, server);
    return app.fetch(req, server);
  },
  websocket: Realtime.websocket,
});

onShutdown("http", () => {
  // Open sockets would keep the server from ever draining.
  Realtime.closeAll();
  return server.stop();
});

ensureOwner().catch((error) =>
  log.error("Could not create the first owner", { error })
);
// The WhatsApp number and Instagram account in the environment become channels.
void syncChannelsFromEnv();

scheduleCampaigns(syncTemplates);
onShutdown("campaigns", stopCampaigns);
scheduleKnowledgeIndexer();
onShutdown("knowledge indexer", stopKnowledgeIndexer);
scheduleAiHousekeeping();
onShutdown("AI replies", stopAiReplies);
scheduleMarketplaceJobs();
onShutdown("marketplace jobs", stopMarketplaceJobs);

log.info("Palaloe API is listening", { port: server.port });

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await shutdown();
    process.exit(0);
  });
}
