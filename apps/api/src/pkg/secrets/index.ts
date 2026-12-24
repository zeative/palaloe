import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "$pkg/config";

/**
 * Encryption at rest for the few secrets the API has to keep in the
 * database: marketplace OAuth tokens, which are per shop and rotate, so they
 * cannot live in the environment like the Meta tokens do.
 *
 * AES-256-GCM with a random 96-bit IV per value, keyed by SECRETS_KEY
 * (32 random bytes, base64). The stored form is `v1:<iv>:<tag>:<ciphertext>`,
 * all base64, so a database dump alone reveals nothing usable. Rotating the
 * key means reconnecting the shops: old values no longer decrypt.
 */

const VERSION = "v1";
const IV_BYTES = 12;

export class SecretsNotConfiguredError extends Error {
  constructor() {
    super(
      "SECRETS_KEY is not set — generate one with `openssl rand -base64 32`"
    );
    this.name = "SecretsNotConfiguredError";
  }
}

/** The key as bytes, or null when unset. Shape is checked by the env schema. */
function key(): Buffer | null {
  if (!env.SECRETS_KEY) return null;
  return Buffer.from(env.SECRETS_KEY, "base64");
}

export const isSecretsConfigured = () => key() !== null;

export function encrypt(plain: string): string {
  const k = key();
  if (!k) throw new SecretsNotConfiguredError();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString("base64"),
    tag.toString("base64"),
    body.toString("base64"),
  ].join(":");
}

/** Throws on a value that was not written by `encrypt` with the current key. */
export function decrypt(stored: string): string {
  const k = key();
  if (!k) throw new SecretsNotConfiguredError();
  const [version, iv, tag, body] = stored.split(":");
  if (version !== VERSION || !iv || !tag || body === undefined) {
    throw new Error("Not an encrypted value");
  }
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
