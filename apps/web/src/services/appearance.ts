import {
  type TAppearance,
  type TBrandPicture,
  type TUpdateAppearanceRequest,
  apiUrl,
} from "@palaloe/contracts";
import { request } from "@/utils/api";

export const saveAppearance = (data: TUpdateAppearanceRequest) =>
  request<TAppearance>("put", apiUrl.appearance.root, data);

/** `picture` as the browser drew it (utils/picture-file.ts), or null to take it out. */
export const savePicture = (which: TBrandPicture, picture: string | null) =>
  picture
    ? request<TAppearance>("put", apiUrl.appearance.picture(which), {
        picture: picture.slice(picture.indexOf(",") + 1),
      })
    : request<TAppearance>("delete", apiUrl.appearance.picture(which));
