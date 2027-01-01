import {
  type addDealSchema,
  type changeDealSchema,
  DEALS_PER_STAGE,
  type dealBoardQuerySchema,
  type dealQuerySchema,
  type TContactRef,
  type TCrmOverview,
  type TDeal,
  type TDealBoard,
  type TDealPage,
  type TDealStatus,
  type TDealThen,
  type TDoer,
  type TFieldValues,
  type TWebhookEvent,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import type { Prisma } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import * as Webhooks from "$modules/developers/webhooks.service";
import * as Shapes from "$modules/open/shapes";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import * as Stages from "./deal-stages.service";
import * as Events from "./events.service";
import * as Fields from "./fields.service";
import { isObject } from "./read";
import { isSample } from "./sample-id";
import * as Sight from "./sight";

/** Sales on their way: the board, the list, and moving one along. */

const NOT_FOUND = () => fail("Deal not found", 404);
const PAGE = 50;

export const PERSON = {
  id: true,
  name: true,
  avatarUrl: true,
  category: true,
} satisfies Prisma.CrmContactSelect;

const include = {
  contact: { select: PERSON },
  company: { select: { id: true, name: true } },
  tasks: {
    where: { doneAt: null },
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    take: 1,
    select: { id: true, title: true, dueAt: true, isAllDay: true },
  },
} satisfies Prisma.CrmDealInclude;
type TRow = Prisma.CrmDealGetPayload<{ include: typeof include }>;

const dayOf = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;
const dateOf = (day: string | null | undefined) =>
  day ? new Date(`${day}T00:00:00Z`) : day;

const view = (row: TRow): TDeal => {
  const [next] = row.tasks;
  return {
    id: row.id,
    name: row.name,
    amount: row.amount === null ? null : Number(row.amount),
    status: row.status as TDealStatus,
    stageId: row.stageId,
    stageAt: row.stageAt.toISOString(),
    closeOn: dayOf(row.closeOn),
    closedAt: row.closedAt?.toISOString() ?? null,
    lostReason: row.lostReason,
    contact: row.contact as TContactRef | null,
    company: row.company,
    ownerId: row.ownerId,
    isAutomatic: row.isAutomatic,
    nextTask: next
      ? { ...next, dueAt: next.dueAt?.toISOString() ?? null }
      : null,
    fields: row.fields as TFieldValues,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
};
const then = (deal: TDeal): TDealThen => ({
  id: deal.id,
  name: deal.name,
  amount: deal.amount,
});

function matching({
  search,
  who,
}: z.output<typeof dealBoardQuerySchema>): Prisma.CrmDealWhereInput {
  const like = search
    ? ({ contains: search, mode: "insensitive" } as const)
    : undefined;
  return {
    ...(who ? { ownerId: who } : {}),
    ...(like
      ? {
          OR: [
            { name: like },
            { contact: { name: like } },
            { company: { name: like } },
          ],
        }
      : {}),
  };
}

const sumOf = async (where: Prisma.CrmDealWhereInput) => {
  const { _count, _sum } = await prisma.crmDeal.aggregate({
    where: { AND: [where, Sight.deals()] },
    _count: true,
    _sum: { amount: true },
  });
  return { count: _count, amount: Number(_sum.amount ?? 0) };
};

export async function board(
  query: z.output<typeof dealBoardQuerySchema>
): Promise<Result<TDealBoard>> {
  const stages = await Stages.all();
  const columns = await Promise.all(
    stages.map(async (stage) => {
      const where: Prisma.CrmDealWhereInput = {
        ...matching(query),
        status: "open",
        stageId: stage.id,
      };
      const [sum, deals] = await Promise.all([
        sumOf(where),
        prisma.crmDeal.findMany({
          where: { AND: [where, Sight.deals()] },
          include,
          orderBy: [{ stageAt: "desc" }, { id: "desc" }],
          take: DEALS_PER_STAGE,
        }),
      ]);
      return { ...stage, ...sum, deals: deals.map(view) };
    })
  );
  return ok({ currency: await Stages.currency(), columns });
}

export async function list({
  status,
  stageId,
  contactId,
  companyId,
  before,
  ...query
}: z.output<typeof dealQuerySchema>): Promise<Result<TDealPage>> {
  const where: Prisma.CrmDealWhereInput = {
    ...matching(query),
    status,
    stageId,
    contactId,
    companyId,
  };
  const [sum, rows] = await Promise.all([
    sumOf(where),
    prisma.crmDeal.findMany({
      where: { AND: [where, Sight.deals()] },
      include,
      // The ones that ended by when they did; what is open comes before them.
      orderBy: [
        { closedAt: { sort: "desc", nulls: "first" } },
        { stageAt: "desc" },
        { id: "desc" },
      ],
      take: PAGE + 1,
      ...(before ? { cursor: { id: before }, skip: 1 } : {}),
    }),
  ]);
  const entries = rows.slice(0, PAGE).map(view);
  return ok({
    ...sum,
    entries,
    next: rows.length > PAGE ? (entries.at(-1)?.id ?? null) : null,
  });
}

/** Read apart from writing it: one connection has one question at a time. */
const read = (id: string) =>
  prisma.crmDeal.findUniqueOrThrow({ where: { id }, include });

export async function getById(id: string): Promise<Result<TDeal>> {
  const row = await prisma.crmDeal.findUnique({ where: { id }, include });
  return row ? ok(view(row)) : NOT_FOUND();
}

/** What the dashboard says of them; null before there was one. */
export async function totals(
  before: Date,
  since: Date
): Promise<TCrmOverview["deals"]> {
  const [first, currency, stages, won, wonBefore, lost] = await Promise.all([
    prisma.crmDeal.findFirst({
      where: Sight.deals(),
      select: { id: true },
    }),
    Stages.currency(),
    Stages.all(),
    sumOf({ status: "won", closedAt: { gte: since } }),
    sumOf({ status: "won", closedAt: { gte: before, lt: since } }),
    prisma.crmDeal.count({
      where: {
        AND: [{ status: "lost", closedAt: { gte: since } }, Sight.deals()],
      },
    }),
  ]);
  if (!first) return null;
  return {
    currency,
    won,
    wonBefore: wonBefore.amount,
    lost,
    stages: await Promise.all(
      stages.map(async (stage) => ({
        ...stage,
        ...(await sumOf({ status: "open", stageId: stage.id })),
      }))
    ),
  };
}

/** What is not over yet, of one contact; the newest. */
export const openOf = (contactId: string) =>
  prisma.crmDeal.findFirst({
    where: { contactId, status: "open" },
    orderBy: { createdAt: "desc" },
  });

// --- What follows from it --------------------------------------------------------

export type TDealTurn = "deal-stage" | "deal-won" | "deal-lost";
/** The automations; they make deals too, so they come to us (automation.engine.ts). */
let follow: (deal: TDeal, turn: TDealTurn) => Promise<void> = async () =>
  undefined;
export function whenTurned(run: typeof follow) {
  follow = run;
}
/** Nobody has to wait for it. */
const turned = (deal: TDeal, turn: TDealTurn) =>
  void follow(deal, turn).catch((error) =>
    log.error("The automations did not run", { error })
  );

/** The company's own systems hear of it, whoever's doing it was. */
const tell = (
  event: Extract<TWebhookEvent, `deal.${string}`>,
  id: string,
  doer: TDoer
) => {
  if (isSample(id)) return;
  Webhooks.tell(event, doer, async () => {
    const deal = await Shapes.deal(id);
    if (!deal) return null;
    const contact = deal.contactId && (await Shapes.contact(deal.contactId));
    return { deal, contact: contact || null };
  });
};

/** Someone, a company or a stage in it that was thrown away meanwhile. */
const isGone = (error: unknown) => isObject(error) && error.code === "P2003";
const GONE = () => fail("Something in it was deleted. Load it again.", 409);

type TMaking = {
  /** An automation: what it makes does not set off another one. */
  isQuiet?: boolean;
  doer?: TDoer;
};

export async function add(
  {
    fields,
    closeOn,
    ...data
  }: z.output<typeof addDealSchema> & { externalId?: string | null },
  { isQuiet = false, doer = Events.doerNow() }: TMaking = {}
): Promise<Result<TDeal>> {
  const values = await Fields.filled("deal", {}, fields);
  if (!values.ok) return values;
  const stageId = data.stageId ?? (await Stages.all())[0]?.id;
  if (!stageId) return fail("Add a stage for deals first", 422);
  const contact = data.contactId
    ? await prisma.crmContact.findUnique({
        where: { id: data.contactId },
        select: { companyId: true, ownerId: true },
      })
    : null;
  const id = ulid();
  try {
    await prisma.crmDeal.create({
      data: {
        id,
        ...data,
        stageId,
        closeOn: dateOf(closeOn),
        // Whom they work for, and whoever looks after them already.
        companyId:
          data.companyId === undefined ? contact?.companyId : data.companyId,
        ownerId:
          data.ownerId === undefined
            ? doer.by === "team"
              ? doer.userId
              : contact?.ownerId
            : data.ownerId,
        isAutomatic: doer.by !== "team",
        fields: values.data,
      },
    });
  } catch (error) {
    if (isGone(error)) return GONE();
    throw error;
  }
  const row = await read(id);
  const deal = view(row);
  await Events.happened(
    { contactId: row.contactId, dealId: row.id },
    { event: "deal-added", deal: then(deal) },
    doer
  );
  Events.changed(row);
  tell("deal.created", id, doer);
  if (!isQuiet) turned(deal, "deal-stage");
  return ok(deal);
}

export async function change(
  id: string,
  {
    fields,
    closeOn,
    status,
    lostReason,
    ...data
  }: z.output<typeof changeDealSchema> & { externalId?: string | null },
  { isQuiet = false, doer = Events.doerNow() }: TMaking = {}
): Promise<Result<TDeal>> {
  const before = await prisma.crmDeal.findUnique({ where: { id } });
  if (!before) return NOT_FOUND();
  const values = await Fields.filled("deal", before.fields, fields);
  if (!values.ok) return values;

  // Put at a stage, a deal that was over goes on.
  const next = status ?? (data.stageId ? "open" : before.status);
  const isTurned = next !== before.status;
  const stageId =
    data.stageId ??
    before.stageId ??
    // Its stage was thrown away while it was over.
    (next === "open" ? (await Stages.all())[0]?.id : null) ??
    null;
  const isMoved =
    next === "open" && (stageId !== before.stageId || before.status !== "open");
  const now = new Date();
  try {
    await prisma.crmDeal.update({
      where: { id },
      data: {
        ...data,
        stageId,
        status: next,
        fields: values.data,
        ...(closeOn === undefined ? {} : { closeOn: dateOf(closeOn) }),
        ...(isMoved ? { stageAt: now } : {}),
        ...(isTurned ? { closedAt: next === "open" ? null : now } : {}),
        lostReason:
          next !== "lost"
            ? null
            : lostReason === undefined
              ? before.lostReason
              : lostReason,
      },
    });
  } catch (error) {
    if (isGone(error)) return GONE();
    throw error;
  }
  const row = await read(id);

  const deal = view(row);
  const about = { contactId: row.contactId, dealId: id };
  const at = { deal: then(deal) };
  if (isTurned && next === "won") {
    await Events.happened(about, { event: "deal-won", ...at }, doer);
  } else if (isTurned && next === "lost") {
    await Events.happened(
      about,
      { event: "deal-lost", ...at, reason: deal.lostReason },
      doer
    );
  } else if (isTurned) {
    await Events.happened(about, { event: "deal-reopened", ...at }, doer);
  } else if (isMoved) {
    const stage = (await Stages.all()).find((one) => one.id === stageId);
    await Events.happened(
      about,
      {
        event: "deal-stage",
        ...at,
        to: stage ? { name: stage.name, colour: stage.colour } : null,
      },
      doer
    );
  }
  Events.changed(row);
  if (before.contactId && before.contactId !== row.contactId) {
    Events.changed({ contactId: before.contactId });
  }
  tell(
    !isTurned || next === "open"
      ? "deal.updated"
      : next === "won"
        ? "deal.won"
        : "deal.lost",
    id,
    doer
  );
  if (!isQuiet && isTurned && next !== "open") {
    turned(deal, next === "won" ? "deal-won" : "deal-lost");
  } else if (!isQuiet && isMoved) {
    turned(deal, "deal-stage");
  }
  return ok(deal);
}

export async function remove(id: string): Promise<Result<null>> {
  const row = await prisma.crmDeal.findUnique({ where: { id } });
  if (!row) return NOT_FOUND();
  const deal = (await Webhooks.wants("deal.deleted"))
    ? await Shapes.deal(id)
    : null;
  await prisma.crmDeal.deleteMany({ where: { id } });
  if (deal && !isSample(id)) {
    Webhooks.tell("deal.deleted", Events.doerNow(), async () => ({ deal }));
  }
  await Activity.note("deal_deleted", { about: row.name });
  Events.changed(row);
  return ok(null);
}
