import { readFileSync } from "node:fs";
import path from "node:path";

export const dynamic = "force-static";

/** The installer as it is in the repository: `curl … | sh`. */
export const GET = () =>
  new Response(
    readFileSync(path.join(process.cwd(), "../../install.sh"), "utf8"),
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
