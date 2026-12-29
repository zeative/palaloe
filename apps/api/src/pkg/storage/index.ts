import { timingSafeEqual } from "node:crypto";
import {
  accessSync,
  constants,
  createWriteStream,
  existsSync,
  mkdirSync,
} from "node:fs";
import { rename, unlink } from "node:fs/promises";
import path from "node:path";
import { finished } from "node:stream/promises";
import { apiUrl, OWN_FILE_PATTERN } from "@palaloe/contracts";
import { S3Client } from "bun";
import { apiAddress } from "$pkg/address";
import { env } from "$pkg/config";
import { isOn, keysOf, type TConnectionKeys } from "$pkg/connections";
import { sign } from "$pkg/secrets";

/**
 * Where attachments and template headers live: a folder on this server, or any
 * S3-compatible bucket once one is connected.
 *
 * A file here is known by its path in the API ("/crm/files/attachments/….jpg"),
 * one in a bucket by its public address. Files stay where they were put, so
 * both kinds are read for as long as they are around.
 */
type TKeys = TConnectionKeys["storage"];

const FOLDER = path.resolve(
  env.FILES_DIR ?? path.join(import.meta.dirname, "../../../.files")
);
/** How long someone else's server has to fetch a file it was sent the link of. */
const LINK_SECONDS = 24 * 60 * 60;
const UPLOAD_MS = 15 * 60_000;

const inBucket = () => isOn("storage");

/** Whether the folder can be written to; asked once, as the API starts. */
let hasFolder = false;
try {
  mkdirSync(FOLDER, { recursive: true });
  accessSync(FOLDER, constants.W_OK);
  hasFolder = true;
} catch {
  // Files then need a bucket, which the app says where it matters.
}

export const isStorageConfigured = () => hasFolder || inBucket();

const clientOf = (keys: TKeys) =>
  new S3Client({
    endpoint: keys.endpoint,
    region: keys.region ?? "auto",
    bucket: keys.bucket,
    accessKeyId: keys.accessKeyId,
    secretAccessKey: keys.secretAccessKey,
  });

function keys(): TKeys {
  const own = keysOf("storage");
  if (!own) throw new Error("File storage is not connected");
  return own;
}

const publicAddress = (base: string, key: string) =>
  `${base.replace(/\/+$/, "")}/${key}`;

// --- Putting one there ------------------------------------------------------------

/** What is on its way here: each may be written once, up to its own size. */
const expected = new Map<string, { size: number; until: number }>();

/** Where the browser PUTs one file, within 15 minutes, and its address then. */
export function place(
  key: string,
  size: number
): { uploadUrl: string; url: string } {
  if (inBucket()) {
    return {
      uploadUrl: clientOf(keys()).presign(key, {
        method: "PUT",
        expiresIn: UPLOAD_MS / 1000,
      }),
      url: publicAddress(keys().publicUrl, key),
    };
  }
  const now = Date.now();
  for (const [other, { until }] of expected) {
    if (until < now) expected.delete(other);
  }
  expected.set(key, { size, until: now + UPLOAD_MS });
  const url = apiUrl.crm.file(key);
  return { uploadUrl: url, url };
}

/** Takes the file `place` made room for. False: nobody asked, or it is too big. */
export async function take(
  key: string,
  body: ReadableStream<Uint8Array>
): Promise<boolean> {
  const room = expected.get(key);
  expected.delete(key);
  if (!room || room.until < Date.now()) return false;
  const file = path.join(FOLDER, key);
  mkdirSync(path.dirname(file), { recursive: true });
  // Under another name until all of it is here.
  const half = `${file}.part`;
  const out = createWriteStream(half);
  let written = 0;
  try {
    for await (const piece of body) {
      written += piece.byteLength;
      if (written > room.size) throw new Error("Larger than it said");
      if (!out.write(piece)) {
        await new Promise((resolve) => out.once("drain", resolve));
      }
    }
    out.end();
    await finished(out);
    await rename(half, file);
    return true;
  } catch {
    out.destroy();
    await unlink(half).catch(() => undefined);
    return false;
  }
}

/**
 * Keeps a file someone sent us: on this server where that can be, so it has no
 * public address. Read back with `opened`, by the same key.
 */
export async function keep(key: string, bytes: Uint8Array): Promise<void> {
  if (!hasFolder) {
    await clientOf(keys()).write(key, bytes);
    return;
  }
  await Bun.write(path.join(FOLDER, key), bytes);
}

/** One of ours to send, at an address like those that are uploaded have. */
export async function put(
  key: string,
  bytes: Uint8Array,
  type: string
): Promise<string> {
  if (inBucket()) {
    await clientOf(keys()).write(key, bytes, { type });
    return publicAddress(keys().publicUrl, key);
  }
  if (!hasFolder) throw new Error("There is nowhere to keep files");
  await Bun.write(path.join(FOLDER, key), bytes);
  return apiUrl.crm.file(key);
}

// --- Reading it -------------------------------------------------------------------

/** "/crm/files/attachments/01J….jpg" is a file here; null for anything else. */
const keyOf = (url: string) => OWN_FILE_PATTERN.exec(url)?.[1] ?? null;

/** The file on this server with that key, if there is one. */
export function onDisk(key: string): Bun.BunFile | null {
  const file = path.join(FOLDER, key);
  return OWN_FILE_PATTERN.test(apiUrl.crm.file(key)) && existsSync(file)
    ? Bun.file(file)
    : null;
}

/** A file that was sent to us, wherever `keep` put it; null when it is gone. */
export async function opened(
  key: string
): Promise<{ body: ReadableStream<Uint8Array>; size: number } | null> {
  const here = onDisk(key);
  if (here) return { body: here.stream(), size: here.size };
  if (!inBucket()) return null;
  const file = clientOf(keys()).file(key);
  const size = await file
    .stat()
    .then((stat) => stat.size)
    .catch(() => null);
  return size === null ? null : { body: file.stream(), size };
}

/** Whether an address is one of a file uploaded here. */
export const isOwnFile = (url: string): boolean => {
  if (keyOf(url)) return true;
  const base = keysOf("storage")?.publicUrl.replace(/\/+$/, "");
  return base !== undefined && url.startsWith(`${base}/`);
};

/**
 * The file behind one of our addresses, to pass on ourselves; null when it is
 * in a bucket, where others can fetch it.
 */
export function local(url: string): Bun.BunFile | null {
  const key = keyOf(url);
  if (!key) return null;
  const file = onDisk(key);
  if (!file) throw new Error("The file is no longer on this server");
  return file;
}

/** A stored file's bytes, unless it is larger than the caller can use. */
export async function read(
  url: string,
  maxBytes: number
): Promise<Uint8Array<ArrayBuffer>> {
  if (!isOwnFile(url)) throw new Error("Not a file of ours");
  const here = local(url);
  if (here) {
    if (here.size > maxBytes) throw new Error("The stored file is too large");
    return here.bytes();
  }
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (Number(response.headers.get("content-length")) > maxBytes) {
    throw new Error("The stored file is too large");
  }
  return new Uint8Array(await response.arrayBuffer());
}

const signature = (key: string, until: number) => sign(`file ${key} ${until}`);

/**
 * An address anyone can fetch the file at, for a platform that insists on doing
 * so itself. One on this server is open for a day, to whoever has the link.
 */
export function linkFor(url: string): string {
  const key = keyOf(url);
  if (!key) return url;
  const base = apiAddress();
  if (!base) {
    throw new Error("This server has no public address yet");
  }
  const until = Math.floor(Date.now() / 1000) + LINK_SECONDS;
  return `${base}${apiUrl.crm.fileLink(key)}?until=${until}&sign=${signature(key, until)}`;
}

/** The file such a link is for, while it is open. */
export function behindLink(
  key: string,
  until: string | undefined,
  given: string | undefined
): Bun.BunFile | null {
  const at = Number(until);
  const expected = Buffer.from(signature(key, Number.isFinite(at) ? at : 0));
  const shown = Buffer.from(given ?? "");
  const isSigned =
    shown.length === expected.length && timingSafeEqual(shown, expected);
  if (!isSigned || !(at > Date.now() / 1000)) return null;
  return onDisk(key);
}

/**
 * Whether a bucket does what is asked of it: takes a file, and serves it to
 * anyone. Says which of the two it does not.
 */
export async function check(
  own: TKeys
): Promise<{ ok: true } | { ok: false; at: "write" | "read"; reason: string }> {
  const key = `palaloe-check-${crypto.randomUUID()}.txt`;
  const file = clientOf(own).file(key);
  try {
    await file.write("palaloe", { type: "text/plain" });
  } catch (error) {
    const { code, message } = error as { code?: string; message?: string };
    return {
      ok: false,
      at: "write",
      reason: [code, message].filter(Boolean).join(": ").slice(0, 200),
    };
  }
  try {
    const response = await fetch(publicAddress(own.publicUrl, key), {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      return { ok: false, at: "read", reason: `HTTP ${response.status}` };
    }
    return (await response.text()) === "palaloe"
      ? { ok: true }
      : { ok: false, at: "read", reason: "it served something else" };
  } catch {
    return { ok: false, at: "read", reason: "it could not be reached" };
  } finally {
    await file.delete().catch(() => undefined);
  }
}
