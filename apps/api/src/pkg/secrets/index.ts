import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  scryptSync,
} from "node:crypto";
import { env } from "$pkg/config";

/**
 * Encryption at rest for the few secrets the API has to keep in the
 * database: the keys pasted in the app, and the marketplaces' OAuth tokens,
 * which are per shop and rotate.
 *
 * AES-256-GCM with a random 96-bit IV per value. The stored form is
 * `<version>:<iv>:<tag>:<ciphertext>`, all base64, so a database dump alone
 * reveals nothing usable. The version says which key locked it:
 *  - v1: SECRETS_KEY (32 random bytes, base64)
 *  - d1: a key made from the database password, so that an install without
 *    SECRETS_KEY can keep a secret too. Setting SECRETS_KEY later is fine:
 *    old values still open, new ones use it.
 * Changing either key means entering again what it locked.
 */

const IV_BYTES = 12;
type TVersion = "v1" | "d1";

export class SecretsNotConfiguredError extends Error {
  constructor() {
    super(
      "SECRETS_KEY is not set — generate one with `openssl rand -base64 32`"
    );
    this.name = "SecretsNotConfiguredError";
  }
}

let derived: Buffer | null | undefined;

/** Slow to compute on purpose, so it is done once. */
function derivedKey(): Buffer | null {
  if (derived !== undefined) return derived;
  const password = URL.canParse(env.DATABASE_URL)
    ? decodeURIComponent(new URL(env.DATABASE_URL).password)
    : "";
  derived = password
    ? scryptSync(password, "palaloe:secrets:d1", 32, {
        N: 2 ** 15,
        maxmem: 2 ** 26,
      })
    : null;
  return derived;
}

/** The key as bytes, or null when unset. Shape is checked by the env schema. */
function key(version: TVersion): Buffer | null {
  if (version === "d1") return derivedKey();
  return env.SECRETS_KEY ? Buffer.from(env.SECRETS_KEY, "base64") : null;
}

/** Whether a secret can be kept at all. */
export const canKeepSecrets = () => key("v1") !== null || key("d1") !== null;

/**
 * A word only this install could come up with, the same every time for the same
 * purpose. Null when there is no key to make it from.
 */
export function derive(purpose: string): string | null {
  const k = key("v1") ?? key("d1");
  return k
    ? createHmac("sha256", k)
        .update(`palaloe:${purpose}`)
        .digest("base64url")
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 32)
    : null;
}

const thisRun = randomBytes(32);
/** Proves that something handed back to us was ours. Ends with a restart if there is no key. */
export const sign = (text: string): string =>
  createHmac("sha256", key("v1") ?? key("d1") ?? thisRun)
    .update(`palaloe:signed:${text}`)
    .digest("base64url");

export function encrypt(plain: string): string {
  const version: TVersion = key("v1") ? "v1" : "d1";
  const k = key(version);
  if (!k) throw new SecretsNotConfiguredError();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    version,
    iv.toString("base64"),
    tag.toString("base64"),
    body.toString("base64"),
  ].join(":");
}

/** Throws on a value that was not written by `encrypt` with the current key. */
export function decrypt(stored: string): string {
  const [version, iv, tag, body] = stored.split(":");
  if (
    (version !== "v1" && version !== "d1") ||
    !iv ||
    !tag ||
    body === undefined
  ) {
    throw new Error("Not an encrypted value");
  }
  const k = key(version);
  if (!k) throw new SecretsNotConfiguredError();
  const decipher = createDecipheriv(
    "aes-256-gcm",
    k,
    Buffer.from(iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(body, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
