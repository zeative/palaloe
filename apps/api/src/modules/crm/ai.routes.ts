import {
  apiPaths,
  can,
  changeCallSettingsSchema,
  chooseEmbeddingsSchema,
  chooseVoiceSchema,
  connectAiProviderSchema,
  crmChannelAgentSchema,
  crmChannelAutomationSchema,
  crmCreateAiAgentSchema,
  crmCreateKnowledgeSchema,
  crmGroupsSchema,
  crmLookAtPageSchema,
  crmReadKnowledgeSchema,
  crmSearchKnowledgeSchema,
  crmUpdateAiAgentSchema,
  crmUpdateAiConfigSchema,
  crmUpdateKnowledgeSchema,
  lookMcpSchema,
  mcpServerSchema,
  mcpSwitchSchema,
  ownToolSchema,
  ownToolSwitchSchema,
  replyCheckSchema,
  replyCheckSwitchSchema,
  testAiModelSchema,
  tryReplyCheckSchema,
  tryToolSchema,
  tryVoiceSchema,
} from "@palaloe/contracts";
import { type Context, Hono } from "hono";
import { allows, callerOf, proven } from "$lib/access";
import { bodyOf, idOf, send, withBody, withQuery } from "$lib/http";
import * as Providers from "./ai-providers.service";
import * as AiReach from "./ai-reach.service";
import * as Settings from "./ai-settings.service";
import {
  agentListQuerySchema,
  knowledgeListQuerySchema,
} from "./crm.validation";
import * as Pages from "./knowledge.pages";
import * as Knowledge from "./knowledge.service";
import * as McpServers from "./mcp.service";
import * as Memory from "./memory.service";
import * as OwnTools from "./own-tools.service";
import * as ReplyCheck from "./reply-check.service";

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
router.get(paths.channelGroups, async (c) =>
  send(c, await AiReach.groups(idOf(c)))
);
router.patch(paths.channelGroups, withBody(crmGroupsSchema), async (c) =>
  send(c, await AiReach.setGroups(idOf(c), bodyOf(c, crmGroupsSchema)), "Saved")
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
router.delete(paths.aiMemories, async (c) =>
  send(c, await Memory.forgetAll(), "Forgotten")
);
router.get(paths.aiConfig, async (c) => send(c, await Settings.getConfig()));
router.put(paths.aiConfig, withBody(crmUpdateAiConfigSchema), async (c) =>
  send(
    c,
    await Settings.updateConfig(bodyOf(c, crmUpdateAiConfigSchema)),
    "Settings saved"
  )
);

// `proven`: what is known of customers goes to these addresses from then on.
router.get(paths.ownTools, async (c) => send(c, await OwnTools.list()));
router.post(paths.ownTools, proven, withBody(ownToolSchema), async (c) =>
  send(c, await OwnTools.add(bodyOf(c, ownToolSchema)), "Saved", 201)
);
// Before /:id, or "try" would be read as one.
router.post(paths.ownToolTry, proven, withBody(tryToolSchema), async (c) =>
  send(c, await OwnTools.tryOut(bodyOf(c, tryToolSchema)))
);
router.put(paths.ownToolById, proven, withBody(ownToolSchema), async (c) =>
  send(c, await OwnTools.change(idOf(c), bodyOf(c, ownToolSchema)), "Saved")
);
router.patch(paths.ownToolById, withBody(ownToolSwitchSchema), async (c) =>
  send(
    c,
    await OwnTools.turn(idOf(c), bodyOf(c, ownToolSwitchSchema).isOn),
    "Saved"
  )
);
router.delete(paths.ownToolById, async (c) =>
  send(c, await OwnTools.remove(idOf(c)), "Deleted")
);

router.get(paths.mcpServers, async (c) =>
  send(
    c,
    await McpServers.list(allows(callerOf(c).access, ["connections"], "edit"))
  )
);
router.post(paths.mcpServers, proven, withBody(mcpServerSchema), async (c) =>
  send(c, await McpServers.add(bodyOf(c, mcpServerSchema)), "Connected", 201)
);
router.post(paths.mcpLook, proven, withBody(lookMcpSchema), async (c) =>
  send(c, await McpServers.lookAt(bodyOf(c, lookMcpSchema)))
);
router.put(paths.mcpServerById, proven, withBody(mcpServerSchema), async (c) =>
  send(c, await McpServers.change(idOf(c), bodyOf(c, mcpServerSchema)), "Saved")
);
router.patch(paths.mcpServerById, withBody(mcpSwitchSchema), async (c) =>
  send(
    c,
    await McpServers.turn(idOf(c), bodyOf(c, mcpSwitchSchema).isOn),
    "Saved"
  )
);
router.delete(paths.mcpServerById, async (c) =>
  send(c, await McpServers.remove(idOf(c)), "Deleted")
);

router.get(paths.replyCheck, async (c) => send(c, await ReplyCheck.get()));
router.put(paths.replyCheck, proven, withBody(replyCheckSchema), async (c) =>
  send(c, await ReplyCheck.set(bodyOf(c, replyCheckSchema)), "Saved")
);
router.patch(
  paths.replyCheck,
  proven,
  withBody(replyCheckSwitchSchema),
  async (c) =>
    send(
      c,
      await ReplyCheck.turn(bodyOf(c, replyCheckSwitchSchema).isOn),
      "Saved"
    )
);
router.delete(paths.replyCheck, proven, async (c) =>
  send(c, await ReplyCheck.remove(), "Deleted")
);
router.post(
  paths.replyCheckTry,
  proven,
  withBody(tryReplyCheckSchema),
  async (c) => send(c, await ReplyCheck.tryOut(bodyOf(c, tryReplyCheckSchema)))
);

// Which providers are connected is no secret; how their keys end is.
const seesKeys = (c: Context) => can(callerOf(c).access, "connections", "edit");
router.get(paths.aiProviders, async (c) =>
  send(c, await Providers.list(seesKeys(c)))
);
router.post(paths.aiProviderTest, withBody(testAiModelSchema), async (c) =>
  send(c, await Providers.test(bodyOf(c, testAiModelSchema).model))
);
// Before /:id, or "embeddings" would be read as one.
router.put(paths.aiEmbeddings, withBody(chooseEmbeddingsSchema), async (c) =>
  send(
    c,
    await Providers.chooseEmbeddings(
      bodyOf(c, chooseEmbeddingsSchema).model,
      seesKeys(c)
    ),
    "Saved"
  )
);
router.get(paths.aiVoices, async (c) => send(c, await Providers.voices()));
router.put(paths.aiVoice, withBody(chooseVoiceSchema), async (c) =>
  send(
    c,
    await Providers.chooseVoice(
      bodyOf(c, chooseVoiceSchema).voice,
      seesKeys(c)
    ),
    "Saved"
  )
);
router.post(paths.aiVoiceTry, withBody(tryVoiceSchema), async (c) => {
  const result = await Providers.tryVoice(bodyOf(c, tryVoiceSchema).voice);
  return result.ok
    ? new Response(result.data, { headers: { "Content-Type": "audio/wav" } })
    : send(c, result);
});
router.put(paths.aiCalls, withBody(changeCallSettingsSchema), async (c) =>
  send(
    c,
    await Providers.changeCalls(
      bodyOf(c, changeCallSettingsSchema),
      seesKeys(c)
    ),
    "Saved"
  )
);
router.get(paths.aiCallModels, async (c) =>
  send(c, await Providers.callModels())
);
router.post(paths.aiCallTry, async (c) => send(c, await Providers.tryCall()));
router.put(paths.aiProviderById, withBody(connectAiProviderSchema), async (c) =>
  send(
    c,
    await Providers.connect(idOf(c), bodyOf(c, connectAiProviderSchema)),
    "Connected"
  )
);
router.delete(paths.aiProviderById, async (c) =>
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
router.post(paths.knowledgePage, withBody(crmLookAtPageSchema), async (c) =>
  send(c, await Pages.look(bodyOf(c, crmLookAtPageSchema).url))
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
