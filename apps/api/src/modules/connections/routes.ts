import { apiPaths, connectSchema, startLinkSchema } from "@palaloe/contracts";
import { Hono } from "hono";
import { callerOf, may, signedIn } from "$lib/access";
import { bodyOf, idOf, send, withBody } from "$lib/http";
import * as Links from "./links";
import * as Connections from "./service";

/** The keys: whoever may not change them does not see which ones end how. */

const paths = apiPaths.connections;
const router = new Hono();
router.use(signedIn, may("connections", "edit"));

router.get(paths.root, (c) => send(c, Connections.list()));

// Before /:id, which would take "whatsapp-web" for one.
router.post(paths.links, withBody(startLinkSchema), async (c) =>
  send(
    c,
    await Links.start(bodyOf(c, startLinkSchema).phone),
    "Waiting for the phone",
    201
  )
);
router.get(paths.linkById, async (c) => {
  // A QR code opens the account to whoever scans it.
  c.header("Cache-Control", "no-store");
  return send(c, await Links.get(idOf(c)));
});
router.delete(paths.linkById, async (c) =>
  send(c, await Links.cancel(idOf(c)), "Closed")
);

router.get(paths.mailTrust, async (c) =>
  send(c, await Connections.mailTrust(c.req.query("address") ?? ""))
);

router.put(paths.byId, withBody(connectSchema), async (c) =>
  send(
    c,
    await Connections.connect(
      idOf(c),
      bodyOf(c, connectSchema),
      callerOf(c).email
    ),
    "Connected"
  )
);
router.delete(paths.byId, async (c) =>
  send(c, await Connections.disconnect(idOf(c)), "Disconnected")
);

export default router;
