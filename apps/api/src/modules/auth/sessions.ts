import { createHash, randomBytes } from "node:crypto";
import {
  accessOf,
  can,
  isLanguage,
  OWNER,
  type TAccess,
  type TUser,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import { requestContext } from "$pkg/logger";
import { prisma } from "$pkg/prisma";

/**
 * A session is a row, and its token is 32 random bytes. Only the token's
 * SHA-256 is stored, so a copy of the database signs nobody in, and ending a
 * session is deleting its row.
 */

/** A session ends after this long without a request. */
export const SESSION_IDLE_MS = 30 * 24 * 60 * 60_000;
/** How often a session in use is written back. */
const TOUCH_EVERY_MS = 60 * 60_000;

export type Caller = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  roleName: string;
  access: TAccess;
  language: string | null;
  /** The accounts they work in; null for all of them. */
  channels: string[] | null;
  /** What of those is closed to them. */
  closed: string[];
  sessionId: string;
  sessionExpiresAt: Date;
  /** When they last showed who they are. */
  provenAt: Date;
  createdAt: Date;
};

type TChosen = { allChannels: boolean; channelIds: string[] };
type TPlaces = TChosen & {
  role: string;
  teamRole: TChosen & { closed: string[] };
};
type TSessionRow = Omit<Caller, "sessionExpiresAt" | "channels" | "closed"> &
  TPlaces & {
    expiresAt: Date;
    lastSeenAt: Date;
  };

const chosen = ({ allChannels, channelIds }: TChosen) =>
  allChannels ? null : channelIds;
/**
 * The accounts someone works in: those of their role, and of these the ones chosen for
 * them. The owner has them all.
 */
export const channelsOf = (who: TPlaces): string[] | null => {
  if (who.role === OWNER) return null;
  const ofRole = chosen(who.teamRole);
  const own = chosen(who);
  return ofRole && own
    ? own.filter((id) => ofRole.includes(id))
    : (ofRole ?? own);
};
/** What of those is closed to them. */
export const closedOf = ({ role, teamRole }: TPlaces): string[] =>
  role === OWNER ? [] : teamRole.closed;

export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export async function start(userId: string) {
  const { address, userAgent } = requestContext.getStore() ?? {};
  const token = newToken();
  const now = Date.now();
  const expiresAt = new Date(now + SESSION_IDLE_MS);
  await prisma.session.create({
    data: {
      id: ulid(),
      tokenHash: hashToken(token),
      userId,
      userAgent: userAgent?.slice(0, 300),
      address,
      expiresAt,
    },
  });
  // Nothing else clears a session nobody comes back to.
  await prisma.session.deleteMany({
    where: { userId, expiresAt: { lt: new Date(now) } },
  });
  return { token, expiresAt };
}

/** Who a token belongs to, or null when the session is over. */
export async function find(token: string): Promise<Caller | null> {
  // One question to the database, where Prisma would ask two: every request
  // starts here.
  const [session] = await prisma.$queryRaw<TSessionRow[]>`
    SELECT u.id, u."fullName", u.email, u.role, u.language, u."createdAt",
      u."allChannels", u."channelIds", r.name AS "roleName", r.access,
      json_build_object('allChannels', r."allChannels", 'channelIds', r."channelIds",
        'closed', r.closed) AS "teamRole",
      s.id AS "sessionId", s."expiresAt", s."lastSeenAt", s."provenAt"
    FROM "Session" s JOIN "User" u ON u.id = s."userId"
      JOIN "TeamRole" r ON r.id = u.role
    WHERE s."tokenHash" = ${hashToken(token)}`;
  const now = Date.now();
  if (!session || session.expiresAt.getTime() <= now) return null;

  let { expiresAt } = session;
  if (now - session.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
    expiresAt = new Date(now + SESSION_IDLE_MS);
    // updateMany: signing out in another tab may have just deleted the row.
    await prisma.session.updateMany({
      where: { id: session.sessionId },
      data: {
        lastSeenAt: new Date(now),
        expiresAt,
        address: requestContext.getStore()?.address,
      },
    });
  }
  const { id, fullName, email, role, roleName, language } = session;
  return {
    id,
    fullName,
    email,
    role,
    roleName,
    language,
    access: accessOf(role, session.access),
    channels: channelsOf(session),
    closed: closedOf(session),
    createdAt: session.createdAt,
    sessionId: session.sessionId,
    sessionExpiresAt: expiresAt,
    provenAt: session.provenAt,
  };
}

/** They just showed who they are. */
export const prove = (id: string) =>
  prisma.session.updateMany({ where: { id }, data: { provenAt: new Date() } });

/** Everywhere someone is signed in, the latest first. */
export const listOf = (userId: string) =>
  prisma.session.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
  });

/** Ends one of someone's own. */
export const endOne = (userId: string, id: string) =>
  prisma.session.deleteMany({ where: { userId, id } });

export const end = (id: string) => prisma.session.deleteMany({ where: { id } });

/** Signs a person out everywhere, except the session named in `keep`. */
export const endAll = (userId: string, keep?: string) =>
  prisma.session.deleteMany({
    where: { userId, ...(keep ? { id: { not: keep } } : {}) },
  });

/** What of someone's a live inbox goes by. */
export type TSight = {
  access: TAccess;
  channels: string[] | null;
  closed: string[];
};

/**
 * The given sessions that are still live and may still see the inbox, for
 * sockets opened with them, and what they may see now.
 */
export async function stillLive(ids: string[]): Promise<Map<string, TSight>> {
  const rows = await prisma.session.findMany({
    where: { id: { in: ids }, expiresAt: { gt: new Date() } },
    select: {
      id: true,
      user: {
        select: {
          role: true,
          allChannels: true,
          channelIds: true,
          teamRole: true,
        },
      },
    },
  });
  return new Map(
    rows.flatMap(({ id, user }) => {
      const access = accessOf(user.teamRole.id, user.teamRole.access);
      return can(access, "inbox")
        ? [
            [
              id,
              { access, channels: channelsOf(user), closed: closedOf(user) },
            ] as const,
          ]
        : [];
    })
  );
}

/** What `userView` needs of a person. */
export const WITH_ROLE = { teamRole: true } as const;

export const userView = ({
  id,
  fullName,
  email,
  role,
  language,
  createdAt,
  teamRole,
  ...places
}: {
  id: string;
  fullName: string;
  email: string;
  role: string;
  language: string | null;
  createdAt: Date;
  teamRole: { name: string; access: unknown } & TPlaces["teamRole"];
} & TChosen): TUser => ({
  id,
  fullName,
  email,
  role,
  roleName: teamRole.name,
  access: accessOf(role, teamRole.access),
  channels: channelsOf({ role, teamRole, ...places }),
  ownChannels: chosen(places),
  createdAt: createdAt.toISOString(),
  language: isLanguage(language) ? language : null,
});

/** The same of whoever is asking. */
export const callerView = (caller: Caller): TUser =>
  userView({
    ...caller,
    allChannels: caller.channels === null,
    channelIds: caller.channels ?? [],
    teamRole: {
      name: caller.roleName,
      access: caller.access,
      allChannels: true,
      channelIds: [],
      closed: caller.closed,
    },
  });
