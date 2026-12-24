import type { TResponse } from "@palaloe/contracts";
import { api, getError } from "@/utils/api";
import type {
  TAiGlobalConfigResponse,
  TUpdateAiGlobalConfigRequest,
  ToolConfigItem,
} from "./types";

export const getAiGlobalConfig = async () => {
  try {
    const response =
      await api.get<TResponse<TAiGlobalConfigResponse>>(`/crm/ai/config`);
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const updateAiGlobalConfig = async (
  data: TUpdateAiGlobalConfigRequest,
) => {
  try {
    const response = await api.put<TResponse<TAiGlobalConfigResponse>>(
      `/crm/ai/config`,
      data,
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};

export const getAiToolDefinitions = async () => {
  try {
    const response =
      await api.get<TResponse<ToolConfigItem[]>>(`/crm/ai/config/tools`);
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};
