import type {
  stageSchema,
  TColour,
  TLabels,
  TStage,
  TTag,
  tagSchema,
} from "@palaloe/contracts";
import { STAGES_MAX } from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { prisma } from "$pkg/prisma";
import * as AutomationRepository from "./automation.repository";
import { isUniqueViolation } from "./webhook.service";

/** The stages and tags the team sorts its contacts by. */

const NOT_FOUND = () => fail("This is gone already", 404);
const IN_USE = () => fail("An automation uses it. Change that one first.", 409);

/** People only: a group is a chat, not someone on the way to buying. */
const PEOPLE = { isGroup: false };

/** Where someone new starts; null once every stage was thrown away. */
export async function firstStage(): Promise<string | null> {
  const first = await prisma.crmStage.findFirst({
    orderBy: { position: "asc" },
    select: { id: true },
  });
  return first?.id ?? null;
}

const allStages = () =>
  prisma.crmStage.findMany({
    orderBy: { position: "asc" },
    include: { _count: { select: { contacts: { where: PEOPLE } } } },
  });

const stageView = ({
  id,
  name,
  colour,
  _count,
}: Awaited<ReturnType<typeof allStages>>[number]): TStage => ({
  id,
  name,
  colour: colour as TColour,
  contacts: _count.contacts,
});

export async function list(): Promise<Result<TLabels>> {
  const [stages, kept, used] = await Promise.all([
    allStages(),
    prisma.crmTag.findMany(),
    prisma.$queryRaw<{ name: string; contacts: number }[]>`
      SELECT tag AS name, count(*)::int AS contacts
      FROM "CrmContact", unnest("tags") AS tag
      WHERE NOT "isGroup" GROUP BY tag`,
  ]);
  const tags = new Map<string, TTag>(
    kept.map(({ name, colour }) => [
      name,
      { name, colour: colour as TColour | null, contacts: 0 },
    ])
  );
  for (const { name, contacts } of used) {
    tags.set(name, { name, colour: tags.get(name)?.colour ?? null, contacts });
  }
  return ok({
    stages: stages.map(stageView),
    tags: [...tags.values()].sort((a, b) => a.name.localeCompare(b.name)),
  });
}

// --- Stages -------------------------------------------------------------------

export async function addStage(
  data: z.output<typeof stageSchema>
): Promise<Result<{ id: string }>> {
  const last = await prisma.crmStage.aggregate({
    _max: { position: true },
    _count: true,
  });
  if (last._count >= STAGES_MAX) {
    return fail(`${STAGES_MAX} stages is the most there can be`, 422);
  }
  const { id } = await prisma.crmStage.create({
    data: { id: ulid(), ...data, position: (last._max.position ?? -1) + 1 },
  });
  return ok({ id });
}

export async function changeStage(
  id: string,
  data: z.output<typeof stageSchema>
): Promise<Result<null>> {
  const { count } = await prisma.crmStage.updateMany({ where: { id }, data });
  return count > 0 ? ok(null) : NOT_FOUND();
}

/** One that was added or taken out meanwhile keeps its place at the end. */
export async function orderStages(ids: string[]): Promise<Result<null>> {
  const now = await prisma.crmStage.findMany({ orderBy: { position: "asc" } });
  const rank = (id: string) =>
    ids.includes(id) ? ids.indexOf(id) : ids.length;
  const next = now.toSorted((a, b) => rank(a.id) - rank(b.id));
  await prisma.$transaction(
    next.map(({ id }, position) =>
      prisma.crmStage.update({ where: { id }, data: { position } })
    )
  );
  return ok(null);
}

/** Whoever is at it is at none. */
export async function removeStage(id: string): Promise<Result<null>> {
  if (await AutomationRepository.names({ stage: id })) return IN_USE();
  const { count } = await prisma.crmStage.deleteMany({ where: { id } });
  return count > 0 ? ok(null) : NOT_FOUND();
}

// --- Tags ---------------------------------------------------------------------

export async function addTag(
  data: z.output<typeof tagSchema>
): Promise<Result<null>> {
  try {
    await prisma.crmTag.create({ data });
  } catch (error) {
    if (isUniqueViolation(error)) return fail("There is one already", 409);
    throw error;
  }
  return ok(null);
}

/** Its colour, and its name wherever it is. Given another's name, they are one. */
export async function changeTag(
  before: string,
  { name, colour }: z.output<typeof tagSchema>
): Promise<Result<null>> {
  await prisma.$transaction(async (tx) => {
    await tx.crmTag.upsert({
      where: { name },
      create: { name, colour },
      update: { colour },
    });
    if (name === before) return;
    await tx.crmTag.deleteMany({ where: { name: before } });
    await tx.$executeRaw`
      UPDATE "CrmContact" SET "tags" = CASE WHEN ${name} = ANY("tags")
        THEN array_remove("tags", ${before})
        ELSE array_replace("tags", ${before}, ${name}) END
      WHERE "tags" @> ARRAY[${before}]::text[]`;
    await AutomationRepository.renameTag(before, name, tx);
  });
  return ok(null);
}

export async function removeTag(name: string): Promise<Result<null>> {
  if (await AutomationRepository.names({ tag: name })) return IN_USE();
  await prisma.$transaction([
    prisma.crmTag.deleteMany({ where: { name } }),
    prisma.$executeRaw`
      UPDATE "CrmContact" SET "tags" = array_remove("tags", ${name})
      WHERE "tags" @> ARRAY[${name}]::text[]`,
  ]);
  return ok(null);
}
