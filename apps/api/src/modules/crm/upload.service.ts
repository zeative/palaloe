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
export function create({ contentType }: TCrmUploadRequest): Result<TCrmUpload> {
  if (!Storage.isStorageConfigured()) {
    return fail("File storage is not set up on the server (S3_*)", 422);
  }
  const media = CRM_UPLOAD_MEDIA[contentType];
  const key = `attachments/${ulid()}.${media.ext}`;
  return ok({
    uploadUrl: Storage.uploadUrl(key),
    url: Storage.publicUrl(key),
    mediaType: media.type,
  });
}
