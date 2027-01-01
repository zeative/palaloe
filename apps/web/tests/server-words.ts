import { Glob } from "bun";
import path from "node:path";
import ts from "typescript";

/**
 * What the API and the contract say to people, out of their source. They speak English to
 * everyone; the page says it in the reader's language (`said`, i18n/id/server.ts).
 */

const ROOT = path.join(import.meta.dir, "../../..");
const SOURCES = [
  "apps/api/src",
  "packages/contracts/src",
  // Schemas of the web app's own forms: their words show through `said` as well.
  "apps/web/src",
];

/** For programs and for whoever runs the server; what the AI reads and says. */
const NOT_FOR_PEOPLE =
  /(^|\/)(cli|open|sample|ai-(prompt|call-prompt|tools|providers\.repository)|call-language|letters|rescue|migrate|spoken|openapi|packed|domain\/dns|endpoints|text\.d|grants|wire)(\.ts|\/|\.service\.ts$)|voice\/(realtime|services|pipeline)|contracts\/src\/(open|mcp)\.ts|design-system|i18n\/|pkg\/(secrets|config)|knowledge\.chunks|template-message|modules\/mcp\/|src\/index\.ts/;

/** Names, and what is a table for a program or for the AI (`nativeWords` in the web app). */
const NOT_WORDS =
  /^(KEEPERS|DEFAULT_ESCALATION_TEXT|DEFAULT_FILE_TEXT|NOT_SENT|nativeText|callText)$/;
const NAMES =
  /^(Palaloe|Instagram|Facebook|Threads|WhatsApp|Discord|Email|Shopee|TikTok|TikTok Shop|Web|Google Web Risk|Cloudflare|Program|Mcp-Param-.*)$/;

/** What is given to one of these comes to a screen. */
const SAID_BY =
  /^(fail|refuse|Refused|asking|giveUp|pause|cannot|skip|noteRefusal|letIn|UNPROCESSABLE|CONFLICT|NOT_FOUND|refused|because|(?!Range|Type)\w*(Error|Refused))$|(^|\.)(min|max|int|number|string|email|regex|refine|positive|url|length|startsWith|check|enum|array|union|literal|custom)$/;
const SAID_AS = /^(message|reason|problem|lastError|told|trouble|error)$/;
/** Constants of the contract that a page shows as they are. */
const TABLES = /^(SCAN_REASONS|LINK_REASONS|LINK_DANGERS|DETECTOR_INFO)$/;

/** Longer than anything on a screen: it is what the AI is told. */
const PROMPT = 300;

const isSentence = (text: string) =>
  text.length < PROMPT &&
  !NAMES.test(text) &&
  // An address, or a variable of a template.
  !/\{\w+\}\/|\/\w+\?|^\{\{|\w=\{/.test(text) &&
  /^["“{]?[\p{Lu}{]/u.test(text) &&
  /\p{Ll}{2,}/u.test(text.replace(/\{\w+\}/g, "")) &&
  !/^https?:|^[A-Z][a-z]+[A-Z]\w+$/.test(text);

/** With a {gap} for whatever is only known when it is said. */
function textOf(node: ts.Expression): string | null {
  // `{}` in the contract is the name of a brand.
  if (ts.isStringLiteralLike(node)) return node.text.replace("{}", "{brand}");
  if (!ts.isTemplateExpression(node)) return null;
  const names: string[] = [];
  return (
    node.head.text +
    node.templateSpans
      .map(({ expression, literal }) => {
        const name =
          expression.getText().match(/[A-Za-z]\w*(?=\W*$)/)?.[0] ?? "x";
        names.push(name);
        const times = names.filter((one) => one === name).length;
        return `{${name}${times > 1 ? times : ""}}${literal.text}`;
      })
      .join("")
  );
}

const isAssignment = ({ operatorToken }: ts.BinaryExpression) =>
  operatorToken.kind === ts.SyntaxKind.EqualsToken;

/** The call or the field a sentence is for, past `a ? "…" : "…"`. */
function placeOf(node: ts.Node): string | null {
  let at = node;
  while (
    ts.isConditionalExpression(at.parent) ||
    ts.isParenthesizedExpression(at.parent) ||
    (ts.isBinaryExpression(at.parent) && !isAssignment(at.parent))
  )
    at = at.parent;
  // "…".slice(0, 300) is still what is said.
  while (
    ts.isPropertyAccessExpression(at.parent) &&
    /^(slice|trim)$/.test(at.parent.name.text)
  )
    at = at.parent.parent;
  const { parent } = at;
  if (ts.isReturnStatement(parent)) return "return";
  if (ts.isBinaryExpression(parent))
    return SAID_AS.test(parent.left.getText().split(".").at(-1) ?? "")
      ? "field"
      : null;
  if (ts.isCallExpression(parent) || ts.isNewExpression(parent))
    return SAID_BY.test(parent.expression.getText().replace(/\s+/g, ""))
      ? "call"
      : null;
  if (ts.isPropertyAssignment(parent)) {
    if (SAID_AS.test(parent.name.getText())) return "field";
    // const TROUBLE = { token: "…" }
    const table = parent.parent.parent;
    return ts.isVariableDeclaration(table) &&
      /^[A-Z_]+$/.test(table.name.getText())
      ? "constant"
      : null;
  }
  if (ts.isVariableDeclaration(parent))
    return SAID_AS.test(parent.name.getText()) ||
      /^[A-Z_]+$/.test(parent.name.getText())
      ? "constant"
      : null;
  return null;
}

/** Every sentence, and where the first of them is. */
export async function readServerWords(): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (const dir of SOURCES) {
    const files = [
      ...new Glob("**/*.{ts,tsx}").scanSync({ cwd: path.join(ROOT, dir) }),
    ].sort();
    for (const file of files) {
      const whole = `${dir}/${file}`;
      if (NOT_FOR_PEOPLE.test(whole)) continue;
      const source = ts.createSourceFile(
        file,
        await Bun.file(path.join(ROOT, whole)).text(),
        ts.ScriptTarget.Latest,
        true,
        file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      );
      const isWeb = dir === "apps/web/src";
      const visit = (node: ts.Node, inTable: boolean): void => {
        if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
        if (
          (ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node)) &&
          NOT_WORDS.test(node.name?.getText() ?? "")
        )
          return;
        if (ts.isCallExpression(node)) {
          const name = node.expression.getText();
          if (/^(log|console)\./.test(name)) return;
          // The app's own words are in the translators' hands already.
          if (isWeb && /^(t|tn|tx)$/.test(name)) return;
        }
        if (ts.isVariableDeclaration(node) && TABLES.test(node.name.getText()))
          inTable = true;
        if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) {
          const text = textOf(node);
          const place = inTable ? "table" : placeOf(node);
          const isOurs = !isWeb || /schema|z\s*\./i.test(chainOf(node));
          if (text && place && isOurs && isSentence(text) && !found.has(text))
            found.set(text, whole);
        }
        ts.forEachChild(node, (child) => visit(child, inTable));
      };
      visit(source, false);
    }
  }
  return found;
}

/** What it is part of, up to its statement. */
const chainOf = (node: ts.Node) => {
  let at = node;
  while (at.parent && !ts.isStatement(at) && !ts.isFunctionLike(at))
    at = at.parent;
  return at.getText().slice(0, 200);
};
