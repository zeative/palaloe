import { S3Client } from "bun";
import { env, isStorageConfigured } from "$pkg/config";

/**
 * Where attachments and template headers live: any S3-compatible bucket.
 *
 * Browsers upload straight to it with a presigned URL. The bucket also needs a
 * public address (S3_PUBLIC_URL), because WhatsApp and Instagram fetch the
 * file themselves when a message carries one.
 */
let client: S3Client | null = null;

function bucket(): S3Client {
  if (!isStorageConfigured()) {
    throw new Error("File storage is not set up — see S3_* in .env.example");
  }
  client ??= new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  });
  return client;
}

/** A URL the browser can PUT one file to, for 15 minutes. */
export const uploadUrl = (key: string): string =>
  bucket().presign(key, { method: "PUT", expiresIn: 15 * 60 });

/** Where the file is served from. */
export const publicUrl = (key: string): string =>
  `${env.S3_PUBLIC_URL?.replace(/\/+$/, "")}/${key}`;

/** A stored file's bytes, unless it is larger than the caller can use. */
export async function read(key: string, maxBytes: number): Promise<Uint8Array> {
  const file = bucket().file(key);
  const { size } = await file.stat();
  if (size > maxBytes) throw new Error("The stored file is too large");
  return file.bytes();
}

export { isStorageConfigured };
