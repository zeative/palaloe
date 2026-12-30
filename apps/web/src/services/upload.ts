import {
  CRM_UPLOAD_MEDIA,
  type TCrmUpload,
  type TCrmUploadMediaType,
  apiUrl,
} from "@palaloe/contracts";
import { t } from "@/i18n";
import { type TApiError, request } from "@/utils/api";
import { mediaSrc } from "@/utils/media-url";

/** For a file input's `accept`. */
export const UPLOAD_TYPES = Object.keys(
  CRM_UPLOAD_MEDIA,
) as TCrmUploadMediaType[];

const failed = (message: string): TApiError => ({ message, errors: [] });

/**
 * Puts a file in storage and answers what to call it by. The API says where it
 * goes: through this app's server to a folder there, or straight to a bucket.
 */
export async function uploadFile(file: File): Promise<TCrmUpload> {
  if (!UPLOAD_TYPES.includes(file.type as TCrmUploadMediaType)) {
    const extension = file.name.includes(".")
      ? `.${file.name.split(".").pop()}`
      : t("These|files of a kind that cannot be sent");
    throw failed(
      t(
        "{kind} files can't be attached. Use an image, MP4, audio, PDF, Word, Excel or text file.",
        { kind: extension },
      ),
    );
  }
  const upload = await request<TCrmUpload>("post", apiUrl.crm.uploads, {
    fileName: file.name,
    contentType: file.type,
    size: file.size,
  });
  const stored = await fetch(mediaSrc(upload.uploadUrl) as string, {
    method: "PUT",
    body: file,
    headers: { "Content-Type": file.type },
  }).catch(() => null);
  if (!stored?.ok)
    throw failed(t("The file could not be uploaded. Try again."));
  return upload;
}
