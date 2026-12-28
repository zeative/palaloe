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
  content: string;
  type: "DOCUMENT" | "FAQ";
  question?: string;
  files?: TCrmKnowledgeFile[];
  isActive?: boolean;
};

export type TUpdateKnowledgeDocumentRequest = {
  title?: string;
  content?: string;
  question?: string;
  files?: TCrmKnowledgeFile[];
  isActive?: boolean;
};
