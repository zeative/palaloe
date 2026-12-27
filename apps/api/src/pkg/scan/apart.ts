import { existsSync } from "node:fs";
import { join } from "node:path";
import type { TScan } from "@palaloe/contracts";
import { log } from "$pkg/logger";
import { suspect } from "./found";

/**
 * Runs the scanner in a process of its own. A file is made by whoever sends it, and
 * may be made to keep a scanner busy: then that process is ended, and everyone else
 * here has noticed nothing. It is given the file and nothing else, no key and no
 * database.
 */

const MOST_MS = 12_000;

/** Bundled beside the server in the image, or as it was written. */
const SCRIPT = ["scan.js", "child.ts"]
  .map((name) => join(import.meta.dir, name))
  .find((path) => existsSync(path));

export async function scanApart(
  bytes: Uint8Array,
  about: { name: string; mimeType: string | null; isAll: boolean }
): Promise<TScan> {
  if (!SCRIPT) throw new Error("The scanner is not in this build");
  const child = Bun.spawn(
    [
      process.execPath,
      "--smol",
      SCRIPT,
      // Its ending is what counts, and a name can be as long as a sender likes.
      JSON.stringify({ ...about, name: about.name.slice(-4_096) }),
    ],
    {
      stdin: bytes,
      stdout: "pipe",
      stderr: "ignore",
      env: {},
      timeout: MOST_MS,
      killSignal: "SIGKILL",
    }
  );
  const said = await new Response(child.stdout).text();
  await child.exited;
  try {
    return JSON.parse(said) as TScan;
  } catch {
    log.warn("A file took too long to look into, or broke the scanner", {
      size: bytes.length,
      signal: child.signalCode,
    });
    return suspect("closed");
  }
}
