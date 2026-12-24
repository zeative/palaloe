import "server-only";
import { z } from "zod";

/**
 * What the web app's server needs to know, read when a request comes in rather
 * than when the app is built: one image runs in any deployment. Nothing here
 * reaches the browser unless a route sends it.
 */
const schema = z.object({
  /** How this server reaches the API. In Docker: http://api:8000 */
  API_URL: z
    .url({ protocol: /^https?$/ })
    .transform((url) => url.replace(/\/+$/, "")),
  /** How browsers reach the API, for the live inbox socket. */
  API_PUBLIC_URL: z
    .union([z.literal(""), z.url({ protocol: /^https?$/ })])
    .optional()
    .transform((url) => url?.replace(/\/+$/, "") || undefined),
});

let parsed: z.output<typeof schema> | null = null;

export function serverEnv() {
  if (!parsed) {
    const result = schema.safeParse(process.env);
    if (!result.success) {
      const names = result.error.issues.map((issue) => issue.path.join("."));
      throw new Error(`Set ${names.join(", ")}: see apps/web/.env.example`);
    }
    parsed = result.data;
  }
  return parsed;
}
