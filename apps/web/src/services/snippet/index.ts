import { uploadFile } from "@/services/upload";
import type { TResponse, TPage } from "@palaloe/contracts";
import { api, getError } from "@/utils/api";
import type {
  TGetAllSnippetRequest,
  TSaveSnippetRequest,
  TSnippet,
  TSnippetAttachment,
} from "./types";

export const getAllSnippet = async (params: TGetAllSnippetRequest = {}) => {
  try {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.channel) qs.set("channel", params.channel);
    if (params.page) qs.set("page", String(params.page));
    if (params.rows) qs.set("rows", String(params.rows));
    const response = await api.get<TResponse<TPage<TSnippet>>>(
      `/crm/snippets?${qs.toString()}`,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const createSnippet = async (data: TSaveSnippetRequest) => {
  try {
    const response = await api.post<TResponse<TSnippet>>(`/crm/snippets`, data);
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const updateSnippet = async (
  id: string,
  data: Partial<TSaveSnippetRequest>,
) => {
  try {
    const response = await api.put<TResponse<TSnippet>>(
      `/crm/snippets/${id}`,
      data,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const deleteSnippet = async (id: string) => {
  try {
    const response = await api.delete<TResponse<TSnippet>>(
      `/crm/snippets/${id}`,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

/** Snippet files are stored like any attachment. */
export const uploadSnippetFile = async (
  file: File,
): Promise<TSnippetAttachment> => {
  const { url, mediaType } = await uploadFile(file);
  return {
    url,
    type: mediaType === "image" ? "image" : "document",
    name: file.name,
    size: file.size,
    mimeType: file.type || null,
  };
};
