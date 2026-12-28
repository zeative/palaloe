import {
  apiKeySchema,
  apiPaths,
  type TSigningKey,
  webhookSchema,
  webhookSwitchSchema,
} from "@palaloe/contracts";
import { Hono } from "hono";
import { callerOf, may, proven, signedIn } from "$lib/access";
import { bodyOf, idOf, send, withBody } from "$lib/http";
import { ok } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { changeSigningKey, signingKey } from "$pkg/service";
import * as Keys from "./keys.service";
import * as Webhooks from "./webhooks.service";

/**
 * What a company connects its own systems with. `proven` on what a stranger at an open
 * laptop could go on reading customers with.
 */

const paths = apiPaths.developers;
const router = new Hono();
router.use(signedIn, may("connections", "edit"));

router.get(paths.keys, async (c) => send(c, await Keys.list()));
router.post(paths.keys, proven, withBody(apiKeySchema), async (c) => {
  c.header("Cache-Control", "no-store");
  return send(
    c,
    await Keys.add(bodyOf(c, apiKeySchema), callerOf(c)),
    "Key made",
    201
  );
});
router.delete(paths.keyById, async (c) =>
  send(c, await Keys.remove(idOf(c)), "Deleted")
);

router.get(paths.webhooks, async (c) => send(c, await Webhooks.list()));
router.post(paths.webhooks, proven, withBody(webhookSchema), async (c) =>
  send(c, await Webhooks.add(bodyOf(c, webhookSchema)), "Saved", 201)
);
router.put(paths.webhookById, proven, withBody(webhookSchema), async (c) =>
  send(c, await Webhooks.change(idOf(c), bodyOf(c, webhookSchema)), "Saved")
);
router.patch(paths.webhookById, withBody(webhookSwitchSchema), async (c) =>
  send(
    c,
    await Webhooks.turn(idOf(c), bodyOf(c, webhookSwitchSchema).isOn),
    "Saved"
  )
);
router.delete(paths.webhookById, async (c) =>
  send(c, await Webhooks.remove(idOf(c)), "Deleted")
);
router.post(paths.webhookTest, async (c) =>
  send(c, await Webhooks.test(idOf(c)))
);
router.get(paths.deliveries, async (c) =>
  send(c, await Webhooks.deliveries(idOf(c)))
);
router.post(paths.deliveryById, async (c) =>
  send(c, await Webhooks.again(idOf(c)))
);

router.get(paths.signing, proven, async (c) => {
  c.header("Cache-Control", "no-store");
  return send(c, ok({ key: await signingKey() } satisfies TSigningKey));
});
router.post(paths.signing, proven, async (c) => {
  c.header("Cache-Control", "no-store");
  const key = await changeSigningKey();
  await Activity.note("signing_key_changed");
  return send(c, ok({ key } satisfies TSigningKey), "There is a new one");
});

export default router;
