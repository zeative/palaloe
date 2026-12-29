import type { TCrmKnowledgeFile } from "@palaloe/contracts";

export type TKnowledgeDocumentResponse = {
  id: string;
  title: string;
  content: string;
  type: "DOCUMENT" | "FAQ";
  question?: string | null;
  isActive: boolean;
  chunkCount: number;
  charLength: number;
  vectorStatus: string;
  files: TCrmKnowledgeFile[];
  /** The page it is read from; when that was, and why it did not work out. */
  url: string | null;
  readAt: string | null;
  readProblem: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TGetAllKnowledgeDocumentRequest = {
  page?: number;
  rows?: number;
  searchFilters?: Record<string, string>;
  filters?: Record<string, string>;
  orderKey?: string;
  orderRule?: "asc" | "desc";
};

export type TCreateKnowledgeDocumentRequest = {
  title: string;
  /** Left out with a `url`: it is read from there. */
  content?: string;
  url?: string;
  type: "DOCUMENT" | "FAQ";
  question?: string;
  files?: TCrmKnowledgeFile[];
  isActive?: boolean;
};

export type TUpdateKnowledgeDocumentRequest = {
  title?: string;
  content?: string;
  /** Null: from now on it is written here. */
  url?: null;
  question?: string;
  files?: TCrmKnowledgeFile[];
  isActive?: boolean;
};
