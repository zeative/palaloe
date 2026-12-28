import type { TMcpApps } from "@palaloe/contracts";
import { isReachable } from "$lib/reachable";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { webAddress } from "$pkg/address";
import { prisma } from "$pkg/prisma";

/** The AI apps that were let in, for whoever let them in to look at and shut out. */

/** Everyone's for whoever connects things, and otherwise one's own. */
type TSees = { userId: string; all: boolean };
const whose = ({ userId, all }: TSees) => (all ? {} : { userId });

export async function list(sees: TSees): Promise<Result<TMcpApps>> {
  const rows = await prisma.mcpApp.findMany({
    where: {
      ...whose(sees),
      tokens: { some: { endsAt: { gt: new Date() } } },
    },
    orderBy: [{ usedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
    include: { user: { select: { id: true, fullName: true } } },
  });
  const address = webAddress();
  return ok({
    address,
    isReachable: isReachable(address),
    apps: rows.map(({ id, name, host, level, user, createdAt, usedAt }) => ({
      id,
      name,
      host,
      level: level === "edit" ? "edit" : "view",
      who: { id: user.id, name: user.fullName },
      createdAt: createdAt.toISOString(),
      usedAt: usedAt?.toISOString() ?? null,
    })),
  });
}

/** It is out from this moment. */
export async function remove(id: string, sees: TSees): Promise<Result<null>> {
  const where = { id, ...whose(sees) };
  const row = await prisma.mcpApp.findFirst({ where });
  if (!row) return fail("This is gone already", 404);
  await prisma.mcpApp.deleteMany({ where });
  await Activity.note("mcp_app_removed", { about: row.name });
  return ok(null);
}
