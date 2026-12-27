import { apiPaths } from "@palaloe/contracts";
import { Hono } from "hono";
import { callerOf, may, signedIn } from "$lib/access";
import { send } from "$lib/http";
import * as Onboarding from "./service";

const paths = apiPaths.onboarding;
const router = new Hono();
router.use(signedIn);

router.get(paths.root, async (c) => send(c, await Onboarding.status()));

router.post(paths.sample, may("connections"), async (c) =>
  send(
    c,
    await Onboarding.loadSample(callerOf(c).id),
    "The sample shop is open",
    201
  )
);
router.delete(paths.sample, may("connections"), async (c) =>
  send(c, await Onboarding.removeSample(), "The sample shop is gone")
);

export default router;
