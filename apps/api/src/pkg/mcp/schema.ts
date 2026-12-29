import { isJson, type TJson } from "./wire";

/** What a tool asks for, as the server tells it and as a model takes it. */

/** An argument that is sent as a header too, and where it is among them. */
export type TParamHeader = { header: string; path: string[] };

const ANNOTATION = "x-mcp-header";
const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

const countOf = (value: unknown): number =>
  Array.isArray(value)
    ? value.reduce<number>((sum, one) => sum + countOf(one), 0)
    : isJson(value)
      ? Object.entries(value).reduce(
          (sum, [name, one]) =>
            sum +
            // A property may be called that as well, and is then no annotation.
            (name === ANNOTATION && !isJson(one) ? 1 : countOf(one)),
          0
        )
      : 0;

/**
 * The arguments to send as headers; null when the tool says it in a way that is not
 * allowed, which makes it one that must not be used.
 */
export function headersOf(schema: TJson): TParamHeader[] | null {
  const found: TParamHeader[] = [];
  const walk = (at: TJson, path: string[]): boolean => {
    if (!isJson(at.properties)) return true;
    return Object.entries(at.properties).every(([name, one]) => {
      if (!isJson(one)) return true;
      const here = [...path, name];
      const header = one[ANNOTATION];
      if (header !== undefined && !isJson(header)) {
        if (
          typeof header !== "string" ||
          !TOKEN.test(header) ||
          !["string", "integer", "boolean"].includes(String(one.type))
        ) {
          return false;
        }
        found.push({ header, path: here });
      }
      return walk(one, here);
    });
  };
  if (!walk(schema, [])) return null;
  const names = new Set(found.map(({ header }) => header.toLowerCase()));
  // One that was not come across is somewhere it may not be.
  return names.size === found.length && countOf(schema) === found.length
    ? found
    : null;
}

const PLAIN = /^[\x21-\x7e](?:[\x20-\x7e\t]*[\x21-\x7e])?$/;
const WRAPPED = /^=\?base64\?.*\?=$/;
/** A value as a header can carry it. */
export const asHeader = (value: string) =>
  PLAIN.test(value) && !WRAPPED.test(value)
    ? value
    : `=?base64?${Buffer.from(value).toString("base64")}?=`;

export function paramHeaders(
  schema: TJson,
  given: TJson
): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const { header, path } of headersOf(schema) ?? []) {
    const value = path.reduce<unknown>(
      (at, name) => (isJson(at) ? at[name] : undefined),
      given
    );
    if (value === undefined || value === null || typeof value === "object") {
      continue;
    }
    headers[`Mcp-Param-${header}`] = asHeader(String(value));
  }
  return headers;
}

/** Models refuse these beside the properties, and are told what is needed anyway. */
const NOT_ON_TOP = new Set([
  "$schema",
  "$id",
  "title",
  "oneOf",
  "anyOf",
  "allOf",
  "not",
  "if",
  "then",
  "else",
  "enum",
  "const",
]);

const cleaned = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(cleaned)
    : isJson(value)
      ? Object.fromEntries(
          Object.entries(value)
            .filter(([name, one]) => name !== ANNOTATION || isJson(one))
            .map(([name, one]) => [name, cleaned(one)])
        )
      : value;

/** The same, as every model takes it. */
export const forModel = (schema: TJson): TJson => ({
  ...Object.fromEntries(
    Object.entries(cleaned(schema) as TJson).filter(
      ([name]) => !NOT_ON_TOP.has(name)
    )
  ),
  type: "object",
  properties: isJson(schema.properties) ? cleaned(schema.properties) : {},
});
