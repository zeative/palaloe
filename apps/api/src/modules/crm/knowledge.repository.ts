import type { TCrmKnowledgeFile } from "@palaloe/contracts";
import { ulid } from "ulid";
import type {
  CrmKnowledgeType,
  CrmVectorStatus,
  Prisma,
} from "$generated/prisma/client/client";
import { prisma } from "$pkg/prisma";
import type { TKnowledgeListQuery } from "./crm.validation";
import { sampleId } from "./sample-id";

/** Every column Palaloe shows; never the chunks or their vectors. */
const DOCUMENT_SELECT = {
  id: true,
  type: true,
  title: true,
  question: true,
  content: true,
  isActive: true,
  vectorStatus: true,
  indexError: true,
  chunkCount: true,
  charLength: true,
  files: true,
  url: true,
  readAt: true,
  readProblem: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CrmKnowledgeDocumentSelect;

export async function list(query: TKnowledgeListQuery) {
  const where: Prisma.CrmKnowledgeDocumentWhereInput = {};
  if (query.type) where.type = query.type;
  if (query.vectorStatus) where.vectorStatus = query.vectorStatus;
  if (query.search) {
    where.OR = [
      { title: { contains: query.search, mode: "insensitive" } },
      { question: { contains: query.search, mode: "insensitive" } },
      { content: { contains: query.search, mode: "insensitive" } },
    ];
  }
  const [entries, totalData] = await Promise.all([
    prisma.crmKnowledgeDocument.findMany({
      where,
      select: DOCUMENT_SELECT,
      // The id breaks ties, so a page never repeats or skips a row.
      orderBy: [{ [query.orderKey]: query.orderRule }, { id: "desc" }],
      skip: (query.page - 1) * query.rows,
      take: query.rows,
    }),
    prisma.crmKnowledgeDocument.count({ where }),
  ]);
  return {
    entries,
    totalData,
    totalPage: Math.max(1, Math.ceil(totalData / query.rows)),
  };
}

export async function findById(id: string) {
  return prisma.crmKnowledgeDocument.findUnique({
    where: { id },
    select: { ...DOCUMENT_SELECT, indexedHash: true },
  });
}

export async function create(data: {
  type: CrmKnowledgeType;
  title: string;
  question: string | null;
  content: string;
  files?: TCrmKnowledgeFile[];
  /** The page it was read from just now. */
  url?: string;
  isActive: boolean;
  createdById: string;
  /** Learned from a chat of the sample shop: it leaves with the shop. */
  sample?: boolean;
}) {
  const { sample, ...document } = data;
  return prisma.crmKnowledgeDocument.create({
    data: {
      id: sample ? sampleId() : ulid(),
      ...document,
      ...(data.url ? { readAt: new Date() } : {}),
      charLength: data.content.length,
      vectorStatus: data.isActive ? "PENDING" : "DISABLED",
    },
    select: DOCUMENT_SELECT,
  });
}

export async function update(
  id: string,
  data: Prisma.CrmKnowledgeDocumentUpdateInput
) {
  return prisma.crmKnowledgeDocument.update({
    where: { id },
    data,
    select: DOCUMENT_SELECT,
  });
}

/** Unless it was given another page meanwhile. How many it was: one or none. */
export const updatePage = (
  id: string,
  url: string,
  data: Prisma.CrmKnowledgeDocumentUpdateManyMutationInput
) =>
  prisma.crmKnowledgeDocument
    .updateMany({ where: { id, url }, data })
    .then(({ count }) => count);

/** Pages that were not looked at since, the longest ago first. */
export const stalePages = (before: Date, take: number) =>
  prisma.crmKnowledgeDocument
    .findMany({
      where: {
        url: { not: null },
        isActive: true,
        OR: [{ readAt: null }, { readAt: { lt: before } }],
      },
      orderBy: { readAt: { sort: "asc", nulls: "first" } },
      take,
      select: { id: true },
    })
    .then((rows) => rows.map(({ id }) => id));

/** What it was cut into, with what that means to `embeddingModel`. */
export const chunksOf = (documentId: string, embeddingModel: string) =>
  prisma.crmKnowledgeChunk.findMany({
    where: { documentId, embeddingModel },
    select: { content: true, embedding: true },
  });

/** What may be sent with these, while they are in use. */
export async function filesOf(ids: string[]) {
  const rows = await prisma.crmKnowledgeDocument.findMany({
    where: { id: { in: ids }, isActive: true, NOT: { files: { equals: [] } } },
    select: { id: true, title: true, files: true },
  });
  return ids.flatMap((id) => {
    const row = rows.find((one) => one.id === id);
    return ((row?.files ?? []) as TCrmKnowledgeFile[]).map((file) => ({
      ...file,
      from: row?.title ?? "",
    }));
  });
}

export async function remove(id: string) {
  // Its chunks go with it (onDelete: Cascade).
  return prisma.crmKnowledgeDocument.delete({ where: { id } });
}

export async function setStatus(
  id: string,
  vectorStatus: CrmVectorStatus,
  indexError: string | null = null
) {
  return prisma.crmKnowledgeDocument.updateMany({
    where: { id },
    data: { vectorStatus, indexError },
  });
}

/** Swaps a document's chunks for new ones and marks it indexed, at once. */
export async function replaceChunks(
  id: string,
  input: {
    chunks: { content: string; embedding: number[] }[];
    embeddingModel: string;
    indexedHash: string;
  }
) {
  await prisma.$transaction([
    prisma.crmKnowledgeChunk.deleteMany({ where: { documentId: id } }),
    prisma.crmKnowledgeChunk.createMany({
      data: input.chunks.map((chunk, position) => ({
        id: ulid(),
        documentId: id,
        position,
        content: chunk.content,
        embedding: chunk.embedding,
        embeddingModel: input.embeddingModel,
      })),
    }),
    prisma.crmKnowledgeDocument.update({
      where: { id },
      data: {
        vectorStatus: "INDEXED",
        indexError: null,
        chunkCount: input.chunks.length,
        indexedHash: input.indexedHash,
      },
    }),
  ]);
}

/** A switched-off document keeps no vectors: the AI cannot retrieve it. */
export async function clearChunks(id: string) {
  await prisma.$transaction([
    prisma.crmKnowledgeChunk.deleteMany({ where: { documentId: id } }),
    prisma.crmKnowledgeDocument.update({
      where: { id },
      data: {
        vectorStatus: "DISABLED",
        indexError: null,
        chunkCount: 0,
        indexedHash: null,
      },
    }),
  ]);
}

/** Documents waiting for the indexer, oldest edit first. */
export async function pendingIds(limit: number) {
  const rows = await prisma.crmKnowledgeDocument.findMany({
    where: { vectorStatus: "PENDING" },
    select: { id: true },
    orderBy: { updatedAt: "asc" },
    take: limit,
  });
  return rows.map((row) => row.id);
}

/**
 * Queues every active document again; the hash is cleared so each one is
 * embedded afresh (a changed embedding model, say). Answers how many.
 */
export async function requeueAll() {
  const result = await prisma.crmKnowledgeDocument.updateMany({
    where: { isActive: true },
    data: { vectorStatus: "PENDING", indexError: null, indexedHash: null },
  });
  return result.count;
}

/** Sends the entries that failed back to the indexer. */
export async function retryFailed() {
  const result = await prisma.crmKnowledgeDocument.updateMany({
    where: { vectorStatus: "FAILED", isActive: true },
    data: { vectorStatus: "PENDING", indexError: null },
  });
  return result.count;
}

/** Queues what was read in another way than `embeddingModel` says. */
export async function requeueStale(embeddingModel: string) {
  const result = await prisma.crmKnowledgeDocument.updateMany({
    where: {
      isActive: true,
      vectorStatus: "INDEXED",
      chunks: { none: { embeddingModel } },
    },
    data: { vectorStatus: "PENDING", indexError: null, indexedHash: null },
  });
  return result.count;
}

/**
 * All that is switched on, when it is no more than `most` characters; null when
 * it is.
 */
export async function allActive(most: number) {
  const where = { isActive: true };
  const { _sum } = await prisma.crmKnowledgeDocument.aggregate({
    where,
    _sum: { charLength: true },
  });
  if ((_sum.charLength ?? 0) > most) return null;
  return prisma.crmKnowledgeDocument.findMany({
    where,
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      type: true,
      title: true,
      question: true,
      content: true,
    },
  });
}

/**
 * Every retrievable chunk with its document, for the in-memory index. Also of
 * a document that is waiting to be read again: until then it is found as it
 * was, rather than not at all.
 */
export async function searchableChunks() {
  return prisma.crmKnowledgeChunk.findMany({
    where: { document: { isActive: true } },
    select: {
      id: true,
      documentId: true,
      content: true,
      embedding: true,
      embeddingModel: true,
      document: { select: { type: true, title: true, question: true } },
    },
  });
}
