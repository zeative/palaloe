import type {
  TAutomationAction,
  TAutomationCondition,
  TAutomationTrigger,
  TPost,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { CrmAutomation, Prisma } from "$generated/prisma/client/client";
import { prisma } from "$pkg/prisma";

/** What happens by itself, as it is stored. Its JSON was checked on the way in. */

export type TStored = Omit<
  CrmAutomation,
  "conditions" | "actions" | "posts"
> & {
  trigger: TAutomationTrigger;
  conditions: TAutomationCondition[];
  actions: TAutomationAction[];
  posts: TPost[];
};
const read = (row: CrmAutomation) => row as unknown as TStored;

export async function list(): Promise<TStored[]> {
  const rows = await prisma.crmAutomation.findMany({
    orderBy: { createdAt: "desc" },
  });
  return rows.map(read);
}

/** The newest first, so of two alike the latest wins. */
export async function activeFor(
  triggers: TAutomationTrigger[]
): Promise<TStored[]> {
  const rows = await prisma.crmAutomation.findMany({
    where: { isActive: true, trigger: { in: triggers } },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(read);
}

export async function findById(id: string): Promise<TStored | null> {
  const row = await prisma.crmAutomation.findUnique({ where: { id } });
  return row && read(row);
}

type TData = Pick<TStored, "trigger" | "conditions" | "actions" | "posts">;

export async function save(data: TData, id?: string): Promise<TStored> {
  const row = {
    trigger: data.trigger,
    conditions: data.conditions,
    actions: data.actions,
    posts: data.posts,
    problem: null,
  };
  return read(
    id
      ? await prisma.crmAutomation.update({ where: { id }, data: row })
      : await prisma.crmAutomation.create({ data: { ...row, id: ulid() } })
  );
}

export async function update(
  id: string,
  data: Prisma.CrmAutomationUpdateManyMutationInput
) {
  const { count } = await prisma.crmAutomation.updateMany({
    where: { id },
    data,
  });
  return count > 0;
}

export async function remove(id: string) {
  const { count } = await prisma.crmAutomation.deleteMany({ where: { id } });
  return count > 0;
}

/** Whether one of them names a stage, a tag, a person or a stage of the deals. */
export async function names(what: {
  stage?: string;
  tag?: string;
  user?: string;
  dealStage?: string;
}): Promise<boolean> {
  return (await list()).some(
    ({ conditions, actions }) =>
      conditions.some(
        (one) =>
          (one.field === "stage" &&
            what.stage !== undefined &&
            one.values.includes(what.stage)) ||
          (one.field === "tag" &&
            what.tag !== undefined &&
            one.values.includes(what.tag)) ||
          (one.field === "deal-stage" &&
            what.dealStage !== undefined &&
            one.values.includes(what.dealStage))
      ) ||
      actions.some(
        (one) =>
          (one.type === "stage" && one.stageId === what.stage) ||
          ((one.type === "tag" || one.type === "untag") &&
            what.tag !== undefined &&
            one.tags.includes(what.tag)) ||
          (one.type === "assign" && one.userId === what.user) ||
          (one.type === "task" &&
            what.user !== undefined &&
            one.userId === what.user) ||
          (one.type === "deal" && one.stageId === what.dealStage)
      )
  );
}

export async function renameTag(
  before: string,
  name: string,
  tx: Prisma.TransactionClient
) {
  const swap = (tags: string[]) => [
    ...new Set(tags.map((tag) => (tag === before ? name : tag))),
  ];
  for (const row of (await tx.crmAutomation.findMany()).map(read)) {
    await tx.crmAutomation.update({
      where: { id: row.id },
      data: {
        conditions: row.conditions.map((one) =>
          one.field === "tag" ? { ...one, values: swap(one.values) } : one
        ),
        actions: row.actions.map((one) =>
          one.type === "tag" || one.type === "untag"
            ? { ...one, tags: swap(one.tags) }
            : one
        ),
      },
    });
  }
}

/** Marks it as having written to someone now; false: it did so since `after`. */
export async function claimRun(
  automationId: string,
  contactId: string,
  after: Date
): Promise<boolean> {
  const at = new Date();
  const count = await prisma.$executeRaw`
    INSERT INTO "CrmAutomationRun" ("automationId", "contactId", "at")
    VALUES (${automationId}, ${contactId}, ${at})
    ON CONFLICT ("automationId", "contactId") DO UPDATE SET "at" = ${at}
    WHERE "CrmAutomationRun"."at" < ${after}`;
  return count > 0;
}
