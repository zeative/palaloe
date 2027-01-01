import type {
  TCrmPlatform,
  TDoer,
  THappened,
  TShownNative,
  TTimelineEntry,
  TTimelinePage,
} from "@palaloe/contracts";
import { nativeText } from "@palaloe/contracts";
import { Prisma } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import { prisma } from "$pkg/prisma";
import * as Notes from "./notes.service";
import * as Sight from "./sight";

/**
 * Everything that happened with someone, a company or a deal, the newest first. It
 * is put together from where each part is kept: a chat counts as one line a day.
 */

const PAGE = 30;
const LAST_MAX = 200;

/** What of it whoever asks may see. */
export type TSees = { chats: boolean; deals: boolean; tasks: boolean };
type TPart = Promise<TTimelineEntry[]>;

/** The newest of every part; the rest is asked for with `before`. */
async function merged(
  parts: TPart[],
  before: Date | undefined,
  /** The one it begins with. */
  first?: TTimelineEntry
): Promise<TTimelinePage> {
  const all = (await Promise.all(parts)).flat();
  if (first && (!before || new Date(first.at) < before)) all.push(first);
  // Of two at the same moment the later id came later.
  all.sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  let end = Math.min(PAGE, all.length);
  // `before` is a moment: what happened at the same one belongs together.
  while (all[end] && all[end]?.at === all[end - 1]?.at) end++;
  return {
    entries: all.slice(0, end),
    next: end < all.length ? (all[end - 1]?.at ?? null) : null,
  };
}

async function notes(where: Prisma.CrmNoteWhereInput, before?: Date) {
  const rows = await prisma.crmNote.findMany({
    where: { ...where, createdAt: { lt: before } },
    include: { deal: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
    take: PAGE + 1,
  });
  return rows.map(
    ({ deal, ...row }): TTimelineEntry => ({
      id: row.id,
      at: row.createdAt.toISOString(),
      kind: "note",
      note: Notes.view(row),
      deal,
    })
  );
}

/** What the company's own systems are called, of the keys in these. */
async function keyNames(rows: { by: string; userId: string | null }[]) {
  const ids = rows.flatMap(({ by, userId }) =>
    by === "api" && userId ? userId : []
  );
  const keys =
    ids.length > 0
      ? await prisma.apiKey.findMany({ where: { id: { in: ids } } })
      : [];
  return new Map(keys.map(({ id, name }) => [id, name]));
}

async function events(where: Prisma.CrmEventWhereInput, before?: Date) {
  const rows = await prisma.crmEvent.findMany({
    where: { ...where, at: { lt: before } },
    orderBy: { at: "desc" },
    take: PAGE + 1,
  });
  const names = await keyNames(rows);
  return rows.map(
    ({ id, at, by, userId, what }): TTimelineEntry => ({
      id,
      at: at.toISOString(),
      kind: "event",
      doer: (by === "team"
        ? { by, userId }
        : by === "api"
          ? { by, name: names.get(userId ?? "") ?? null }
          : { by }) as TDoer,
      ...(what as THappened),
    })
  );
}

async function tasks(where: Prisma.CrmTaskWhereInput, before?: Date) {
  const rows = await prisma.crmTask.findMany({
    where: { ...where, doneAt: { not: null, lt: before } },
    orderBy: { doneAt: "desc" },
    take: PAGE + 1,
  });
  return rows.map(
    ({ id, title, doneAt, doneBy }): TTimelineEntry => ({
      id,
      at: (doneAt as Date).toISOString(),
      kind: "task",
      title,
      doneBy,
    })
  );
}

type TDay = {
  conversationId: string;
  channelId: string;
  platform: TCrmPlatform;
  day: Date;
  at: Date;
  theirs: number;
  ours: number;
  hasAi: boolean;
  content: string;
  mediaType: string | null;
  native: TShownNative | null;
};
const SAID: Record<string, string> = {
  image: "Photo",
  video: "Video",
  audio: "Voice message",
  document: "File",
  sticker: "Sticker",
};

/** Their chats, a line for each day of one. A day is only cut off at its ends. */
async function chats(contactId: string, before?: Date) {
  const until = before
    ? Prisma.sql`HAVING max(m."createdAt") < ${before}`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<TDay[]>`
    WITH days AS (
      SELECT m."conversationId",
        date_trunc('day', m."createdAt" + interval '7 hours') AS day,
        max(m."createdAt") AS at,
        count(*) FILTER (WHERE m."sender" = 'USER')::int AS theirs,
        count(*) FILTER (WHERE m."sender" <> 'USER')::int AS ours,
        bool_or(m."sender" = 'AI') AS "hasAi",
        (array_agg(m."id" ORDER BY m."createdAt" DESC, m."id" DESC))[1] AS last
      FROM "CrmMessage" m
      JOIN "CrmConversation" c ON c."id" = m."conversationId"
      WHERE c."contactId" = ${contactId} AND NOT m."isDeleted"
        ${Sight.andOfAccounts("c")}
      GROUP BY 1, 2 ${until}
      ORDER BY at DESC LIMIT ${PAGE + 1}
    )
    SELECT days.*, c."channelId", c."platform"::text,
      m."content", m."mediaType", m."native"
    FROM days
    JOIN "CrmConversation" c ON c."id" = days."conversationId"
    JOIN "CrmMessage" m ON m."id" = days.last`;
  return rows.map(
    (row): TTimelineEntry => ({
      id: `${row.conversationId}:${row.day.toISOString().slice(0, 10)}`,
      at: row.at.toISOString(),
      kind: "chat",
      conversationId: row.conversationId,
      channelId: row.channelId,
      platform: row.platform,
      theirs: row.theirs,
      ours: row.ours,
      hasAi: row.hasAi,
      last: (
        row.content.trim() ||
        (row.native ? nativeText(row.native) : SAID[row.mediaType ?? ""]) ||
        "Message"
      ).slice(0, LAST_MAX),
    })
  );
}

async function campaigns(contactId: string, before?: Date) {
  const rows = await prisma.crmBroadcastRecipient.findMany({
    where: {
      contactId,
      sentAt: { not: null, lt: before },
      broadcast: Sight.ofAccounts(),
    },
    include: { broadcast: { select: { name: true, channel: true } } },
    orderBy: { sentAt: "desc" },
    take: PAGE + 1,
  });
  return rows.map(
    ({ id, sentAt, status, broadcastId, broadcast }): TTimelineEntry => ({
      id,
      at: (sentAt as Date).toISOString(),
      kind: "campaign",
      broadcastId,
      name: broadcast.name,
      platform: broadcast.channel.type,
      status,
    })
  );
}

const added = (id: string, at: Date): TTimelineEntry => ({
  id: `added:${id}`,
  at: at.toISOString(),
  kind: "event",
  // Whoever it was, nobody wrote it down.
  doer: { by: "team", userId: null },
  event: "added",
});

export async function ofContact(
  id: string,
  sees: TSees,
  before?: Date
): Promise<Result<TTimelinePage>> {
  const contact = await prisma.crmContact.findUnique({
    where: { id },
    select: { createdAt: true },
  });
  if (!contact) return fail("Contact not found", 404);
  return ok(
    await merged(
      [
        notes(
          sees.deals
            ? { OR: [{ contactId: id }, { deal: { contactId: id } }] }
            : { contactId: id },
          before
        ),
        events(
          { contactId: id, ...(sees.deals ? {} : { dealId: null }) },
          before
        ),
        ...(sees.tasks ? [tasks({ contactId: id }, before)] : []),
        ...(sees.chats ? [chats(id, before), campaigns(id, before)] : []),
      ],
      before,
      added(id, contact.createdAt)
    )
  );
}

export async function ofCompany(
  id: string,
  sees: TSees,
  before?: Date
): Promise<Result<TTimelinePage>> {
  const company = await prisma.crmCompany.findUnique({
    where: { id },
    select: { createdAt: true },
  });
  if (!company) return fail("Company not found", 404);
  return ok(
    await merged(
      [
        notes(
          sees.deals
            ? {
                OR: [
                  { companyId: id },
                  { deal: { AND: [{ companyId: id }, Sight.deals()] } },
                ],
              }
            : { companyId: id },
          before
        ),
        ...(sees.deals
          ? [
              events(
                { deal: { AND: [{ companyId: id }, Sight.deals()] } },
                before
              ),
            ]
          : []),
      ],
      before,
      added(id, company.createdAt)
    )
  );
}

export async function ofDeal(
  id: string,
  sees: TSees,
  before?: Date
): Promise<Result<TTimelinePage>> {
  const deal = await prisma.crmDeal.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!deal) return fail("Deal not found", 404);
  return ok(
    await merged(
      [
        notes({ dealId: id }, before),
        events({ dealId: id }, before),
        ...(sees.tasks ? [tasks({ dealId: id }, before)] : []),
      ],
      before
    )
  );
}
