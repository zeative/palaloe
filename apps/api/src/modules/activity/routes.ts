import { activityQuerySchema, apiPaths } from "@palaloe/contracts";
import { Hono } from "hono";
import { may, signedIn } from "$lib/access";
import { send, withQuery } from "$lib/http";
import * as Activity from "./service";

const router = new Hono();
router.use(signedIn, may("app"));

router.get(
  apiPaths.activity.root,
  withQuery(activityQuerySchema, async (c, query) =>
    send(c, await Activity.list(query))
  )
);

export default router;
