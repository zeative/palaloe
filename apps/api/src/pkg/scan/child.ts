import { scan, scanBeginning } from "./index";

/** The scanner on its own: a file on the way in, a verdict on the way out. */

const { isAll, ...about } = JSON.parse(process.argv[2] ?? "{}") as {
  name: string;
  mimeType: string | null;
  isAll: boolean;
};
const bytes = new Uint8Array(await Bun.stdin.arrayBuffer());
console.log(
  JSON.stringify(isAll ? scan(bytes, about) : scanBeginning(bytes, about.name))
);
