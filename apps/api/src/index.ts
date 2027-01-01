import "dotenv/config";

import { migrate } from "$lib/migrate";
import { onShutdown, shutdown } from "$lib/shutdown";
import * as Activity from "$modules/activity/service";
import { rescue } from "$modules/auth/rescue";
import { invite } from "$modules/auth/setup";
import * as Links from "$modules/connections/links";
import * as Connections from "$modules/connections/service";
import { scheduleAiHousekeeping, stopAiReplies } from "$modules/crm/ai-reply";
import { scheduleCampaigns, stopCampaigns } from "$modules/crm/broadcast.queue";
import {
  stopAll as endCalls,
  tidy as tidyCalls,
} from "$modules/crm/calls.service";
import { syncChannels } from "$modules/crm/channel.service";
import * as Discord from "$modules/crm/discord.service";
import {
  scheduleKnowledgeIndexer,
  stopKnowledgeIndexer,
} from "$modules/crm/knowledge.indexer";
import { schedulePages, stopPages } from "$modules/crm/knowledge.pages";
import {
  scheduleMarketplaceJobs,
  stopMarketplaceJobs,
} from "$modules/crm/marketplace.service";
import * as Realtime from "$modules/crm/realtime";
import { scheduleReminders, stopReminders } from "$modules/crm/tasks.service";
import { syncAll as syncTemplates } from "$modules/crm/template.service";
import * as Threads from "$modules/crm/threads.service";
import * as Webhooks from "$modules/developers/webhooks.service";
import * as Domain from "$modules/domain/service";
import * as Once from "$modules/open/once";
import { ensureOwner } from "$modules/team/service";
import * as Updates from "$modules/updates/service";
import { env } from "$pkg/config";
import { accountsOf } from "$pkg/connections";
import { log } from "$pkg/logger";
import * as Mailbox from "$pkg/mailbox";
import * as WhatsappWeb from "$pkg/whatsapp-web";
import { createApp } from "./server";

// `bun index.js rescue someone@shop.com`, for whoever locked themselves out.
if (process.argv[2] === "rescue") {
  await Domain.load();
  process.exit(await rescue(process.argv[3]));
}

// While developing, `bun run db:migrate` is in charge of the database.
if (process.env.NODE_ENV === "production") await migrate();
// First of all: a message that comes in needs the keys pasted in the app.
await Connections.load();
await Domain.load();
onShutdown("domain", Domain.stopWatching);

const app = createApp();
const server = Bun.serve({
  port: env.PORT,
  hostname: env.HOST,
  // The largest file there is a kind for (CRM_UPLOAD_MEDIA), and some room.
  maxRequestBodySize: 128 * 1024 * 1024,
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

// The owner from the environment, or else an invitation to make one.
ensureOwner()
  .then(invite)
  .catch((error) => log.error("Could not create the first owner", { error }));
// The connected accounts become channels, and mailboxes are read. Only then is it
// known whether the engine answers calls; it runs with a number linked by its QR
// code, and nobody else pays for it.
void syncChannels().then(() => {
  if (accountsOf("whatsapp-web").length > 0) {
    WhatsappWeb.start().catch(() => undefined);
  }
});
onShutdown("mailboxes", Mailbox.stopWatching);
onShutdown("Discord", Discord.stopWatching);
onShutdown("Threads", Threads.stopWatching);

scheduleCampaigns(syncTemplates);
onShutdown("campaigns", stopCampaigns);
scheduleKnowledgeIndexer();
onShutdown("knowledge indexer", stopKnowledgeIndexer);
schedulePages();
onShutdown("pages", stopPages);
// Stopped after everything below, whose last words it still has to pass on.
Webhooks.schedule();
onShutdown("webhooks", Webhooks.stop);
Once.schedule();
onShutdown("answers of the open API", Once.stop);
scheduleReminders();
onShutdown("reminders", stopReminders);
scheduleAiHousekeeping();
onShutdown("AI replies", stopAiReplies);

onShutdown("WhatsApp engine", WhatsappWeb.stop);
onShutdown("calls", endCalls);
tidyCalls().catch((error) => log.error("Old calls not tidied", { error }));
scheduleMarketplaceJobs();
onShutdown("marketplace jobs", stopMarketplaceJobs);
Updates.schedule();
onShutdown("updates", Updates.stop);
Links.scheduleNames();
onShutdown("account names", Links.stopNames);
Activity.schedule();
onShutdown("activity", Activity.stop);
Connections.scheduleRenewals();
onShutdown("token renewals", Connections.stopRenewals);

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
