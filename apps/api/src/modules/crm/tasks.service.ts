import type {
  addTaskSchema,
  changeTaskSchema,
  TContactRef,
  TDoer,
  TTask,
  TTaskCounts,
  taskCountsQuerySchema,
  taskQuerySchema,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import type { Prisma } from "$generated/prisma/client/client";
import { fail, ok, type Result } from "$lib/result";
import * as Webhooks from "$modules/developers/webhooks.service";
import * as Shapes from "$modules/open/shapes";
import { log } from "$pkg/logger";
import { prisma } from "$pkg/prisma";
import { PERSON } from "./deals.service";
import * as Events from "./events.service";
import { isObject } from "./read";
import * as Realtime from "./realtime";
import { isSample } from "./sample-id";
import * as Sight from "./sight";

/** What someone has to do, and reminding them of it. */

const NOT_FOUND = () => fail("This is gone already", 404);
/** Nobody reads more than this from top to bottom. */
const OPEN_MAX = 500;
const DONE_MAX = 50;

const include = {
  contact: { select: PERSON },
  deal: { select: { id: true, name: true } },
} satisfies Prisma.CrmTaskInclude;

const view = (
  row: Prisma.CrmTaskGetPayload<{ include: typeof include }>
): TTask => ({
  id: row.id,
  title: row.title,
  dueAt: row.dueAt?.toISOString() ?? null,
  isAllDay: row.isAllDay,
  doneAt: row.doneAt?.toISOString() ?? null,
  assignedTo: row.assignedTo,
  contact: row.contact as TContactRef | null,
  deal: row.deal,
  isAutomatic: row.isAutomatic,
  createdAt: row.createdAt.toISOString(),
});

export async function list({
  who,
  contactId,
  dealId,
  done,
}: z.output<typeof taskQuerySchema>): Promise<Result<TTask[]>> {
  const rows = await prisma.crmTask.findMany({
    where: {
      ...(who ? { assignedTo: who } : {}),
      contactId,
      dealId,
      doneAt: done ? { not: null } : null,
      AND: Sight.tasks(),
    },
    include,
    orderBy: done
      ? { doneAt: "desc" }
      : [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    take: done ? DONE_MAX : OPEN_MAX,
  });
  return ok(rows.map(view));
}

/** What is late, and what is still to come today, where whoever asks is. */
export async function counts(
  userId: string,
  { from, to }: z.output<typeof taskCountsQuerySchema>
): Promise<Result<TTaskCounts>> {
  const mine = { assignedTo: userId, doneAt: null };
  const now = new Date();
  // One for some time that day is late once the day is over.
  const late: Prisma.CrmTaskWhereInput = {
    OR: [
      { isAllDay: false, dueAt: { lt: now } },
      { isAllDay: true, dueAt: { lt: new Date(from) } },
    ],
  };
  const [overdue, today] = await Promise.all([
    prisma.crmTask.count({ where: { ...mine, ...late } }),
    prisma.crmTask.count({
      where: {
        ...mine,
        dueAt: { gte: new Date(from), lt: new Date(to) },
        NOT: late,
      },
    }),
  ]);
  return ok({ overdue, today });
}

/** Read apart from writing it: one connection has one question at a time. */
const read = (id: string) =>
  prisma.crmTask.findUniqueOrThrow({ where: { id }, include });

const isGone = (error: unknown) => isObject(error) && error.code === "P2003";
const GONE = () => fail("Something in it was deleted. Load it again.", 409);

/** The company's own systems hear of it. */
const tell = (event: "task.created" | "task.done", id: string, doer: TDoer) =>
  Webhooks.tell(event, doer, async () => {
    const task = isSample(id) ? null : await Shapes.task(id);
    if (!task) return null;
    const contact = task.contactId && (await Shapes.contact(task.contactId));
    return { task, contact: contact || null };
  });

/** A task for a deal is one for whoever the deal is with. */
const contactOf = async (dealId: string | null | undefined) =>
  dealId
    ? (
        await prisma.crmDeal.findUnique({
          where: { id: dealId },
          select: { contactId: true },
        })
      )?.contactId
    : undefined;

export async function add(
  data: z.output<typeof addTaskSchema>,
  doer: TDoer = Events.doerNow()
): Promise<Result<TTask>> {
  const createdBy = doer.by === "team" ? doer.userId : null;
  const id = ulid();
  try {
    await prisma.crmTask.create({
      data: {
        id,
        ...data,
        contactId: data.contactId ?? (await contactOf(data.dealId)),
        assignedTo: data.assignedTo === undefined ? createdBy : data.assignedTo,
        createdBy,
        isAutomatic: doer.by !== "team",
      },
    });
    const row = await read(id);
    Events.changed(row);
    tell("task.created", id, doer);
    return ok(view(row));
  } catch (error) {
    if (isGone(error)) return GONE();
    throw error;
  }
}

/** `userId`: who ticks it off; null when it was one of the company's own systems. */
export async function change(
  id: string,
  { isDone, ...data }: z.output<typeof changeTaskSchema>,
  userId: string | null
): Promise<Result<TTask>> {
  const before = await prisma.crmTask.findUnique({ where: { id } });
  if (!before) return NOT_FOUND();
  try {
    await prisma.crmTask.update({
      where: { id },
      data: {
        ...data,
        ...(isDone === undefined
          ? {}
          : isDone
            ? { doneAt: before.doneAt ?? new Date(), doneBy: userId }
            : { doneAt: null, doneBy: null }),
        // Another time is another reminder.
        ...(data.dueAt === undefined ? {} : { remindedAt: null }),
      },
    });
    const row = await read(id);
    Events.changed(row);
    if (isDone && !before.doneAt) tell("task.done", id, Events.doerNow());
    return ok(view(row));
  } catch (error) {
    if (isGone(error)) return GONE();
    throw error;
  }
}

export async function remove(id: string): Promise<Result<null>> {
  const row = await prisma.crmTask.findUnique({ where: { id } });
  if (!row) return NOT_FOUND();
  await prisma.crmTask.deleteMany({ where: { id } });
  Events.changed(row);
  return ok(null);
}

/** The same thing is still to be done for them: nobody needs it twice. */
export const isWaiting = async (contactId: string, title: string) =>
  (await prisma.crmTask.count({
    where: {
      contactId,
      doneAt: null,
      title: { equals: title, mode: "insensitive" },
    },
  })) > 0;

/** How many the AI and the automations left open for someone. */
export const automaticFor = (contactId: string) =>
  prisma.crmTask.count({
    where: { contactId, doneAt: null, isAutomatic: true },
  });

// --- Reminders ---------------------------------------------------------------------

const EVERY_MS = 20_000;
/** What came due while the server was down is late, not news. */
const FRESH_MS = 60 * 60_000;

/** Tells whoever has it that it is due, once. */
export async function remind(now = new Date()): Promise<number> {
  const rows = await prisma.crmTask.findMany({
    where: { doneAt: null, remindedAt: null, dueAt: { lte: now } },
    include,
    take: 100,
  });
  if (rows.length === 0) return 0;
  await prisma.crmTask.updateMany({
    where: { id: { in: rows.map(({ id }) => id) } },
    data: { remindedAt: now },
  });
  for (const row of rows) {
    if (!row.dueAt || now.getTime() - row.dueAt.getTime() > FRESH_MS) continue;
    const to = row.assignedTo ?? row.createdBy ?? undefined;
    Realtime.tell("task_due", { task: view(row) }, to);
  }
  return rows.length;
}

let timer: ReturnType<typeof setInterval> | null = null;
export function scheduleReminders() {
  timer = setInterval(
    () =>
      void remind().catch((error) =>
        log.error("Nobody was reminded of what is due", { error })
      ),
    EVERY_MS
  );
  timer.unref();
}
export function stopReminders() {
  if (timer) clearInterval(timer);
  timer = null;
}
