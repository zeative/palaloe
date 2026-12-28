import { apiPaths, domainSchema, foundAddressSchema } from "@palaloe/contracts";
import { Hono } from "hono";
import { may, ownerOnly, signedIn } from "$lib/access";
import { bodyOf, send, withBody } from "$lib/http";
import * as Domain from "./service";

const paths = apiPaths.domain;
const router = new Hono();

// The proxy's questions. It asks from inside; nobody else is routed here.
router.get(paths.ask, (c) =>
  c.body(null, Domain.isOurs(c.req.query("domain")) ? 200 : 403)
);
router.get(paths.plain, (c) => {
  // Already HTTPS where they came in, at a proxy in front of ours.
  const isSafe = c.req.header("x-outer-proto") === "https";
  const better = isSafe
    ? null
    : Domain.insteadOf(
        c.req.header("x-forwarded-host"),
        c.req.header("x-forwarded-uri")
      );
  return better ? c.redirect(better, 308) : c.body(null, 204);
});

router.use(signedIn, may("app"));
router.get(paths.root, async (c) => send(c, await Domain.current()));
/**
 * Every link in an email leads to it, a new password for the owner among them, and so
 * do the platforms: whoever decides on it could have both. So that is the owner alone.
 */
router.use(ownerOnly);
router.put(paths.root, withBody(domainSchema), async (c) =>
  send(c, await Domain.set(bodyOf(c, domainSchema)))
);
router.put(paths.found, withBody(foundAddressSchema), async (c) =>
  send(c, await Domain.found(bodyOf(c, foundAddressSchema)))
);
router.delete(paths.root, async (c) => send(c, await Domain.remove()));

export default router;
