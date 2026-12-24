import type { TRole } from "@palaloe/contracts";
import type { Context, MiddlewareHandler } from "hono";
import * as Sessions from "$modules/auth/sessions";
import { refuse } from "./http";

const CALLER = "caller";

export const callerOf = (c: Context) => c.get(CALLER) as Sessions.Caller;

function bearer(c: Context): string | null {
  const [scheme, token] = (c.req.header("authorization") ?? "").split(" ");
  return scheme?.toLowerCase() === "bearer" && token ? token : null;
}

/**
 * Lets a request through only with a live session. The account is read with
 * the session on every request, so a role change or a removed person takes
 * effect at once.
 */
export const signedIn: MiddlewareHandler = async (c, next) => {
  const token = bearer(c);
  const caller = token ? await Sessions.find(token) : null;
  if (!caller) return refuse(c, 401, "Sign in to continue");
  c.set(CALLER, caller);
  await next();
};

/** After `signedIn`: only these roles. */
export const only =
  (...roles: TRole[]): MiddlewareHandler =>
  async (c, next) => {
    if (!roles.includes(callerOf(c).role)) {
      return refuse(c, 403, "Your role does not allow this");
    }
    await next();
  };
