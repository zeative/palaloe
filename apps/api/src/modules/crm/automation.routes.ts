import {
  apiPaths,
  automationSchema,
  automationSwitchSchema,
  stageOrderSchema,
  stageSchema,
  tagSchema,
} from "@palaloe/contracts";
import { type Context, Hono } from "hono";
import { bodyOf, idOf, send, withBody } from "$lib/http";
import * as Automations from "./automation.service";
import * as Comments from "./comments.service";
import * as Labels from "./labels.service";

/** What happens by itself, and the stages and tags contacts are sorted by. */

const paths = apiPaths.crm;
const router = new Hono();

router.get(paths.channelPosts, async (c) =>
  send(c, await Comments.posts(idOf(c)))
);
router.get(paths.automations, async (c) => send(c, await Automations.list()));
router.post(paths.automations, withBody(automationSchema), async (c) =>
  send(c, await Automations.save(bodyOf(c, automationSchema)), "Saved", 201)
);
router.put(paths.automationById, withBody(automationSchema), async (c) =>
  send(c, await Automations.save(bodyOf(c, automationSchema), idOf(c)), "Saved")
);
router.patch(
  paths.automationById,
  withBody(automationSwitchSchema),
  async (c) => {
    const { isActive } = bodyOf(c, automationSwitchSchema);
    return send(c, await Automations.setActive(idOf(c), isActive));
  }
);
router.delete(paths.automationById, async (c) =>
  send(c, await Automations.remove(idOf(c)), "Deleted")
);

router.get(paths.labels, async (c) => send(c, await Labels.list()));
router.post(paths.stages, withBody(stageSchema), async (c) =>
  send(c, await Labels.addStage(bodyOf(c, stageSchema)), "Saved", 201)
);
// Before the one about a single stage, whose path this would match.
router.put(paths.stageOrder, withBody(stageOrderSchema), async (c) =>
  send(c, await Labels.orderStages(bodyOf(c, stageOrderSchema).ids), "Saved")
);
router.put(paths.stageById, withBody(stageSchema), async (c) =>
  send(c, await Labels.changeStage(idOf(c), bodyOf(c, stageSchema)), "Saved")
);
router.delete(paths.stageById, async (c) =>
  send(c, await Labels.removeStage(idOf(c)), "Deleted")
);

const nameOf = (c: Context) => c.req.param("name") as string;
router.post(paths.tags, withBody(tagSchema), async (c) =>
  send(c, await Labels.addTag(bodyOf(c, tagSchema)), "Saved", 201)
);
router.put(paths.tagByName, withBody(tagSchema), async (c) =>
  send(c, await Labels.changeTag(nameOf(c), bodyOf(c, tagSchema)), "Saved")
);
router.delete(paths.tagByName, async (c) =>
  send(c, await Labels.removeTag(nameOf(c)), "Deleted")
);

export default router;
