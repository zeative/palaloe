import { Glob } from "bun";
import path from "node:path";
import ts from "typescript";

/**
 * Reads what the app says out of its source: the sentences given to `t` and its friends,
 * and the ones nobody gave them, which would stay English in every language.
 */

const WEB = path.join(import.meta.dir, "..");

type TKey = { key: string; at: string };
export type TFound = {
  keys: TKey[];
  /** Read by people, and not in any language's hands. */
  left: string[];
  /** A {gap} nobody fills, or something for a gap that is not there. */
  unfilled: string[];
  /** `t` where a file is read: nobody is there yet to say it to. */
  early: string[];
};

/** Not translated: names, and what is typed or shown as it is. */
const NAMES = new Set(
  `Palaloe WhatsApp Instagram TikTok Facebook Threads Shopee Tokopedia Discord Meta GitHub Google Claude ChatGPT
   Cursor Gmail Resend Mailtrap Brevo Cloudflare AWS OpenAI Ollama Email SETUP_CODE proxy https
   docker compose logs api px WIB AI API MCP QR ID URL PDF CSV SPF DKIM DMARC MX CORS CNAME Ctrl BOT
   Enter Esc OK Shop Code R2 S3 Connectors Plugins mcp Seller Centre for Business Open Platform Partner Center`.split(
    /\s+/,
  ),
);

/** Pages for whoever works on Palaloe, and names of things with no words in them. */
const OURS = [
  "app/design-system/",
  "i18n/",
  "components/inbox/emoji-picker.tsx",
  // The words someone may look for something by, in every language at once.
  "constants/find.ts",
  "utils/read-contacts.ts",
  // One sentence, there in every language.
  "constants/brand.ts",
  // Drawings, and the parts everything is made of.
  "components/brand/brand-icons.ts",
  "components/link-card.tsx",
  "components/app-mark.tsx",
  // What this server answers a program: the page says it (`said`).
  "server/",
  "app/api/",
];

/** Shown as they are: an example, a command, a name that is spelled out nowhere else. */
const AS_IT_IS =
  /^(aria-keyshortcuts=.*|Escape|SETUP_CODE|Web|abcd efgh ijkl mnop|Authorization: Bearer …|Lazada|Blibli|Telegram|Messenger|Zalo|Viber|Amazon|Shopify|what="(files|links)"|Notification|`[^`]*(KB|MB|-\$\{[^`]*|text\$\{marker\})`|`(claude mcp add|# \$\{t\(|<!DOCTYPE|\$\{SIDEBAR|dashboard-)[^]*|name,category,[^]*)$/;

/** Attributes that are read, or read out. */
const READ = new Set([
  "alt",
  "aria-label",
  "aria-description",
  "caption",
  "cancelLabel",
  "confirmLabel",
  "description",
  "empty",
  "emptyLabel",
  "hint",
  "label",
  "note",
  "name",
  "placeholder",
  "title",
  "what",
  "wrong",
]);

const SAYS = new Set(["t", "tn", "tx", "said", "titled"]);
/** Their words are for a program, or for whoever reads the console. */
const NOT_SAID =
  /^(cn|cva|clsx|twMerge|format|formatDate|require|import|fetch|console\.\w+|URLSearchParams|RegExp|Set|Error|TypeError|DOMException|.*\.(includes|startsWith|endsWith|split|join|get|set|has|append|test|match|matchAll|replace|replaceAll|indexOf|getItem|setItem|addEventListener|querySelector|querySelectorAll|matchMedia|closest|execCommand|toLocaleDateString|toLocaleTimeString|setProperty|getContext|observe|insertAdjacentText))$/;

/** Not a class list, an address, a path or a colour. */
const isCode = (text: string) =>
  /^[\w-]*[:/.@#[\]{}<>=\\*]\S*$/.test(text.trim()) ||
  /(^|\s)-?[a-z]+(-[\w./[\]()%#]+)+(\s|$)/.test(text) ||
  /https?:|=\w|;\s*$|\bvar\(|\brgba?\(|\bhsl\(|\bsolid\b|cubic-bezier/.test(
    text,
  );

const hasWords = (text: string) => {
  const words = text.match(/\p{L}[\p{L}'’]+/gu) ?? [];
  return words.some((word) => !NAMES.has(word));
};
/** A sentence, or one word with a capital, as they are on a screen. */
const looksSaid = (text: string) =>
  hasWords(text) &&
  !isCode(text) &&
  (/^["“(]?\p{Lu}\p{L}*['’\p{Ll}]/u.test(text.trim())
    ? !/^[A-Z][a-z]+[A-Z]|^[A-Z]\w+(-[A-Z]\w+)+$/.test(text.trim())
    : /\p{L}{2,}\s+\p{L}+/u.test(text));

const nameOf = (call: ts.CallExpression | ts.NewExpression) =>
  call.expression.getText();

/** `{late ? "late" : "today"}` on a screen, or in the middle of a sentence. */
function isShown(node: ts.Node): boolean {
  const { parent } = node;
  if (ts.isConditionalExpression(parent))
    return parent.condition !== node && isShown(parent);
  if (ts.isParenthesizedExpression(parent)) return isShown(parent);
  if (ts.isBinaryExpression(parent))
    return (
      /^(\?\?|\|\||&&)$/.test(parent.operatorToken.getText()) && isShown(parent)
    );
  if (ts.isJsxExpression(parent)) return !ts.isJsxAttribute(parent.parent);
  return false;
}

/** `t("Delete {name}?", { name })`: what is given is what is asked for. */
function isFilled(
  node: ts.CallExpression | ts.NewExpression,
  text: string,
  counts: boolean,
): boolean {
  const given = node.arguments?.at(-1);
  // `tx(t("… {gap}"), { gap })`: the one around it fills it.
  if (ts.isCallExpression(node.parent) && nameOf(node.parent) === "tx")
    return true;
  if (ts.findAncestor(node, isPickedForTx)) return true;
  const asked = new Set(
    [...text.matchAll(/\{(\w+)\}|<(\w+)>/g)].map(([, gap, tag]) => gap ?? tag),
  );
  if (counts) asked.delete("n");
  // Doubled braces are for WhatsApp's templates, not for us.
  if (text.includes("{{")) return true;
  const names =
    given && ts.isObjectLiteralExpression(given)
      ? given.properties.map((one) => one.name?.getText() ?? "")
      : [];
  return names.length === asked.size && names.every((one) => asked.has(one));
}
const isPickedForTx = (node: ts.Node) =>
  ts.isConditionalExpression(node) &&
  ts.isCallExpression(node.parent) &&
  nameOf(node.parent) === "tx";

const isInFunction = (node: ts.Node) =>
  ts.findAncestor(node, ts.isFunctionLike) !== undefined;

export async function readWords(): Promise<TFound> {
  const found: TFound = { keys: [], left: [], unfilled: [], early: [] };
  const files = [...new Glob("src/**/*.{ts,tsx}").scanSync({ cwd: WEB })];
  for (const file of files.sort()) {
    const short = file.slice("src/".length);
    const isOurs = OURS.some((ours) => short.startsWith(ours));
    const text = await Bun.file(path.join(WEB, file)).text();
    // What such a file does say is still a sentence of the app.
    read(short, text, isOurs ? { ...found, left: [] } : found);
  }
  return found;
}

function read(
  file: string,
  text: string,
  { keys, left, unfilled, early }: TFound,
) {
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const at = (node: ts.Node) =>
    `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
  const leave = (node: ts.Node, what: string) =>
    AS_IT_IS.test(what.trim()) ||
    left.push(`${at(node)}  ${what.replace(/\s+/g, " ").trim().slice(0, 90)}`);

  const visit = (node: ts.Node): void => {
    if (
      ts.isImportDeclaration(node) ||
      ts.isExportDeclaration(node) ||
      ts.isTypeNode(node) ||
      ts.isInterfaceDeclaration(node)
    )
      return;
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const name = nameOf(node as ts.CallExpression);
      const [first, second, third] = node.arguments ?? [];
      if (SAYS.has(name.replace(/^\(await saying\(\)\)\./, ""))) {
        const said = name === "tn" ? third : first;
        if (said && ts.isStringLiteralLike(said)) {
          if (name !== "said") keys.push({ key: said.text, at: at(node) });
          if (name !== "titled" && !isInFunction(node)) early.push(at(node));
          if (
            name !== "said" &&
            // Its {name} is for the shop to use, and filled when a message goes out.
            !file.startsWith("components/automations/") &&
            !isFilled(node, said.text, name === "tn")
          )
            unfilled.push(`${at(node)}  ${said.text}`);
        }
        // What goes in the gaps may be said as well, and so may the sentence that is
        // picked: `tx(isMine ? t("…") : t("…"), …)`.
        for (const one of node.arguments ?? []) {
          const isKey =
            ts.isStringLiteralLike(one) &&
            (one === said || (name === "tn" && one === second));
          if (!isKey) visit(one);
        }
        return;
      }
      if (NOT_SAID.test(name)) {
        for (const one of node.arguments ?? [])
          if (!ts.isStringLiteralLike(one) && !ts.isTemplateExpression(one))
            visit(one);
        return;
      }
      // What a schema refuses with is said where it shows (i18n/id/server.ts).
      if (
        /(^|\.)z(\.|\s*$)|^schema|\.(min|max|int|number|string|regex|refine|positive|superRefine|email)$/.test(
          name,
        )
      ) {
        for (const one of node.arguments ?? [])
          if (
            !ts.isStringLiteralLike(one) &&
            !ts.isTemplateExpression(one) &&
            !ts.isObjectLiteralExpression(one)
          )
            visit(one);
        ts.forEachChild(node.expression, visit);
        return;
      }
    }
    if (ts.isExpressionStatement(node) && ts.isStringLiteral(node.expression))
      return;
    if (ts.isJsxText(node)) {
      if (hasWords(node.text)) leave(node, node.text);
      return;
    }
    if (ts.isJsxAttribute(node)) {
      const name = node.name.getText();
      if (
        /class|style$|^d$|^key$|^id$|^href$|^src$|icon|^rel$|^type$|Class$/i.test(
          name,
        ) &&
        name !== "title"
      ) {
        // `icon={<button aria-label={t("…")} />}` has words of its own.
        const given =
          node.initializer && ts.isJsxExpression(node.initializer)
            ? node.initializer.expression
            : undefined;
        if (given && ts.isJsxElement(given)) visit(given);
        return;
      }
      if (node.initializer && ts.isStringLiteral(node.initializer)) {
        const { text: value } = node.initializer;
        if (
          READ.has(name)
            ? hasWords(value) &&
              !isCode(value) &&
              // A field's name is for the form; that of a part is on its top.
              (name !== "name" || /^\p{Lu}/u.test(value))
            : looksSaid(value) && / /.test(value)
        )
          leave(node, node.getText());
        return;
      }
    }
    if (ts.isPropertyAssignment(node)) {
      // `className: "…"`, and a name of a thing for a program.
      if (
        /class|icon|swatch|bar$|^d$|style|transition|^url$|^accept$|^mimeType$/i.test(
          node.name.getText(),
        )
      )
        return;
      visit(node.initializer);
      return;
    }
    if (ts.isElementAccessExpression(node) || ts.isCaseClause(node)) {
      ts.forEachChild(node, (child) => {
        if (!ts.isStringLiteralLike(child)) visit(child);
      });
      return;
    }
    if (
      ts.isBinaryExpression(node) &&
      /\.displayName$/.test(node.left.getText())
    )
      return;
    if (
      ts.isBinaryExpression(node) &&
      /^[!=]==?$/.test(node.operatorToken.getText())
    ) {
      for (const side of [node.left, node.right])
        if (!ts.isStringLiteralLike(side)) visit(side);
      return;
    }
    if (
      ts.isVariableDeclaration(node) &&
      /^[A-Z_]*(CLASS|FIT|BOX|ROW|TILE|SCRIPT|KEY|COOKIE)[A-Z_]*$|script/.test(
        node.name.getText(),
      )
    )
      return;
    if (ts.isStringLiteralLike(node)) {
      if (looksSaid(node.text) || (hasWords(node.text) && isShown(node)))
        leave(node, node.text);
      return;
    }
    if (
      ts.isTemplateExpression(node) &&
      !ts.isTaggedTemplateExpression(node.parent)
    ) {
      const all = [
        node.head.text,
        ...node.templateSpans.map(({ literal }) => literal.text),
      ].join(" … ");
      if (
        hasWords(all) &&
        !isCode(all) &&
        /(^|[\s(“"])\p{L}{2,}/u.test(all) &&
        !/^\/|\/ … |^\w+_ …|^\w*:/.test(all)
      )
        leave(node, node.getText());
      for (const { expression } of node.templateSpans) visit(expression);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
