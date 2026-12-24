import type { crmSaveSnippetSchema } from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import type { TSnippetListQuery } from "./crm.validation";
import * as SnippetRepository from "./snippet.repository";

type TSnippetInput = z.output<typeof crmSaveSnippetSchema>;
type TSnippetRow = NonNullable<
  Awaited<ReturnType<typeof SnippetRepository.findById>>
>;

const NOT_FOUND = () => fail("Snippet not found", 404);

const SHORTCUT_TAKEN = (shortcut: string) =>
  fail(`/${shortcut} is already used by another snippet`, 409, [
    { field: "shortcut", message: "Already used" },
  ]);

async function withAuthors(rows: TSnippetRow[]) {
  const names = await SnippetRepository.authorNames([
    ...new Set(rows.map((row) => row.createdById).filter(Boolean)),
  ] as string[]);
  return rows.map((row) => {
    const fullName = row.createdById ? names.get(row.createdById) : undefined;
    return {
      ...row,
      createdBy:
        row.createdById && fullName ? { id: row.createdById, fullName } : null,
    };
  });
}

export async function list(query: TSnippetListQuery): Promise<Result<unknown>> {
  const page = await SnippetRepository.list(query);
  return ok({
    ...page,
    entries: await withAuthors(page.entries),
  });
}

export async function create(
  data: TSnippetInput,
  authorId: string
): Promise<Result<unknown>> {
  if (await SnippetRepository.findByShortcut(data.shortcut)) {
    return SHORTCUT_TAKEN(data.shortcut);
  }
  if (!data.content && data.attachments.length === 0) {
    return fail("Write the reply or attach a file", 400, [
      { field: "content", message: "Required without attachments" },
    ]);
  }
  const row = await SnippetRepository.create({
    ...data,
    createdById: authorId,
  });
  const [snippet] = await withAuthors([row]);
  return ok(snippet);
}

export async function update(
  id: string,
  data: TSnippetInput
): Promise<Result<unknown>> {
  if (!(await SnippetRepository.findById(id))) return NOT_FOUND();
  const owner = await SnippetRepository.findByShortcut(data.shortcut);
  if (owner && owner.id !== id) return SHORTCUT_TAKEN(data.shortcut);
  const row = await SnippetRepository.update(id, data);
  const [snippet] = await withAuthors([row]);
  return ok(snippet);
}

export async function remove(id: string): Promise<Result<unknown>> {
  if (!(await SnippetRepository.findById(id))) return NOT_FOUND();
  await SnippetRepository.remove(id);
  return ok({ id });
}
