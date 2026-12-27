import {
  type TAppearance,
  type TUpdateAppearanceRequest,
  apiUrl,
} from "@palaloe/contracts";
import { request } from "@/utils/api";

export const saveAppearance = (data: TUpdateAppearanceRequest) =>
  request<TAppearance>("put", apiUrl.appearance.root, data);

export const saveLogo = (png: string) =>
  request<TAppearance>("put", apiUrl.appearance.logo, { png });

export const removeLogo = () =>
  request<TAppearance>("delete", apiUrl.appearance.logo);
