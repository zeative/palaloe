import "dotenv/config";

import * as Sample from "$modules/crm/sample";
import * as Team from "$modules/team/service";
import { prisma } from "$pkg/prisma";

/**
 * The sample shop, for working on Palaloe: `bun run db:demo`. The same one the
 * "Get started" page offers, with an owner to sign in as when there is none.
 */

const EMAIL = "owner@palaloe.test";
const PASSWORD = "palaloe-demo";

async function main() {
  let owner = await prisma.user.findFirst({ where: { role: "OWNER" } });
  const isNewOwner = !owner;
  if (!owner) {
    const added = await Team.create({
      fullName: "Maya Putri",
      email: EMAIL,
      role: "OWNER",
      password: PASSWORD,
    });
    if (!added.ok) throw new Error(added.message);
    owner = await prisma.user.findUniqueOrThrow({
      where: { id: added.data.id },
    });
  }

  const loaded = await Sample.load(owner.id);
  if (!loaded.ok) throw new Error(loaded.message);
  console.log("Added the sample shop.");
  if (isNewOwner) console.log(`Sign in with ${EMAIL} / ${PASSWORD}`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
