import type {
  crmCreateKnowledgeSchema,
  crmUpdateKnowledgeSchema,
  TCrmKnowledgeFile,
  TCrmKnowledgeFound,
  TCrmKnowledgeRead,
} from "@palaloe/contracts";
import type { z } from "zod";
import { fail, ok, type Result } from "$lib/result";
import * as Ai from "$pkg/ai";
import * as Storage from "$pkg/storage";
import * as Providers from "./ai-providers.service";
import * as AiSettingsRepository from "./ai-settings.repository";
import type { TKnowledgeListQuery } from "./crm.validation";
import * as KnowledgeIndexer from "./knowledge.indexer";
import * as Pages from "./knowledge.pages";
import * as KnowledgeRepository from "./knowledge.repository";

type TCreateInput = Omit<z.output<typeof crmCreateKnowledgeSchema>, "files"> & {
  files?: TCrmKnowledgeFile[];
};
type TUpdateInput = z.output<typeof crmUpdateKnowledgeSchema>;

const NOT_FOUND = () => fail("Knowledge entry not found", 404);

/** Sent to customers later on: only what was uploaded here. */
const strangeFile = (files: TCrmKnowledgeFile[] = []) =>
  files.some(({ url }) => !Storage.isOwnFile(url))
    ? fail("Attach the file again: this one is not in your storage", 422)
    : null;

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
  const strange = strangeFile(data.files);
  if (strange) return strange;
  const page = data.url ? await Pages.look(data.url) : null;
  if (page && !page.ok) return page;
  const doc = await KnowledgeRepository.create({
    type: data.type,
    title: data.title,
    // A document has no question; an FAQ's is required by the schema.
    question: data.type === "FAQ" ? data.question : null,
    content: page?.data.text ?? data.content ?? "",
    ...(page ? { url: page.data.url } : {}),
    files: data.files,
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
  const strange = strangeFile(data.files);
  if (strange) return strange;
  const existing = await KnowledgeRepository.findById(id);
  if (!existing) return NOT_FOUND();
  if (existing.type === "FAQ" && data.question === null) {
    return fail("An FAQ needs its question", 400, [
      { field: "question", message: "Required" },
    ]);
  }

  if (data.url && existing.type === "FAQ") {
    return fail("An FAQ has no page of its own", 400);
  }
  if (existing.url && data.url === undefined && data.content !== undefined) {
    return fail("This is read from its page. Change it there.", 409);
  }
  const page = data.url ? await Pages.look(data.url) : null;
  if (page && !page.ok) return page;

  const content = page?.data.text ?? data.content ?? existing.content;
  const isActive = data.isActive ?? existing.isActive;
  const doc = await KnowledgeRepository.update(id, {
    ...(data.title === undefined ? {} : { title: data.title }),
    ...(data.question === undefined || existing.type !== "FAQ"
      ? {}
      : { question: data.question }),
    ...(data.files ? { files: data.files } : {}),
    ...(data.url === undefined
      ? {}
      : {
          url: data.url,
          readAt: data.url ? new Date() : null,
          readProblem: null,
        }),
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
  const page = await Pages.refresh(id, { isAsked: true });
  if (!page.ok) return page;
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

/** What the AI would be given for a question, and what comes close. */
export async function find(
  question: string
): Promise<Result<TCrmKnowledgeFound>> {
  const { ragTopK, ragMinScore } = await AiSettingsRepository.getConfig();
  const { hits } = await KnowledgeIndexer.search(question, {
    topK: ragTopK,
    // Under this there is nothing to it at all.
    minScore: 0.05,
    withSample: true,
  });
  return ok({
    passages: hits.map((hit) => ({
      ...hit,
      isUsed: hit.score >= ragMinScore,
    })),
  });
}

const READ = `Write out what is on this picture, for the knowledge base a shop answers its customers from.
- Every word, number and price exactly as it is there, in its own language.
- Titles as Markdown headings (##), tables as Markdown tables, lists as lists.
- What is only drawn and matters to a customer (a colour, a size, how something is worn) in one short sentence.
- Nothing that is not on the picture, and no words of your own around it.
If there is nothing to read or tell, answer with nothing.`;

/** A photo of a price list, a scanned page: its words, by the AI's own model. */
export async function read(
  picture: string
): Promise<Result<TCrmKnowledgeRead>> {
  const model = await Providers.resolve(null);
  if (!model) return fail(Providers.NOT_READY, 422);
  try {
    const { content } = await Ai.chat(model.to, {
      model: model.model,
      messages: [{ role: "user", content: READ, images: [picture] }],
      temperature: 0,
      maxTokens: 4000,
      // A small model on a server of one's own takes its time over a page.
      timeoutMs: 240_000,
    });
    const text = (content ?? "").replace(/^```\w*\n|\n```$/g, "").trim();
    return text ? ok({ text }) : fail("There is nothing to read on it", 422);
  } catch (error) {
    const isBlind =
      error instanceof Ai.AiError &&
      [400, 404, 415, 422].includes(error.status) &&
      /image|vision|modalit|multimodal|content type/i.test(error.message);
    return fail(
      isBlind
        ? "This model cannot look at pictures: choose another one in AI settings"
        : Ai.describeError(error),
      422
    );
  }
}
