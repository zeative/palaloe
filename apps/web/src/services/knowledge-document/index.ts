import type { TResponse, TPage } from "@palaloe/contracts";
import { api, getError, getParams } from "@/utils/api";
import type {
  TKnowledgeDocumentResponse,
  TCreateKnowledgeDocumentRequest,
  TGetAllKnowledgeDocumentRequest,
  TUpdateKnowledgeDocumentRequest,
} from "./types";

export const getAllKnowledgeDocument = async (
  data?: TGetAllKnowledgeDocumentRequest,
) => {
  try {
    const response = await api.get<
      TResponse<TPage<TKnowledgeDocumentResponse>>
    >(`/crm/ai/knowledgebase?${getParams(data || {})}`);
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const getKnowledgeDocument = async (id: string) => {
  try {
    const response = await api.get<TResponse<TKnowledgeDocumentResponse>>(
      `/crm/ai/knowledgebase/${id}`,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const createKnowledgeDocument = async (
  data: TCreateKnowledgeDocumentRequest,
) => {
  try {
    const response = await api.post<TResponse<TKnowledgeDocumentResponse>>(
      `/crm/ai/knowledgebase`,
      data,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const updateKnowledgeDocument = async (
  id: string,
  data: TUpdateKnowledgeDocumentRequest,
) => {
  try {
    const response = await api.put<TResponse<TKnowledgeDocumentResponse>>(
      `/crm/ai/knowledgebase/${id}`,
      data,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const deleteKnowledgeDocument = async (id: string) => {
  try {
    const response = await api.delete<TResponse<null>>(
      `/crm/ai/knowledgebase/${id}`,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const reindexKnowledgeDocument = async (id: string) => {
  try {
    const response = await api.post<TResponse<TKnowledgeDocumentResponse>>(
      `/crm/ai/knowledgebase/${id}/reindex`,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const reindexAllKnowledgeDocuments = async () => {
  try {
    const response = await api.post<
      TResponse<{ queued: number; message: string }>
    >(`/crm/ai/knowledgebase/reindex-all`);
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};
