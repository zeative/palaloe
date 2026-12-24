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
  isActive?: boolean;
};

export type TUpdateKnowledgeDocumentRequest = {
  title?: string;
  content?: string;
  question?: string;
  isActive?: boolean;
};
