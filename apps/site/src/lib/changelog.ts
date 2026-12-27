import { readFileSync } from "node:fs";
import path from "node:path";

/** CHANGELOG.md at the top of the repository, read while the site is built. */
export const changelog = () =>
  readFileSync(path.join(process.cwd(), "../../CHANGELOG.md"), "utf8");
