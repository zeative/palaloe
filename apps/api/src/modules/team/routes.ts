import {
  addMemberSchema,
  addRoleSchema,
  apiPaths,
  updateMemberSchema,
  updateRoleSchema,
} from "@palaloe/contracts";
import { Hono } from "hono";
import { callerOf, may, ownerOnly, proven, signedIn } from "$lib/access";
import { bodyOf, idOf, send, withBody } from "$lib/http";
import * as Roles from "./roles.service";
import * as Team from "./service";

const paths = apiPaths.team;
const router = new Hono();
router.use(signedIn);

// Everyone may read the list: chats show who they are assigned to.
router.get(paths.root, async (c) => send(c, await Team.list(callerOf(c))));

// Who may do what is the owner's to say. `proven`: a new account is what a stranger
// at an open laptop would come back with.
router.get(paths.roles, may("team"), async (c) => send(c, await Roles.list()));
router.post(
  paths.roles,
  ownerOnly,
  proven,
  withBody(addRoleSchema),
  async (c) =>
    send(c, await Roles.add(bodyOf(c, addRoleSchema)), "Role added", 201)
);
router.patch(
  paths.roleById,
  ownerOnly,
  proven,
  withBody(updateRoleSchema),
  async (c) =>
    send(c, await Roles.update(idOf(c), bodyOf(c, updateRoleSchema)), "Saved")
);
router.delete(paths.roleById, ownerOnly, proven, async (c) =>
  send(c, await Roles.remove(idOf(c)), "Role deleted")
);

router.post(
  paths.root,
  may("team"),
  proven,
  withBody(addMemberSchema),
  async (c) =>
    send(
      c,
      await Team.add(callerOf(c), bodyOf(c, addMemberSchema)),
      "Added to the team",
      201
    )
);

router.patch(
  paths.byId,
  may("team"),
  proven,
  withBody(updateMemberSchema),
  async (c) =>
    send(
      c,
      await Team.update(callerOf(c), idOf(c), bodyOf(c, updateMemberSchema)),
      "Saved"
    )
);

router.delete(paths.byId, may("team"), proven, async (c) =>
  send(c, await Team.remove(callerOf(c), idOf(c)), "Removed from the team")
);
router.delete(paths.twoStep, may("team"), proven, async (c) =>
  send(c, await Team.turnOffTwoStep(callerOf(c), idOf(c)), "It is off")
);

export default router;
