import type {
  openAddTaskSchema,
  openChangeDealSchema,
  openChangeTaskSchema,
  openDealsQuerySchema,
  openTasksQuerySchema,
  TOpenDeal,
  TOpenList,
  TOpenTask,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import * as Companies from "$modules/crm/companies.service";
import * as Deals from "$modules/crm/deals.service";
import * as Sight from "$modules/crm/sight";
import * as Tasks from "$modules/crm/tasks.service";
import { isUniqueViolation, prisma } from "$pkg/prisma";
import { paged } from "./contacts";
import * as Shapes from "./shapes";
import * as Who from "./who";

/** Deals and tasks, for the company's own systems. */

const NO_DEAL = () => fail("There is no such deal", 404);
const NO_TASK = () => fail("There is no such task", 404);

export async function list({
  externalId,
  contactId,
  status,
  stage,
  updatedSince,
  after,
  limit,
}: z.output<typeof openDealsQuerySchema>): Promise<
  Result<TOpenList<TOpenDeal>>
> {
  const at = stage ? await Who.dealStage(stage) : null;
  if (at && !at.ok) return at;
  const rows = await Shapes.deals({
    where: {
      ...(after ? { id: { gt: after } } : {}),
      externalId,
      contactId,
      status,
      ...(at ? { stageId: at.data } : {}),
      ...(updatedSince ? { updatedAt: { gte: new Date(updatedSince) } } : {}),
    },
    orderBy: { id: "asc" },
    take: limit + 1,
  });
  return ok(paged(rows, limit));
}

export async function get(id: string): Promise<Result<TOpenDeal>> {
  const deal = await Shapes.deal(id);
  return deal ? ok(deal) : NO_DEAL();
}

type TChange = z.output<typeof openChangeDealSchema>;

async function changesOf(input: TChange) {
  const { stage, contact, company, owner, fields, ...rest } = input;
  const stageId = stage ? await Who.dealStage(stage) : ok(undefined);
  if (!stageId.ok) return stageId;
  const who = contact ? await Who.contactOf(contact) : ok(contact as null);
  if (!who.ok) return who;
  const ownerId = owner
    ? await Who.member(owner, "owner")
    : ok(owner as null | undefined);
  if (!ownerId.ok) return ownerId;
  const values = fields ? await Who.fields("deal", fields) : ok(undefined);
  if (!values.ok) return values;
  return ok({
    ...rest,
    stageId: stageId.data,
    contactId: who.data ? who.data.id : (contact as null | undefined),
    ownerId: ownerId.data,
    fields: values.data,
    companyId: company
      ? (await Companies.meet(company)).id
      : (company as null | undefined),
  });
}

export async function change(
  id: string,
  input: TChange
): Promise<Result<TOpenDeal>> {
  const changes = await changesOf(input);
  if (!changes.ok) return changes;
  const taken =
    input.externalId &&
    (await prisma.crmDeal.findUnique({
      where: { externalId: input.externalId },
    }));
  if (taken && taken.id !== id) {
    const message = `${taken.name} already has this externalId`;
    return fail(message, 409, [{ field: "externalId", message }]);
  }
  const saved = await Deals.change(id, changes.data);
  return saved.ok ? get(id) : saved;
}

type TSaved = { deal: TOpenDeal; isNew: boolean };

/** With an externalId that is known, the deal that has it; without, a new one. */
export async function save(input: TChange): Promise<Result<TSaved>> {
  const existing = input.externalId
    ? await prisma.crmDeal.findUnique({
        where: { externalId: input.externalId },
      })
    : null;
  if (existing) {
    if (!(await Sight.reaches("deal", existing.id))) return NO_DEAL();
    const deal = await change(existing.id, input);
    return deal.ok ? ok({ deal: deal.data, isNew: false }) : deal;
  }
  const { name } = input;
  if (!name) {
    const message = input.externalId
      ? `There is no deal with externalId ${input.externalId} yet, and a new one needs a name`
      : "A new deal needs a name";
    return fail(message, 400, [{ field: "name", message }]);
  }
  const changes = await changesOf(input);
  if (!changes.ok) return changes;
  const { status, lostReason, ...data } = changes.data;
  const isOver = status === "won" || status === "lost";
  try {
    // One that is over already never was at a stage for an automation to see.
    const made = await Deals.add({ ...data, name }, { isQuiet: isOver });
    if (!made.ok) return made;
    const { id } = made.data;
    if (isOver) {
      const closed = await Deals.change(id, { status, lostReason });
      if (!closed.ok) return closed;
    }
    const deal = await get(id);
    return deal.ok ? ok({ deal: deal.data, isNew: true }) : deal;
  } catch (error) {
    if (isUniqueViolation(error)) {
      return fail("Someone else is saving it right now. Try again", 409);
    }
    throw error;
  }
}

// --- Tasks --------------------------------------------------------------------------------

export async function listTasks({
  contactId,
  dealId,
  isDone,
  after,
  limit,
}: z.output<typeof openTasksQuerySchema>): Promise<
  Result<TOpenList<TOpenTask>>
> {
  const rows = await Shapes.tasks({
    where: {
      ...(after ? { id: { gt: after } } : {}),
      contactId,
      dealId,
      ...(isDone ? { doneAt: isDone === "true" ? { not: null } : null } : {}),
    },
    orderBy: { id: "asc" },
    take: limit + 1,
  });
  return ok(paged(rows, limit));
}

async function getTask(id: string): Promise<Result<TOpenTask>> {
  const task = await Shapes.task(id);
  return task ? ok(task) : NO_TASK();
}

async function taskChangesOf({
  contact,
  assignedTo,
  ...rest
}: Omit<z.output<typeof openChangeTaskSchema>, "isDone">) {
  const who = contact ? await Who.contactOf(contact) : ok(null);
  if (!who.ok) return who;
  const userId = assignedTo
    ? await Who.member(assignedTo, "assignedTo")
    : ok(assignedTo as null | undefined);
  if (!userId.ok) return userId;
  return ok({
    ...rest,
    contactId: who.data ? who.data.id : (contact as null | undefined),
    assignedTo: userId.data,
  });
}

export async function addTask({
  title,
  ...input
}: z.output<typeof openAddTaskSchema>): Promise<Result<TOpenTask>> {
  const changes = await taskChangesOf(input);
  if (!changes.ok) return changes;
  const made = await Tasks.add({ ...changes.data, title });
  return made.ok ? getTask(made.data.id) : made;
}

export async function changeTask(
  id: string,
  { isDone, ...input }: z.output<typeof openChangeTaskSchema>
): Promise<Result<TOpenTask>> {
  const changes = await taskChangesOf(input);
  if (!changes.ok) return changes;
  const saved = await Tasks.change(id, { ...changes.data, isDone }, null);
  return saved.ok ? getTask(id) : saved;
}
