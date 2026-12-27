import type {
  crmCreateKnowledgeSchema,
  crmUpdateKnowledgeSchema,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import type { TKnowledgeListQuery } from "./crm.validation";
import * as KnowledgeIndexer from "./knowledge.indexer";
import * as KnowledgeRepository from "./knowledge.repository";

type TCreateInput = z.output<typeof crmCreateKnowledgeSchema>;
type TUpdateInput = z.output<typeof crmUpdateKnowledgeSchema>;

const NOT_FOUND = () => fail("Knowledge entry not found", 404);

export async function list(
  query: TKnowledgeListQuery
): Promise<Result<unknown>> {
  return ok(await KnowledgeRepository.list(query));
}

export async function getById(id: string): Promise<Result<unknown>> {
  const doc = await KnowledgeRepository.findById(id);
  if (!doc) return NOT_FOUND();
  const { indexedHash: _hash, ...rest } = doc;
  return ok(rest);
}

export async function create(
  data: TCreateInput,
  authorId: string,
  { sample = false } = {}
): Promise<Result<{ id: string }>> {
  const doc = await KnowledgeRepository.create({
    type: data.type,
    title: data.title,
    // A document has no question; an FAQ's is required by the schema.
    question: data.type === "FAQ" ? data.question : null,
    content: data.content,
    isActive: data.isActive,
    createdById: authorId,
    sample,
  });
  if (doc.isActive) KnowledgeIndexer.enqueue(doc.id);
  return ok(doc);
}

export async function update(
  id: string,
  data: TUpdateInput
): Promise<Result<{ id: string }>> {
  const existing = await KnowledgeRepository.findById(id);
  if (!existing) return NOT_FOUND();
  if (existing.type === "FAQ" && data.question === null) {
    return fail("An FAQ needs its question", 400, [
      { field: "question", message: "Required" },
    ]);
  }

  const content = data.content ?? existing.content;
  const isActive = data.isActive ?? existing.isActive;
  const doc = await KnowledgeRepository.update(id, {
    ...(data.title === undefined ? {} : { title: data.title }),
    ...(data.question === undefined || existing.type !== "FAQ"
      ? {}
      : { question: data.question }),
    content,
    charLength: content.length,
    isActive,
    // The indexer decides whether anything embedded changed.
    vectorStatus: isActive ? "PENDING" : "DISABLED",
    indexError: null,
  });
  KnowledgeIndexer.enqueue(id);
  return ok(doc);
}

export async function remove(id: string): Promise<Result<unknown>> {
  if (!(await KnowledgeRepository.findById(id))) return NOT_FOUND();
  await KnowledgeRepository.remove(id);
  KnowledgeIndexer.invalidateIndex();
  return ok({});
}

/** Embeds the entry again from scratch, even if nothing changed. */
export async function reindex(id: string): Promise<Result<unknown>> {
  const existing = await KnowledgeRepository.findById(id);
  if (!existing) return NOT_FOUND();
  if (!existing.isActive) {
    return fail("Switch the entry on before indexing it", 409);
  }
  const doc = await KnowledgeRepository.update(id, {
    vectorStatus: "PENDING",
    indexError: null,
    indexedHash: null,
  });
  KnowledgeIndexer.enqueue(id);
  return ok(doc);
}

export async function reindexAll(): Promise<Result<unknown>> {
  const queued = await KnowledgeRepository.requeueAll();
  for (const id of await KnowledgeRepository.pendingIds(queued)) {
    KnowledgeIndexer.enqueue(id);
  }
  return ok({
    queued,
    message:
      queued === 0
        ? "No active entries to index"
        : `Re-indexing ${queued} ${queued === 1 ? "entry" : "entries"} in the background`,
  });
}
