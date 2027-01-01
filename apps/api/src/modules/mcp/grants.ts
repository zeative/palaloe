import { createHash, randomBytes } from "node:crypto";
import {
  accessOf,
  can,
  MCP_FEATURES,
  type mcpAnswerSchema,
  type TAccess,
  type TMcpAccess,
  type TMcpAsk,
  type TMcpAsked,
  type TMcpLevel,
  type TMcpWayBack,
  VIEW_ONLY,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { createTickets } from "$lib/tickets";
import * as Activity from "$modules/activity/service";
import { channelsOf, closedOf } from "$modules/auth/sessions";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import * as Clients from "./clients";

/**
 * Letting an AI app in, the way of OAuth 2.1: whoever is signed in says yes on a page
 * of ours, the app goes back with a code, trades it for a token, and later trades one
 * token for the next. An app works as the person who let it in, and what it may do is
 * looked up each time: a role that changes, or a person who leaves, counts at once.
 */

const ACCESS_MS = 60 * 60_000;
/** An app that was not used for this long has to ask again. */
const REFRESH_MS = 90 * 24 * 60 * 60_000;
/** Two may trade the same token at once, or the answer got lost on the way. */
const GRACE_MS = 60_000;
const CODE_MS = 2 * 60_000;
const APPS_MAX = 50;

const ACCESS = "plo_";
const REFRESH = "plr_";
const hashOf = (token: string) =>
  createHash("sha256").update(token).digest("base64url");

// --- Asking someone -------------------------------------------------------------------

/** What a role has, and never more than what they allowed. */
export const accessWithin = (role: TAccess, most: TMcpLevel): TMcpAccess =>
  Object.fromEntries(
    MCP_FEATURES.map((feature) => {
      const isMore = can(role, feature, "edit") && !VIEW_ONLY.includes(feature);
      return [feature, isMore ? most : can(role, feature) ? "view" : "none"];
    })
  ) as TMcpAccess;

/** With the answer in its address, and who gave it, as RFC 9207 has it. */
function wayBack(
  { redirect_uri: address, state }: TMcpAsk,
  issuer: string,
  said: Record<string, string>
): TMcpWayBack {
  const url = new URL(address);
  for (const [name, value] of Object.entries({
    ...said,
    ...(state === undefined ? {} : { state }),
    iss: issuer,
  })) {
    url.searchParams.set(name, value);
  }
  return { redirect: url.href };
}

/** An address of this install, whatever it ends in. */
const isOurs = (resource: string, issuer: string) =>
  URL.canParse(resource) && new URL(resource).origin === new URL(issuer).origin;

/** Who it is. Only one we know is ever sent anything back. */
async function asking(ask: TMcpAsk, issuer: string) {
  const client = await Clients.find(ask.client_id);
  if (!client) {
    return fail("This app could not say who it is. Try again from there.", 422);
  }
  if (!Clients.isRegistered(client, ask.redirect_uri)) {
    return fail(`${client.name} wants to go back to another address`, 422);
  }
  const refused = (error: string, trouble: string) =>
    ok({
      client,
      no: {
        ...wayBack(ask, issuer, { error, error_description: trouble }),
        trouble,
      },
    });
  if (ask.response_type !== "code") {
    return refused("unsupported_response_type", "Ask for a code");
  }
  if (!ask.code_challenge || ask.code_challenge_method !== "S256") {
    return refused("invalid_request", "PKCE with S256 is needed");
  }
  if (ask.resource && !isOurs(ask.resource, issuer)) {
    return refused("invalid_target", "That is not here");
  }
  return ok({ client, no: null });
}

export async function asked(
  ask: TMcpAsk,
  issuer: string,
  role: TAccess
): Promise<Result<TMcpAsked>> {
  const found = await asking(ask, issuer);
  if (!found.ok) return found;
  const { client, no } = found.data;
  const place = Clients.placeOf(ask.redirect_uri);
  // Whoever is asked goes there by themselves: anyone can register an app that sends
  // people on to a page of theirs.
  if (no) return ok({ ...no, name: client.name, host: place.host });
  return ok({
    name: client.name,
    ...place,
    access: accessWithin(role, "edit"),
  });
}

type TCode = {
  clientId: string;
  name: string;
  redirect: string;
  challenge: string;
  user: { id: string; name: string };
  level: TMcpLevel;
};
const codes = createTickets<TCode>(CODE_MS);

export async function answer(
  { ask, level }: z.output<typeof mcpAnswerSchema>,
  issuer: string,
  user: { id: string; name: string }
): Promise<Result<TMcpWayBack>> {
  const found = await asking(ask, issuer);
  if (!found.ok) return found;
  const { client, no } = found.data;
  if (no) return ok({ redirect: no.redirect });
  if (!level) return ok(wayBack(ask, issuer, { error: "access_denied" }));
  const code = codes.mint({
    clientId: client.id,
    name: client.name,
    redirect: ask.redirect_uri,
    challenge: ask.code_challenge as string,
    user,
    level,
  });
  return ok(wayBack(ask, issuer, { code }));
}

// --- Tokens -----------------------------------------------------------------------------

/** As the standard names what went wrong. */
export type TNoToken = { error: string; error_description: string };
export type TTokens = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
};
const no = (error: string, words: string): TNoToken => ({
  error,
  error_description: words,
});
const GONE = () => no("invalid_grant", "This is over. Connect again.");

async function issue(appId: string): Promise<TTokens> {
  const access = `${ACCESS}${randomBytes(32).toString("base64url")}`;
  const refresh = `${REFRESH}${randomBytes(32).toString("base64url")}`;
  const now = Date.now();
  await prisma.mcpToken.createMany({
    data: [
      {
        hash: hashOf(access),
        appId,
        isRefresh: false,
        endsAt: new Date(now + ACCESS_MS),
      },
      {
        hash: hashOf(refresh),
        appId,
        isRefresh: true,
        endsAt: new Date(now + REFRESH_MS),
      },
    ],
  });
  await prisma.mcpToken.deleteMany({
    where: { appId, endsAt: { lt: new Date(now) } },
  });
  return {
    access_token: access,
    token_type: "Bearer",
    expires_in: ACCESS_MS / 1000,
    refresh_token: refresh,
  };
}

/** Whoever did not come back in time has nothing left to come back with. */
async function makeRoom(userId: string) {
  await prisma.mcpApp.deleteMany({
    where: { tokens: { none: { endsAt: { gt: new Date() } } } },
  });
  const extra = await prisma.mcpApp.findMany({
    where: { userId },
    orderBy: [{ usedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
    skip: APPS_MAX - 1,
    select: { id: true },
  });
  await prisma.mcpApp.deleteMany({
    where: { id: { in: extra.map(({ id }) => id) } },
  });
}

type TForm = Record<string, string | undefined>;

async function trade(form: TForm): Promise<TTokens | TNoToken> {
  const known = codes.redeem(form.code);
  if (!known) return GONE();
  const proof = createHash("sha256")
    .update(form.code_verifier ?? "")
    .digest("base64url");
  if (
    proof !== known.challenge ||
    form.client_id !== known.clientId ||
    (form.redirect_uri !== undefined && form.redirect_uri !== known.redirect)
  ) {
    return no("invalid_grant", "This code was given to another app");
  }
  const { user, name, clientId, level } = known;
  // They may have been taken off the team a moment ago.
  if ((await prisma.user.count({ where: { id: user.id } })) === 0) {
    return GONE();
  }
  await makeRoom(user.id);
  const { host } = Clients.placeOf(known.redirect);
  const app = await prisma.mcpApp.create({
    data: { id: ulid(), userId: user.id, clientId, name, host, level },
  });
  await Activity.note("mcp_app_added", {
    about: name,
    note: host,
    who: user,
  });
  return issue(app.id);
}

async function renew(form: TForm): Promise<TTokens | TNoToken> {
  const hash = hashOf(form.refresh_token ?? "");
  const now = new Date();
  const token = await prisma.mcpToken.findUnique({
    where: { hash },
    include: { app: { select: { clientId: true, name: true } } },
  });
  if (!token?.isRefresh || token.endsAt <= now) return GONE();
  if (form.client_id !== undefined && form.client_id !== token.app.clientId) {
    return GONE();
  }
  if (token.usedAt && now.getTime() - token.usedAt.getTime() > GRACE_MS) {
    // Two have it, and there is no telling which of them is the app.
    log.warn("A token came a second time, so its app is shut out", {
      app: token.app.name,
    });
    await prisma.mcpApp.deleteMany({ where: { id: token.appId } });
    return GONE();
  }
  await prisma.mcpToken.updateMany({
    where: { hash, usedAt: null },
    data: { usedAt: now },
  });
  return issue(token.appId);
}

export async function tokens(
  form: TForm,
  issuer: string
): Promise<TTokens | TNoToken> {
  if (form.resource !== undefined && !isOurs(form.resource, issuer)) {
    return no("invalid_target", "That is not here");
  }
  if (form.grant_type === "authorization_code") return trade(form);
  if (form.grant_type === "refresh_token") return renew(form);
  return no("unsupported_grant_type", "A code or a refresh token");
}

/** The app is done here (RFC 7009). One nobody knows is fine as well. */
export async function revoke(token: string): Promise<void> {
  await prisma.mcpApp.deleteMany({
    where: { tokens: { some: { hash: hashOf(token) } } },
  });
}

// --- Coming in ------------------------------------------------------------------------------

export type TGuest = {
  /** The app, or the key. */
  id: string;
  name: string;
  /** As whom it works; null for a key, which is nobody. */
  user: { id: string; name: string; email: string } | null;
  access: TMcpAccess;
  /** The accounts they work in; null for all of them. */
  channels: string[] | null;
  /** What of those is closed to them. */
  closed: string[];
};

const NOTE_EVERY_MS = 60_000;

export async function find(token: string): Promise<TGuest | null> {
  if (!token.startsWith(ACCESS)) return null;
  const row = await prisma.mcpToken.findUnique({
    where: { hash: hashOf(token) },
    include: {
      app: { include: { user: { include: { teamRole: true } } } },
    },
  });
  if (!row || row.isRefresh || row.endsAt.getTime() <= Date.now()) return null;
  const { app } = row;
  const { user } = app;
  if (Date.now() - (app.usedAt?.getTime() ?? 0) > NOTE_EVERY_MS) {
    prisma.mcpApp
      .updateMany({ where: { id: app.id }, data: { usedAt: new Date() } })
      .catch((error) => log.warn("An app's use was not noted", { error }));
  }
  return {
    id: app.id,
    name: app.name,
    user: { id: user.id, name: user.fullName, email: user.email },
    access: accessWithin(
      accessOf(user.teamRole.id, user.teamRole.access),
      app.level === "edit" ? "edit" : "view"
    ),
    channels: channelsOf(user),
    closed: closedOf(user),
  };
}
