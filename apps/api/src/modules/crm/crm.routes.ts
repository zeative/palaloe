import { type Context, Hono } from "hono";
import { callerOf, signedIn } from "$lib/access";
import { send } from "$lib/http";
import { ok } from "$lib/result";
import aiRoutes from "./ai.routes";
import automationRoutes from "./automation.routes";
import callRoutes from "./call.routes";
import campaignRoutes from "./campaign.routes";
import { guard } from "./crm.access";
import inboxRoutes from "./inbox.routes";
import marketplaceRoutes from "./marketplace.routes";
import { mintTicket } from "./realtime-ticket";
import recordRoutes from "./records.routes";
import webhookRoutes from "./webhook.routes";

const router = new Hono();

// Public: the platforms sign what they push. Everything after needs a session.
router.route("/", webhookRoutes);
router.use(signedIn, guard);
router.route("/", inboxRoutes);
router.route("/", recordRoutes);
router.route("/", callRoutes);
router.route("/", automationRoutes);
router.route("/", campaignRoutes);
router.route("/", aiRoutes);
router.route("/", marketplaceRoutes);

/** Trades the caller's session for a single-use live-inbox ticket. */
export function realtimeTicket(c: Context) {
  const { id, sessionId, sessionExpiresAt, access, channels, closed } =
    callerOf(c);
  c.header("Cache-Control", "no-store");
  return send(
    c,
    ok(
      mintTicket({
        sessionId,
        userId: id,
        access,
        channels,
        closed,
        sessionExpiresAt: sessionExpiresAt.getTime(),
      })
    )
  );
}

export default router;
