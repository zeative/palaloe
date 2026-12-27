import { afterEach } from "bun:test";
import { tmpdir } from "node:os";
import path from "node:path";
import { restoreFetch } from "./stub-fetch";

/**
 * A complete environment for the tests, set before anything reads it. A real
 * variable still wins, which is how CI points the integration tests at its own
 * Postgres. Every outside address below is fake: a test that needs one answers
 * it with `stubFetch` (tests/stub-fetch.ts).
 */
const defaults: Record<string, string> = {
  DATABASE_URL: "postgres://palaloe:palaloe@127.0.0.1:55432/palaloe_test",
  LOG_LEVEL: "silent",
  WEB_URL: "https://inbox.test",
  TRUST_PROXY_HOPS: "1",
  META_WEBHOOK_VERIFY_TOKEN: "test-verify-token",
  META_APP_SECRET: "test-meta-app-secret",
  WHATSAPP_PHONE_NUMBER_ID: "100200300",
  WHATSAPP_ACCESS_TOKEN: "test-whatsapp-token",
  WHATSAPP_WEB_ENGINE: path.join(import.meta.dirname, "fake-engine.ts"),
  OPENAI_API_KEY: "test-openai-key",
  STORE_API_URL: "https://store.test/api",
  STORE_API_KEY: "test-store-key",
  S3_ENDPOINT: "https://s3.test",
  S3_BUCKET: "palaloe",
  S3_ACCESS_KEY_ID: "test",
  S3_SECRET_ACCESS_KEY: "test-secret",
  S3_PUBLIC_URL: "https://files.test",
  FILES_DIR: path.join(tmpdir(), "palaloe-test-files"),
  // Bytes 0..31, so the encryption of shop tokens can be exercised.
  SECRETS_KEY: "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=",
};
for (const [name, value] of Object.entries(defaults)) {
  process.env[name] ??= value;
}

afterEach(restoreFetch);
