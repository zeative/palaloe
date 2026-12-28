import {
  can,
  FULL_ACCESS,
  OPEN_BASE,
  type TOpenError,
} from "@palaloe/contracts";
import { type Context, Hono, type MiddlewareHandler } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";
import { fieldErrors } from "$lib/http";
import type { Failure } from "$lib/result";
import { storable } from "$lib/storable";
import { createBucket } from "$lib/throttle";
import * as Files from "$modules/crm/files.service";
import * as Keys from "$modules/developers/keys.service";
import { log, requestContext } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import { ENDPOINTS, type TEndpoint } from "./endpoints";
import * as Once from "./once";
import { openapi } from "./openapi";

/** The open API over HTTP: a key instead of a session, and plain JSON both ways. */

const router = new Hono();

const refuse = (
  c: Context,
  status: number,
  error: string,
  fields: TOpenError["fields"] = []
) =>
  c.json(
    { error, fields } satisfies TOpenError,
    status as ContentfulStatusCode
  );
const refused = (c: Context, { status, message, fields }: Failure) =>
  refuse(c, status, message, fields);
const invalid = (c: Context, error: z.ZodError) => {
  const fields = fieldErrors(error);
  const [first] = fields;
  const at = first && first.field !== "body" ? `${first.field}: ` : "";
  return refuse(
    c,
    400,
    `${at}${first?.message ?? "Check the request"}`,
    fields
  );
};

router.get("/openapi.json", (c) => {
  c.header("Access-Control-Allow-Origin", "*");
  return c.json(openapi() as object);
});

const KEY = "apiKey";
/** This much at once, and as much again every minute. */
const take = createBucket(300, 60_000);

const withKey: MiddlewareHandler = async (c, next) => {
  c.header("Cache-Control", "no-store");
  const [scheme, token] = (c.req.header("authorization") ?? "").split(" ");
  const key =
    scheme?.toLowerCase() === "bearer" && token ? await Keys.find(token) : null;
  if (!key) {
    return refuse(
      c,
      401,
      "Send a key as Authorization: Bearer plk_… You make one under Settings, API"
    );
  }
  const wait = take(key.id);
  if (wait > 0) {
    c.header("Retry-After", String(wait));
    return refuse(c, 429, `Too much at once. Wait ${wait} seconds`);
  }
  c.set(KEY, key);
  const context = requestContext.getStore();
  if (context) context.via = { id: key.id, name: key.name };
  await next();
};
router.use(withKey);

const keyOf = (c: Context) => c.get(KEY) as Keys.TKeyCaller;
const mayNot = (c: Context, needs: TEndpoint["needs"]) => {
  if (!needs) return null;
  const [feature, level] = needs;
  return can({ ...FULL_ACCESS, ...keyOf(c).access }, feature, level)
    ? null
    : refuse(c, 403, `This key may not do that. It needs ${feature}: ${level}`);
};

type TAnswer = { status: number; data: unknown };

async function answer(
  c: Context,
  endpoint: TEndpoint
): Promise<Response | TAnswer> {
  const { query, body, run, tell, makes, answers } = endpoint;
  const asked = query?.safeParse(storable(c.req.query()));
  if (asked && !asked.success) return invalid(c, asked.error);
  let given: unknown;
  if (body) {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return refuse(c, 400, "The body is not valid JSON");
    }
    const read = body.safeParse(storable(raw));
    if (!read.success) return invalid(c, read.error);
    given = read.data;
  }
  const result = await run({
    id: c.req.param("id") ?? "",
    query: asked?.data as never,
    body: given as never,
    key: keyOf(c),
  });
  if (!result.ok) return refused(c, result);
  const told = tell
    ? tell(result.data as never)
    : { data: result.data, isNew: makes === "always" };
  return {
    status: told.isNew ? 201 : 200,
    data: answers ? told.data : { ok: true },
  };
}

for (const endpoint of ENDPOINTS) {
  const path = endpoint.path.replace(/\{(\w+)\}/g, ":$1");
  router.on(endpoint.method, path, async (c) => {
    const no = mayNot(c, endpoint.needs);
    if (no) return no;
    const mark =
      endpoint.method === "post" ? c.req.header("idempotency-key") : undefined;
    const once = mark ? await Once.begin(keyOf(c).id, mark) : null;
    if (once?.isKnown) {
      return once.answer
        ? c.json(once.answer.data as object, once.answer.status as 200)
        : refuse(c, 409, "This is being done already. Ask again in a moment");
    }
    try {
      const said = await answer(c, endpoint);
      if (said instanceof Response) {
        // Nothing came of it, so it may be tried again.
        await once?.forget();
        return said;
      }
      await once?.end(said);
      return c.json(said.data as object, said.status as 200);
    } catch (error) {
      await once?.forget();
      throw error;
    }
  });
}

/** Bytes, and not JSON. */
router.get("/messages/:id/file", async (c) => {
  const no = mayNot(c, ["inbox", "view"]);
  if (no) return no;
  const id = c.req.param("id");
  const message = await prisma.crmMessage.findUnique({
    where: { id },
    select: { mediaUrl: true, mediaId: true },
  });
  // A picture Instagram keeps: it is open to whoever has the address.
  if (message?.mediaUrl?.startsWith("https://") && !message.mediaId) {
    return c.redirect(message.mediaUrl);
  }
  const file = await Files.open(id);
  if (!file.ok) return refused(c, file);
  const { body, mimeType, size, filename } = file.data;
  return new Response(body, {
    headers: {
      "Content-Type": mimeType,
      "Content-Disposition": `attachment${filename ? `; filename*=UTF-8''${encodeURIComponent(filename)}` : ""}`,
      "X-Content-Type-Options": "nosniff",
      ...(size ? { "Content-Length": String(size) } : {}),
    },
  });
});

router.all("*", (c) =>
  refuse(
    c,
    404,
    `There is no ${c.req.method} ${c.req.path}. See ${OPEN_BASE}/openapi.json`
  )
);
router.onError((error, c) => {
  log.error("The open API failed", { error });
  return refuse(c, 500, "Something went wrong on our side. Try again.");
});

export default router;
