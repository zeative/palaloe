import {
  apiPaths,
  commentRuleSchema,
  commentRuleSwitchSchema,
} from "@palaloe/contracts";
import { Hono } from "hono";
import { bodyOf, idOf, send, withBody } from "$lib/http";
import * as Comments from "./comments.service";

/** What Instagram's commenters are sent. */

const paths = apiPaths.crm;
const router = new Hono();

router.get(paths.channelPosts, async (c) =>
  send(c, await Comments.posts(idOf(c)))
);
router.get(paths.commentRules, async (c) => send(c, await Comments.list()));
router.post(paths.commentRules, withBody(commentRuleSchema), async (c) =>
  send(c, await Comments.save(bodyOf(c, commentRuleSchema)), "Saved", 201)
);
router.put(paths.commentRuleById, withBody(commentRuleSchema), async (c) =>
  send(c, await Comments.save(bodyOf(c, commentRuleSchema), idOf(c)), "Saved")
);
router.patch(
  paths.commentRuleById,
  withBody(commentRuleSwitchSchema),
  async (c) =>
    send(
      c,
      await Comments.setActive(
        idOf(c),
        bodyOf(c, commentRuleSwitchSchema).isActive
      )
    )
);
router.delete(paths.commentRuleById, async (c) =>
  send(c, await Comments.remove(idOf(c)), "Deleted")
);

export default router;
