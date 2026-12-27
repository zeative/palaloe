import {
  apiPaths,
  chooseEmbeddingsSchema,
  chooseVoiceSchema,
  connectAiProviderSchema,
  crmChannelAgentSchema,
  crmChannelAutomationSchema,
  crmCreateAiAgentSchema,
  crmCreateKnowledgeSchema,
  crmReadKnowledgeSchema,
  crmSearchKnowledgeSchema,
  crmUpdateAiAgentSchema,
  crmUpdateAiConfigSchema,
  crmUpdateKnowledgeSchema,
  testAiModelSchema,
  tryVoiceSchema,
} from "@palaloe/contracts";
import { Hono } from "hono";
import { callerOf, only } from "$lib/access";
import { bodyOf, idOf, send, withBody, withQuery } from "$lib/http";
import * as Providers from "./ai-providers.service";
import * as Settings from "./ai-settings.service";
import {
  agentListQuerySchema,
  knowledgeListQuerySchema,
} from "./crm.validation";
import * as Knowledge from "./knowledge.service";

/** Who the AI answers as, on which channels, and what it knows. */

const paths = apiPaths.crm;
const INDEXING = "Saved. It is being indexed in the background.";
const router = new Hono();

router.patch(paths.channelAgent, withBody(crmChannelAgentSchema), async (c) =>
  send(
    c,
    await Settings.setChannelAgent(idOf(c), bodyOf(c, crmChannelAgentSchema)),
    "Channel saved"
  )
);
router.patch(
  paths.channelAutomation,
  withBody(crmChannelAutomationSchema),
  async (c) =>
    send(
      c,
      await Settings.setChannelAutomation(
        idOf(c),
        bodyOf(c, crmChannelAutomationSchema)
      ),
      "Channel saved"
    )
);
router.get(paths.channelReplyGuardLogs, async (c) =>
  send(c, await Settings.replyGuardLogs(idOf(c)))
);

router.get(
  paths.aiAgents,
  withQuery(agentListQuerySchema, async (c, query) =>
    send(c, await Settings.listAgents(query))
  )
);
router.post(paths.aiAgents, withBody(crmCreateAiAgentSchema), async (c) =>
  send(
    c,
    await Settings.createAgent(
      bodyOf(c, crmCreateAiAgentSchema),
      callerOf(c).id
    ),
    "Agent added",
    201
  )
);
router.get(paths.aiAgentById, async (c) =>
  send(c, await Settings.getAgent(idOf(c)))
);
router.put(paths.aiAgentById, withBody(crmUpdateAiAgentSchema), async (c) =>
  send(
    c,
    await Settings.updateAgent(idOf(c), bodyOf(c, crmUpdateAiAgentSchema)),
    "Agent saved"
  )
);
router.delete(paths.aiAgentById, async (c) =>
  send(c, await Settings.removeAgent(idOf(c)), "Agent deleted")
);

router.get(paths.aiConfigTools, async (c) =>
  send(c, await Settings.listTools())
);
router.get(paths.aiConfig, async (c) => send(c, await Settings.getConfig()));
router.put(paths.aiConfig, withBody(crmUpdateAiConfigSchema), async (c) =>
  send(
    c,
    await Settings.updateConfig(bodyOf(c, crmUpdateAiConfigSchema)),
    "Settings saved"
  )
);

// The keys are the owner's: the rest of the team sees which providers are
// connected, never adds, replaces or removes one.
router.get(paths.aiProviders, async (c) =>
  send(c, await Providers.list(callerOf(c).role === "OWNER"))
);
router.post(
  paths.aiProviderTest,
  only("OWNER"),
  withBody(testAiModelSchema),
  async (c) => send(c, await Providers.test(bodyOf(c, testAiModelSchema).model))
);
// Before /:id, or "embeddings" would be read as one.
router.put(
  paths.aiEmbeddings,
  only("OWNER"),
  withBody(chooseEmbeddingsSchema),
  async (c) =>
    send(
      c,
      await Providers.chooseEmbeddings(bodyOf(c, chooseEmbeddingsSchema).model),
      "Saved"
    )
);
router.get(paths.aiVoices, async (c) => send(c, await Providers.voices()));
router.put(
  paths.aiVoice,
  only("OWNER"),
  withBody(chooseVoiceSchema),
  async (c) =>
    send(
      c,
      await Providers.chooseVoice(bodyOf(c, chooseVoiceSchema).voice),
      "Saved"
    )
);
router.post(
  paths.aiVoiceTry,
  only("OWNER"),
  withBody(tryVoiceSchema),
  async (c) => {
    const result = await Providers.tryVoice(bodyOf(c, tryVoiceSchema).voice);
    return result.ok
      ? new Response(result.data, { headers: { "Content-Type": "audio/wav" } })
      : send(c, result);
  }
);
router.put(
  paths.aiProviderById,
  only("OWNER"),
  withBody(connectAiProviderSchema),
  async (c) =>
    send(
      c,
      await Providers.connect(idOf(c), bodyOf(c, connectAiProviderSchema)),
      "Connected"
    )
);
router.delete(paths.aiProviderById, only("OWNER"), async (c) =>
  send(c, await Providers.disconnect(idOf(c)), "Disconnected")
);

// Before /:id, or "reindex-all" would be read as an id.
router.post(paths.knowledgeReindexAll, async (c) =>
  send(c, await Knowledge.reindexAll())
);
router.post(
  paths.knowledgeSearch,
  withBody(crmSearchKnowledgeSchema),
  async (c) =>
    send(c, await Knowledge.find(bodyOf(c, crmSearchKnowledgeSchema).question))
);
router.post(paths.knowledgeRead, withBody(crmReadKnowledgeSchema), async (c) =>
  send(c, await Knowledge.read(bodyOf(c, crmReadKnowledgeSchema).picture))
);
router.get(
  paths.knowledge,
  withQuery(knowledgeListQuerySchema, async (c, query) =>
    send(c, await Knowledge.list(query))
  )
);
router.post(paths.knowledge, withBody(crmCreateKnowledgeSchema), async (c) =>
  send(
    c,
    await Knowledge.create(bodyOf(c, crmCreateKnowledgeSchema), callerOf(c).id),
    INDEXING,
    201
  )
);
router.get(paths.knowledgeById, async (c) =>
  send(c, await Knowledge.getById(idOf(c)))
);
router.put(paths.knowledgeById, withBody(crmUpdateKnowledgeSchema), async (c) =>
  send(
    c,
    await Knowledge.update(idOf(c), bodyOf(c, crmUpdateKnowledgeSchema)),
    INDEXING
  )
);
router.delete(paths.knowledgeById, async (c) =>
  send(c, await Knowledge.remove(idOf(c)), "Entry deleted")
);
router.post(paths.knowledgeReindex, async (c) =>
  send(c, await Knowledge.reindex(idOf(c)), INDEXING)
);

export default router;
