/**
 * Reading what others send. Nothing in it is trusted beyond its shape, so every
 * field is taken as `unknown` and asked what it is.
 */

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];
export const asString = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;
