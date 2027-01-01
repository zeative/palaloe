import {
  CRM_BULK_MAX,
  type crmBulkContactsSchema,
  type TCrmBulkResult,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import * as Activity from "$modules/activity/service";
import { prisma } from "$pkg/prisma";
import * as ContactRepository from "./contact.repository";
import type { TContactListQuery } from "./crm.validation";
import * as Events from "./events.service";
import { isObject } from "./read";

/**
 * One change to many contacts at once. Each of them has it in their own story, and the
 * company's systems are told of each; the automations stay out of it, or sorting five
 * hundred people would write to five hundred people.
 */

type TBulk = z.output<typeof crmBulkContactsSchema>;
const AT_ONCE = 8;
const TAGS_MAX = 20;

const SELECT = { id: true, stageId: true, tags: true, ownerId: true } as const;
type TRow = {
  id: string;
  stageId: string | null;
  tags: string[];
  ownerId: string | null;
};

/** False when it is so already. */
async function apply(row: TRow, change: TBulk["change"]): Promise<boolean> {
  if ("isDeleted" in change) {
    await ContactRepository.remove(row.id);
    return true;
  }
  if ("ownerId" in change) {
    if (row.ownerId === change.ownerId) return false;
    await ContactRepository.update(row.id, change);
    await Events.happened(
      { contactId: row.id },
      { event: "owner", to: change.ownerId }
    );
    return true;
  }
  const after = {
    stageId: "stageId" in change ? change.stageId : row.stageId,
    tags:
      "addTag" in change
        ? [...new Set([...row.tags, change.addTag])].slice(0, TAGS_MAX)
        : "removeTag" in change
          ? row.tags.filter((tag) => tag !== change.removeTag)
          : row.tags,
  };
  if (after.stageId === row.stageId && after.tags.length === row.tags.length) {
    return false;
  }
  await ContactRepository.update(row.id, after);
  await Events.sorted(row.id, row, after);
  return true;
}

export async function change(
  query: TContactListQuery,
  { ids, count, change: wanted }: TBulk
): Promise<Result<TCrmBulkResult>> {
  if ("stageId" in wanted) {
    const stage = await prisma.crmStage.count({
      where: { id: wanted.stageId },
    });
    if (!stage) return fail("That stage is gone", 409);
  }
  if ("ownerId" in wanted && wanted.ownerId) {
    const owner = await prisma.user.count({ where: { id: wanted.ownerId } });
    if (!owner) return fail("That person is not on the team", 409);
  }
  const rows = await ContactRepository.matching(
    query,
    ids,
    SELECT,
    CRM_BULK_MAX
  );
  if (rows.length > CRM_BULK_MAX) {
    return fail(`At most ${CRM_BULK_MAX} at once. Narrow it down first.`, 422);
  }
  // Someone wrote in meanwhile: nobody chose them.
  if (!ids && rows.length > count) {
    return fail("There are more of them now. Look at the list again.", 409);
  }

  let done = 0;
  const waiting = [...rows];
  const work = async () => {
    for (let row = waiting.shift(); row; row = waiting.shift()) {
      try {
        if (await apply(row, wanted)) done++;
      } catch (error) {
        // Deleted by someone else a moment ago.
        if (!isObject(error) || error.code !== "P2025") throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  if ("isDeleted" in wanted && done > 0) {
    await Activity.note("contacts_deleted", { note: String(done) });
  }
  // Every list that is open asks again, once.
  if (done > 0) Events.changed({});
  return ok({ count: done });
}
