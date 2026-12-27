import {
  DEFAULT_CURRENCY,
  type dealSettingsSchema,
  STAGES_MAX,
  type stageSchema,
  type TColour,
  type TDealSettings,
  type TDealStage,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import { prisma } from "$pkg/prisma";
import * as AutomationRepository from "./automation.repository";

/** The stages deals go through, and what their amounts are in. */

const NOT_FOUND = () => fail("This is gone already", 404);
const OWN = "own";

export async function all(): Promise<TDealStage[]> {
  const rows = await prisma.crmDealStage.findMany({
    orderBy: { position: "asc" },
  });
  return rows.map(({ id, name, colour }) => ({
    id,
    name,
    colour: colour as TColour,
  }));
}

export const list = async (): Promise<Result<TDealStage[]>> => ok(await all());

export async function add(
  data: z.output<typeof stageSchema>
): Promise<Result<{ id: string }>> {
  const { _max, _count } = await prisma.crmDealStage.aggregate({
    _max: { position: true },
    _count: true,
  });
  if (_count >= STAGES_MAX) {
    return fail(`${STAGES_MAX} stages is the most there can be`, 422);
  }
  const { id } = await prisma.crmDealStage.create({
    data: { id: ulid(), ...data, position: (_max.position ?? -1) + 1 },
  });
  return ok({ id });
}

export async function change(
  id: string,
  data: z.output<typeof stageSchema>
): Promise<Result<null>> {
  const { count } = await prisma.crmDealStage.updateMany({
    where: { id },
    data,
  });
  return count > 0 ? ok(null) : NOT_FOUND();
}

/** One that was added or taken out meanwhile keeps its place at the end. */
export async function order(ids: string[]): Promise<Result<null>> {
  const now = await all();
  const rank = (id: string) =>
    ids.includes(id) ? ids.indexOf(id) : ids.length;
  await prisma.$transaction(
    now
      .toSorted((a, b) => rank(a.id) - rank(b.id))
      .map(({ id }, position) =>
        prisma.crmDealStage.update({ where: { id }, data: { position } })
      )
  );
  return ok(null);
}

/** What is at it goes to the first one that is left. */
export async function remove(id: string): Promise<Result<null>> {
  const stages = await all();
  if (!stages.some((stage) => stage.id === id)) return NOT_FOUND();
  const [first] = stages.filter((stage) => stage.id !== id);
  if (!first) return fail("Deals need one stage at least", 422);
  if (await AutomationRepository.names({ dealStage: id })) {
    return fail("An automation uses it. Change that one first.", 409);
  }
  await prisma.$transaction([
    prisma.crmDeal.updateMany({
      where: { stageId: id, status: "open" },
      data: { stageId: first.id, stageAt: new Date() },
    }),
    prisma.crmDealStage.deleteMany({ where: { id } }),
  ]);
  return ok(null);
}

export async function currency(): Promise<string> {
  const row = await prisma.crmDealSettings.findUnique({ where: { id: OWN } });
  return row?.currency ?? DEFAULT_CURRENCY;
}

export const settings = async (): Promise<Result<TDealSettings>> =>
  ok({ currency: await currency() });

export async function changeSettings(
  data: z.output<typeof dealSettingsSchema>
): Promise<Result<TDealSettings>> {
  await prisma.crmDealSettings.upsert({
    where: { id: OWN },
    create: { id: OWN, ...data },
    update: data,
  });
  return ok(data);
}
