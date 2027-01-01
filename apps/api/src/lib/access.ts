import {
  can,
  OWNER,
  PROOF_NEEDED,
  type TAccess,
  type TFeature,
  type TLevel,
} from "@palaloe/contracts";
import type { Context, MiddlewareHandler } from "hono";
import * as Sessions from "$modules/auth/sessions";
import { requestContext } from "$pkg/logger";
import { refuse } from "./http";

const CALLER = "caller";

export const callerOf = (c: Context) => c.get(CALLER) as Sessions.Caller;

function bearer(c: Context): string | null {
  const [scheme, token] = (c.req.header("authorization") ?? "").split(" ");
  return scheme?.toLowerCase() === "bearer" && token ? token : null;
}

/**
 * Lets a request through only with a live session. The account and its role are
 * read with the session on every request, so a change to either, or a removed
 * person, takes effect at once.
 */
export const signedIn: MiddlewareHandler = async (c, next) => {
  const token = bearer(c);
  const caller = token ? await Sessions.find(token) : null;
  if (!caller) return refuse(c, 401, "Sign in to continue");
  c.set(CALLER, caller);
  const context = requestContext.getStore();
  if (context) {
    context.who = { id: caller.id, name: caller.fullName };
    context.channels = caller.channels;
    context.closed = caller.closed;
  }
  await next();
};

/** For this long after someone showed who they are, nobody asks again. */
const PROOF_MS = 10 * 60_000;

/** Whether it is still them, or a stranger at a laptop that was left open. */
export const isProven = (caller: Sessions.Caller) =>
  Date.now() - caller.provenAt.getTime() < PROOF_MS;

export const askProof = (c: Context) =>
  refuse(c, PROOF_NEEDED, "Confirm it's you first");

/** After `signedIn`, on what a stranger could keep an account with. */
export const proven: MiddlewareHandler = async (c, next) => {
  if (!isProven(callerOf(c))) return askProof(c);
  await next();
};

const NOT_YOURS = "Your role does not allow this";

/** To read is to see it, and anything else changes it. */
export const levelOf = (method: string): TLevel =>
  method === "GET" || method === "HEAD" ? "view" : "edit";

/** After `signedIn`: whose role has this much of one of these. */
export const allows = (
  access: TAccess,
  features: readonly TFeature[],
  level: TLevel
) => features.some((feature) => can(access, feature, level));

/** The same as a step on a route. Without a level, by what is asked. */
export const may =
  (feature: TFeature, level?: TLevel): MiddlewareHandler =>
  async (c, next) => {
    const needed = level ?? levelOf(c.req.method);
    if (!allows(callerOf(c).access, [feature], needed)) {
      return refuse(c, 403, NOT_YOURS);
    }
    await next();
  };

export const refuseRole = (c: Context) => refuse(c, 403, NOT_YOURS);

/** What only the owner decides: who may do what. */
export const ownerOnly: MiddlewareHandler = async (c, next) => {
  if (callerOf(c).role !== OWNER) return refuseRole(c);
  await next();
};
