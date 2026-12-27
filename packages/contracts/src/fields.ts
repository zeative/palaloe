import { z } from "zod";

/**
 * What a shop wants to know of its contacts, companies and deals and nobody else
 * does: fields of its own, each with a name and a kind.
 */

export const FIELD_SUBJECTS = ["contact", "company", "deal"] as const;
export type TFieldSubject = (typeof FIELD_SUBJECTS)[number];

export const FIELD_KINDS = [
  "text",
  "number",
  "date",
  "choice",
  "check",
] as const;
export type TFieldKind = (typeof FIELD_KINDS)[number];

/** Of one subject. */
export const FIELDS_MAX = 30;
export const FIELD_OPTIONS_MAX = 30;
export const FIELD_TEXT_MAX = 2000;

export type TField = {
  id: string;
  subject: TFieldSubject;
  name: string;
  kind: TFieldKind;
  /** What there is to choose from; empty for every other kind. */
  options: string[];
};

const name = z.string().trim().min(1, "Give it a name").max(40);
const options = z
  .array(z.string().trim().min(1).max(60))
  .max(FIELD_OPTIONS_MAX)
  .transform((all) => [...new Set(all)]);

export const addFieldSchema = z
  .strictObject({
    subject: z.enum(FIELD_SUBJECTS),
    name,
    kind: z.enum(FIELD_KINDS),
    options: options.default([]),
  })
  .refine(({ kind, options }) => kind !== "choice" || options.length > 0, {
    path: ["options"],
    message: "Add something to choose from",
  });
export type TAddFieldRequest = z.input<typeof addFieldSchema>;

/** Its kind stays: what was filled in would not fit another one. */
export const changeFieldSchema = z.strictObject({ name, options }).partial();
export type TChangeFieldRequest = z.input<typeof changeFieldSchema>;

export const fieldOrderSchema = z.strictObject({
  subject: z.enum(FIELD_SUBJECTS),
  ids: z.array(z.string().max(64)).min(1).max(FIELDS_MAX),
});
export type TFieldOrderRequest = z.input<typeof fieldOrderSchema>;

export type TFieldValue = string | number | boolean;
/** By the field's id. What nobody filled in is not there. */
export type TFieldValues = Record<string, TFieldValue>;

/** Null takes one out; what is left out stays as it is. */
export const fieldValuesSchema = z.record(
  z.string().max(64),
  z.union([
    z.string().max(FIELD_TEXT_MAX),
    z.number().finite(),
    z.boolean(),
    z.null(),
  ])
);
export type TFieldValuesRequest = z.input<typeof fieldValuesSchema>;

/** "2026-12-24": a day, wherever one is. */
export const daySchema = z.iso.date("Like 2026-12-24");

const YES = new Set(["true", "yes", "ya", "y", "1", "x", "✓"]);
const NO = new Set(["false", "no", "tidak", "n", "0", "-"]);

/** "1.250.000", "1,250,000.50" and "Rp 1250": the number that is meant. */
export function numberIn(text: string): number | null {
  const bare = text.replace(/[^\d.,-]/g, "");
  if (!/\d/.test(bare)) return null;
  const last = Math.max(bare.lastIndexOf("."), bare.lastIndexOf(","));
  const sign = bare.startsWith("-") ? -1 : 1;
  const digits = (part: string) => part.replace(/\D/g, "");
  const tail = last < 0 ? "" : bare.slice(last + 1);
  const mark = bare[last];
  // Three digits after a mark, or the same mark twice, are thousands. Not "0.125".
  const isThousands =
    (tail.length === 3 && Number(digits(bare.slice(0, last))) > 0) ||
    (last >= 0 && bare.indexOf(mark ?? "") !== last);
  const value =
    last < 0 || isThousands
      ? Number(digits(bare))
      : Number(`${digits(bare.slice(0, last)) || "0"}.${digits(tail) || "0"}`);
  return Number.isFinite(value) ? sign * value : null;
}

/**
 * A value as this field keeps it, from a form, a file or the AI. Null: there is
 * nothing in it. Undefined: it does not fit.
 */
export function fieldValueOf(
  { kind, options }: Pick<TField, "kind" | "options">,
  raw: unknown
): TFieldValue | null | undefined {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (text === "") return null;
  switch (kind) {
    case "text":
      return text.slice(0, FIELD_TEXT_MAX);
    case "number":
      return typeof raw === "number" ? raw : (numberIn(text) ?? undefined);
    case "date": {
      const day = text.slice(0, 10);
      return daySchema.safeParse(day).success ? day : undefined;
    }
    case "choice":
      return options.find(
        (option) => option.toLowerCase() === text.toLowerCase()
      );
    case "check": {
      const word = text.toLowerCase();
      return YES.has(word) ? true : NO.has(word) ? false : undefined;
    }
  }
}
