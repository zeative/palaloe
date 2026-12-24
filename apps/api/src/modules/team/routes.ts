import {
  addMemberSchema,
  apiPaths,
  updateMemberSchema,
} from "@palaloe/contracts";
import { Hono } from "hono";
import { callerOf, only, signedIn } from "$lib/access";
import { bodyOf, idOf, send, withBody } from "$lib/http";
import * as Team from "./service";

const paths = apiPaths.team;
const router = new Hono();
router.use(signedIn);

// Everyone may read the list: chats show who they are assigned to.
router.get(paths.root, async (c) => send(c, await Team.list()));

router.post(paths.root, only("OWNER"), withBody(addMemberSchema), async (c) =>
  send(c, await Team.add(bodyOf(c, addMemberSchema)), "Added to the team", 201)
);

router.patch(
  paths.byId,
  only("OWNER"),
  withBody(updateMemberSchema),
  async (c) =>
    send(
      c,
      await Team.update(callerOf(c), idOf(c), bodyOf(c, updateMemberSchema)),
      "Saved"
    )
);

router.delete(paths.byId, only("OWNER"), async (c) =>
  send(c, await Team.remove(callerOf(c), idOf(c)), "Removed from the team")
);

export default router;
