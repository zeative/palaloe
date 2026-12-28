import type {
  noteSchema,
  TCrmSnippetAttachment,
  TNote,
} from "@palaloe/contracts";
import type { z } from "zod";
import type { CrmNote } from "$generated/prisma/client/client";
import { nextId } from "$lib/id";
import { fail, ok, type Result } from "$lib/result";
import { prisma } from "$pkg/prisma";
import * as Events from "./events.service";

/** What the team writes down about someone, a company or a deal. */

export type TNoteSubject = "contact" | "company" | "deal";
const KEY = {
  contact: "contactId",
  company: "companyId",
  deal: "dealId",
} as const;
const NOT_FOUND = () => fail("This is gone already", 404);

export const view = (row: CrmNote): TNote => ({
  id: row.id,
  text: row.text,
  files: row.files as TCrmSnippetAttachment[],
  authorId: row.authorId,
  createdAt: row.createdAt.toISOString(),
  editedAt: row.editedAt?.toISOString() ?? null,
});

const isThere = async (subject: TNoteSubject, id: string) =>
  (subject === "contact"
    ? await prisma.crmContact.count({ where: { id } })
    : subject === "company"
      ? await prisma.crmCompany.count({ where: { id } })
      : await prisma.crmDeal.count({ where: { id } })) > 0;

export async function add(
  subject: TNoteSubject,
  id: string,
  data: z.output<typeof noteSchema>,
  /** Null: one of the company's own systems. */
  authorId: string | null
): Promise<Result<TNote>> {
  if (!(await isThere(subject, id))) return NOT_FOUND();
  const about = { [KEY[subject]]: id };
  const row = await prisma.crmNote.create({
    data: { id: nextId(), ...data, authorId, ...about },
  });
  Events.changed(about);
  return ok(view(row));
}

/** Nobody puts words in someone else's mouth. */
export async function change(
  id: string,
  data: z.output<typeof noteSchema>,
  userId: string
): Promise<Result<TNote>> {
  const note = await prisma.crmNote.findUnique({ where: { id } });
  if (!note) return NOT_FOUND();
  if (note.authorId !== userId) {
    return fail("Only who wrote it can change it", 403);
  }
  const row = await prisma.crmNote.update({
    where: { id },
    data: { ...data, editedAt: new Date() },
  });
  Events.changed(row);
  return ok(view(row));
}

export async function remove(
  id: string,
  userId: string,
  isOwner: boolean
): Promise<Result<null>> {
  const note = await prisma.crmNote.findUnique({ where: { id } });
  if (!note) return NOT_FOUND();
  if (note.authorId !== userId && !isOwner) {
    return fail("Only who wrote it can delete it", 403);
  }
  await prisma.crmNote.deleteMany({ where: { id } });
  Events.changed(note);
  return ok(null);
}
