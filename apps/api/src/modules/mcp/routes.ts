import {
  API_FEATURES,
  apiPaths,
  MCP_FEATURES,
  MCP_PATH,
  mcpAnswerSchema,
  mcpAskSchema,
  type TMcpAccess,
} from "@palaloe/contracts";
import { type Context, Hono, type MiddlewareHandler } from "hono";
import { allows, askProof, callerOf, isProven, signedIn } from "$lib/access";
import { bodyOf, idOf, refuse, send, withBody } from "$lib/http";
import { addressOf, callerKey, createBucket } from "$lib/throttle";
import * as Keys from "$modules/developers/keys.service";
import { webAddress } from "$pkg/address";
import { requestContext } from "$pkg/logger";
import * as Apps from "./apps.service";
import * as Clients from "./clients";
import * as Grants from "./grants";
import { handle } from "./server";

/**
 * Palaloe as an MCP server, and the way in: what an app reads to find where to sign
 * in, the page's questions, and the tokens. The web app passes on what comes to
 * /mcp and /.well-known, so an install needs no other address for it.
 */

const paths = apiPaths.mcp;
const router = new Hono();

/** Where this install is, as whoever asks sees it. */
function originOf(c: Context): string {
  const own = webAddress();
  if (own) return own;
  const first = (name: string) => c.req.header(name)?.split(",")[0]?.trim();
  const host = first("x-forwarded-host") ?? c.req.header("host");
  return `${first("x-forwarded-proto") ?? "http"}://${host ?? "localhost"}`;
}

/** For anyone to read, in a browser too. */
const open: MiddlewareHandler = async (c, next) => {
  c.header("Access-Control-Allow-Origin", "*");
  c.header("Cache-Control", "no-store");
  await next();
};

/** Every app from one place at once, and somebody who only tries. */
const knock = createBucket(60, 60_000);
const unhurried: MiddlewareHandler = async (c, next) => {
  const wait = knock(callerKey(addressOf(c)));
  if (wait > 0) {
    c.header("Retry-After", String(wait));
    return c.json(
      { error: "slow_down", error_description: `Wait ${wait} seconds` },
      429
    );
  }
  await next();
};

// --- What an app reads first ------------------------------------------------------------

router.use(paths.resourceInfo, open);
router.get(paths.resourceInfo, async (c) => {
  const origin = originOf(c);
  return c.json({
    resource: `${origin}${MCP_PATH}`,
    authorization_servers: [origin],
    bearer_methods_supported: ["header"],
  });
});

router.use(paths.serverInfo, open);
router.get(paths.serverInfo, (c) => {
  const origin = originOf(c);
  const at = (path: string) => `${origin}${paths.base}${path}`;
  return c.json({
    issuer: origin,
    authorization_endpoint: `${origin}/connect`,
    token_endpoint: at(paths.token),
    registration_endpoint: at(paths.register),
    revocation_endpoint: at(paths.revoke),
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  });
});

// --- Registering, and tokens --------------------------------------------------------------

router.use(paths.register, open, unhurried);
router.post(paths.register, async (c) => {
  const read = Clients.registerSchema.safeParse(
    await c.req.json().catch(() => null)
  );
  if (!read.success) {
    return c.json(
      {
        error: "invalid_redirect_uri",
        error_description:
          "redirect_uris: one to ten, https or a program on their computer",
      },
      400
    );
  }
  const { id, name, redirects } = Clients.register(read.data);
  return c.json(
    {
      client_id: id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: redirects,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    201
  );
});

const formOf = async (c: Context) =>
  Object.fromEntries(new URLSearchParams(await c.req.text()));

router.use(paths.token, open, unhurried);
router.post(paths.token, async (c) => {
  const given = await Grants.tokens(await formOf(c), originOf(c));
  return c.json(given, "error" in given ? 400 : 200);
});

router.use(paths.revoke, open, unhurried);
router.post(paths.revoke, async (c) => {
  await Grants.revoke((await formOf(c)).token ?? "");
  return c.json({});
});

// --- Whoever is signed in ---------------------------------------------------------------------

/** Each question may have us look something up elsewhere. */
const ask = createBucket(30, 60_000);
const paced: MiddlewareHandler = async (c, next) => {
  const wait = ask(callerOf(c).id);
  if (wait > 0) {
    c.header("Retry-After", String(wait));
    return refuse(c, 429, `Too much at once. Wait ${wait} seconds`);
  }
  await next();
};

router.post(paths.ask, signedIn, paced, withBody(mcpAskSchema), async (c) =>
  send(
    c,
    await Grants.asked(bodyOf(c, mcpAskSchema), originOf(c), callerOf(c).access)
  )
);
router.post(
  paths.answer,
  signedIn,
  paced,
  withBody(mcpAnswerSchema),
  async (c) => {
    const answer = bodyOf(c, mcpAnswerSchema);
    const caller = callerOf(c);
    // To say no, nobody has to show who they are.
    if (answer.level && !isProven(caller)) return askProof(c);
    return send(
      c,
      await Grants.answer(answer, originOf(c), {
        id: caller.id,
        name: caller.fullName,
      })
    );
  }
);

const seesOf = (c: Context) => {
  const { id, access } = callerOf(c);
  return { userId: id, all: allows(access, ["connections"], "edit") };
};
router.get(paths.apps, signedIn, async (c) =>
  send(c, await Apps.list(seesOf(c)))
);
router.delete(paths.appById, signedIn, async (c) =>
  send(c, await Apps.remove(idOf(c), seesOf(c)), "Disconnected")
);

// --- The server itself ---------------------------------------------------------------------------

/** This much at once, and as much again every minute. */
const take = createBucket(300, 60_000);

/** With what an app was given, or with a key somebody made for it. */
async function guestOf(token: string): Promise<Grants.TGuest | null> {
  const guest = await Grants.find(token);
  if (guest) return guest;
  const key = await Keys.find(token);
  if (!key) return null;
  const access = Object.fromEntries(
    MCP_FEATURES.map((feature) => {
      const known = API_FEATURES.find((one) => one === feature);
      return [feature, known ? key.access[known] : "none"];
    })
  ) as TMcpAccess;
  return {
    id: key.id,
    name: key.name,
    user: null,
    access,
    channels: null,
    closed: [],
  };
}

/** A page of somebody else's, in a browser that can reach this server. */
function isStrange(c: Context) {
  const origin = c.req.header("origin");
  if (!origin || !/^https?:/.test(origin)) return false;
  return origin !== new URL(originOf(c)).origin;
}

router.post("/", async (c) => {
  c.header("Cache-Control", "no-store");
  if (isStrange(c)) return refuse(c, 403, "Not from another page");
  const [scheme, token] = (c.req.header("authorization") ?? "").split(" ");
  const guest =
    scheme?.toLowerCase() === "bearer" && token ? await guestOf(token) : null;
  if (!guest) {
    const where = `${originOf(c)}/.well-known/oauth-protected-resource${MCP_PATH}`;
    c.header(
      "WWW-Authenticate",
      `Bearer ${token ? 'error="invalid_token", ' : ""}resource_metadata="${where}"`
    );
    return c.json(
      {
        error: token ? "invalid_token" : "unauthorized",
        error_description: "Sign in, or send an API key as a bearer token",
      },
      401
    );
  }
  const wait = take(guest.id);
  if (wait > 0) {
    c.header("Retry-After", String(wait));
    return refuse(c, 429, `Too much at once. Wait ${wait} seconds`);
  }
  const context = requestContext.getStore();
  if (context) {
    const { user, id, name } = guest;
    if (user) context.who = { id: user.id, name: `${user.name} (${name})` };
    else context.via = { id, name };
    context.channels = guest.channels;
    context.closed = guest.closed;
  }
  const { status, body } = await handle(
    await c.req.text(),
    c.req.raw.headers,
    guest
  );
  return body ? c.json(body, status as 200) : c.body(null, status as 202);
});
/** Nothing is sent by itself, and there is no session to end. */
router.on(["GET", "DELETE"], "/", (c) => {
  c.header("Allow", "POST");
  return refuse(c, 405, "Only POST");
});

export default router;
