export type TSnippetChannel = "ALL" | "WHATSAPP" | "INSTAGRAM";

export type TSnippetAttachment = {
  url: string;
  type: "image" | "document";
  name: string;
  size: number;
  mimeType?: string | null;
};

export type TSnippet = {
  id: string;
  title: string;
  shortcut: string;
  content: string;
  attachments: TSnippetAttachment[];
  channel: TSnippetChannel;
  createdById: string | null;
  createdBy: { id: string; fullName: string } | null;
  createdAt: string;
  updatedAt: string;
};

export type TGetAllSnippetRequest = {
  search?: string;
  channel?: TSnippetChannel;
  page?: number;
  rows?: number;
};

export type TSaveSnippetRequest = {
  title: string;
  shortcut: string;
  content: string;
  attachments: TSnippetAttachment[];
  channel: TSnippetChannel;
};
