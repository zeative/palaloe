import {
  apiPaths,
  changeUpdatesSchema,
  updateReportSchema,
} from "@palaloe/contracts";
import { Hono } from "hono";
import { only, signedIn } from "$lib/access";
import { bodyOf, refuse, send, withBody } from "$lib/http";
import * as Updates from "./service";

const paths = apiPaths.updates;
const router = new Hono();

// The updater's: it comes from inside, with a token of its own.
router.use(paths.updater, async (c, next) => {
  if (!Updates.isUpdater(c.req.header("authorization"))) {
    return refuse(c, 401, "Only the updater");
  }
  await next();
});
router.get(paths.updater, async (c) => send(c, await Updates.order()));
router.post(paths.updater, withBody(updateReportSchema), async (c) =>
  send(c, await Updates.report(bodyOf(c, updateReportSchema)))
);

router.use(signedIn, only("OWNER"));
router.get(paths.root, async (c) => send(c, await Updates.get()));
router.put(paths.root, withBody(changeUpdatesSchema), async (c) =>
  send(c, await Updates.change(bodyOf(c, changeUpdatesSchema)), "Saved")
);
router.post(paths.check, async (c) => send(c, await Updates.check()));
router.post(paths.install, async (c) => send(c, await Updates.install()));

export default router;
