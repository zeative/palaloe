import { apiPaths, startCallSchema } from "@palaloe/contracts";
import { Hono } from "hono";
import { z } from "zod";
import { callerOf } from "$lib/access";
import { bodyOf, idOf, send, withBody, withQuery } from "$lib/http";
import * as Calls from "./calls.service";

/** Calls: ringing, answering, and the ones before. */

const paths = apiPaths.crm;
const router = new Hono();

const listSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  rows: z.coerce.number().int().min(1).max(100).default(30),
});
router.get(
  paths.calls,
  withQuery(listSchema, async (c, { page, rows }) =>
    send(c, await Calls.history(page, rows))
  )
);
router.get(paths.callsNow, async (c) => send(c, await Calls.now()));
router.post(paths.callAnswer, async (c) =>
  send(c, await Calls.answer(idOf(c), callerOf(c).id))
);
router.post(paths.callTake, async (c) =>
  send(c, await Calls.take(idOf(c), callerOf(c).id))
);
router.post(paths.callEnd, async (c) => send(c, await Calls.hangUp(idOf(c))));

router.get(paths.conversationCall, async (c) =>
  send(c, await Calls.readiness(idOf(c)))
);
router.post(paths.conversationCall, withBody(startCallSchema), async (c) =>
  send(
    c,
    await Calls.start(idOf(c), bodyOf(c, startCallSchema), callerOf(c).id),
    "Calling",
    201
  )
);
router.post(paths.conversationMayCall, async (c) =>
  send(c, await Calls.askFirst(idOf(c), callerOf(c).id), "Asked")
);

export default router;
