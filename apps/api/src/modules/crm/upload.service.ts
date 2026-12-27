import {
  CRM_UPLOAD_MEDIA,
  type TCrmUpload,
  type TCrmUploadRequest,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import { fail, ok, type Result } from "$lib/result";
import * as Storage from "$pkg/storage";

/**
 * Hands out a place to upload one attachment. The key is random and the
 * extension comes from the type, so nothing of the file's own name ends up in
 * its public address.
 */
export function create({
  contentType,
  size,
}: TCrmUploadRequest): Result<TCrmUpload> {
  if (!Storage.isStorageConfigured()) {
    return fail(
      "This server has no folder for files. Connect a bucket under Settings, Connections.",
      422
    );
  }
  const media = CRM_UPLOAD_MEDIA[contentType];
  const key = `attachments/${ulid()}.${media.ext}`;
  return ok({ ...Storage.place(key, size), mediaType: media.type });
}
