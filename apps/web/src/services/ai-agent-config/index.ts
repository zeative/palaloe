import type { TResponse, TPage } from "@palaloe/contracts";
import { api, getError, getParams } from "@/utils/api";
import type {
  TAiAgentConfigResponse,
  TCreateAiAgentConfigRequest,
  TGetAllAiAgentConfigRequest,
  TUpdateAiAgentConfigRequest,
} from "./types";

export const getAllAiAgentConfig = async (
  data: TGetAllAiAgentConfigRequest,
) => {
  try {
    const response = await api.get<TResponse<TPage<TAiAgentConfigResponse>>>(
      `/crm/ai/agents?${getParams(data)}`,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const getAiAgentConfig = async (id: string) => {
  try {
    const response = await api.get<TResponse<TAiAgentConfigResponse>>(
      `/crm/ai/agents/${id}`,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const createAiAgentConfig = async (
  data: TCreateAiAgentConfigRequest,
) => {
  try {
    const response = await api.post<TResponse<TAiAgentConfigResponse>>(
      `/crm/ai/agents`,
      data,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const updateAiAgentConfig = async (
  id: string,
  data: TUpdateAiAgentConfigRequest,
) => {
  try {
    const response = await api.put<TResponse<TAiAgentConfigResponse>>(
      `/crm/ai/agents/${id}`,
      data,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const deleteAiAgentConfig = async (id: string) => {
  try {
    const response = await api.delete<TResponse<null>>(`/crm/ai/agents/${id}`);
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};
