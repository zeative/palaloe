/**
 * What others send, without the characters the database refuses: a NUL, and half of a
 * pair as it is left when a text is cut in the middle of an emoji. One of them anywhere
 * would keep the whole message out, and whoever sent it would send it again and again.
 */
const REFUSED = /[\0\p{Cs}]/gu;

const isPlain = (value: object) => {
  const from = Object.getPrototypeOf(value) as unknown;
  return from === Object.prototype || from === null;
};

/** Files, dates and whatever else is not plain data stay as they are. */
export function storable<T>(value: T): T {
  if (typeof value === "string") return value.replace(REFUSED, "") as T;
  if (Array.isArray(value)) return value.map(storable) as T;
  if (typeof value === "object" && value !== null && isPlain(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, one]) => [storable(key), storable(one)])
    ) as T;
  }
  return value;
}
