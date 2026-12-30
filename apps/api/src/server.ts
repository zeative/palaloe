import {
  apiPaths,
  apiUrl,
  LANGUAGE_HEADER,
  OPEN_BASE,
} from "@palaloe/contracts";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { may, signedIn } from "$lib/access";
import { refuse, send } from "$lib/http";
import { ok } from "$lib/result";
import { addressOf } from "$lib/throttle";
import activityRoutes from "$modules/activity/routes";
import appearanceRoutes from "$modules/appearance/routes";
import authRoutes from "$modules/auth/routes";
import connectionRoutes from "$modules/connections/routes";
import crmRoutes, { realtimeTicket } from "$modules/crm/crm.routes";
import developerRoutes from "$modules/developers/routes";
import domainRoutes from "$modules/domain/routes";
import mcpRoutes from "$modules/mcp/routes";
import onboardingRoutes from "$modules/onboarding/routes";
import openRoutes from "$modules/open/routes";
import teamRoutes from "$modules/team/routes";
import updateRoutes from "$modules/updates/routes";
import { webAddress } from "$pkg/address";
import { log, requestContext } from "$pkg/logger";
import { prisma } from "$pkg/prisma";

/** Files have a way of their own, so no body needs more than this. */
const MAX_BODY_BYTES = 1024 * 1024;
/** Polled by orchestrators: logging them would drown the rest. */
const QUIET = new Set(["/ping", "/health"]);

/** The HTTP app without a listener: tests call it with `app.request()`. */
export function createApp() {
  const app = new Hono();

  app.use(requestId());
  app.use(async (c, next) => {
    const startedAt = performance.now();
    const context = {
      requestId: c.get("requestId"),
      address: addressOf(c),
      userAgent: c.req.header("user-agent") ?? null,
      language: {
        chosen: c.req.header(LANGUAGE_HEADER) ?? null,
        accepts: c.req.header("accept-language") ?? null,
      },
    };
    await requestContext.run(context, async () => {
      await next();
      if (QUIET.has(c.req.path)) return;
      // The path only: a query string can carry a ticket or a search term.
      log.info("request", {
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        ms: Math.round(performance.now() - startedAt),
      });
    });
  });
  app.use(secureHeaders());
  app.use(
    cors({
      // Looked up each time: the owner can change it while this runs.
      origin: (origin) => {
        const web = webAddress();
        return web && new URL(web).origin === origin ? origin : null;
      },
    })
  );
  const limited = bodyLimit({
    maxSize: MAX_BODY_BYTES,
    onError: (c) => refuse(c, 413, "The request is too large"),
  });
  app.use((c, next) =>
    c.req.method === "PUT" && c.req.path.startsWith(apiUrl.crm.file(""))
      ? next()
      : limited(c, next)
  );

  app.route(apiPaths.auth.base, authRoutes);
  app.route(apiPaths.team.base, teamRoutes);
  app.route(apiPaths.activity.base, activityRoutes);
  app.route(apiPaths.appearance.base, appearanceRoutes);
  app.route(apiPaths.onboarding.base, onboardingRoutes);
  app.route(apiPaths.connections.base, connectionRoutes);
  app.route(apiPaths.domain.base, domainRoutes);
  app.route(apiPaths.updates.base, updateRoutes);
  app.route(apiPaths.crm.base, crmRoutes);
  app.route(apiPaths.developers.base, developerRoutes);
  app.route(apiPaths.mcp.base, mcpRoutes);
  app.route(OPEN_BASE, openRoutes);
  // Issues the live inbox's socket ticket. The WebSocket upgrade on the same
  // path is taken in index.ts, before it gets here.
  app.get(apiPaths.site.realtime, signedIn, may("inbox"), realtimeTicket);

  /** The process is up. */
  app.get("/ping", (c) => send(c, ok("pong")));
  /** It can also reach its database. Point orchestrators here. */
  app.get("/health", async (c) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return send(c, ok({ database: "ok" }));
    } catch {
      return refuse(c, 503, "The database cannot be reached");
    }
  });

  app.notFound((c) => refuse(c, 404, "Not found"));
  app.onError((error, c) => {
    log.error("A request failed", { error });
    return refuse(c, 500, "Something went wrong on our side. Try again.");
  });

  return app;
}
