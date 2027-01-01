import { z } from "zod";
import type { TLanguage } from "./language";

/**
 * What in a message is another thing each time it is sent: "{name}" is the customer's.
 * "{name|Kak}" says what stands there when nobody knows it. Beside these there are the
 * shop's own fields, by their name, and words it wrote down itself.
 */
export const VARIABLES = [
  "name",
  "full_name",
  "phone",
  "email",
  "username",
  "company",
  "stage",
  "owner",
  "deal",
  "deal_amount",
  "deal_stage",
  "greeting",
  "date",
  "day",
  "time",
  "me",
  "shop",
  "account",
] as const;
export type TVariable = (typeof VARIABLES)[number];

/** As an Indonesian shop would write them. */
const ALSO: Record<string, TVariable> = {
  nama: "name",
  nama_lengkap: "full_name",
  nomor: "phone",
  telepon: "phone",
  perusahaan: "company",
  tahap: "stage",
  penanggung_jawab: "owner",
  nilai_deal: "deal_amount",
  tahap_deal: "deal_stage",
  salam: "greeting",
  tanggal: "date",
  hari: "day",
  jam: "time",
  saya: "me",
  toko: "shop",
  akun: "account",
};

/** What one of ours is called in a message written in their language. */
export const variableName = (one: TVariable, language: TLanguage): string =>
  (language === "id" &&
    Object.entries(ALSO)
      .find(([, known]) => known === one)?.[0]
      .replaceAll("_", " ")) ||
  one.replaceAll("_", " ");

/** By any case, and with a space for a line: "Full name" is full_name. */
export const variableKey = (name: string): string => {
  const key = name.trim().toLowerCase();
  const plain = key.replace(/\s+/g, "_");
  return (
    ALSO[plain] ?? (VARIABLES.find((one) => one === plain) as string) ?? key
  );
};

/** By `variableKey`. Nothing in it: it is known, and empty. */
export type TVariableValues = Record<string, string | null | undefined>;

/** Not "{{name}}", which is a template's. */
const SLOT = /(?<!\{)\{([^{}|\n]{1,60})(?:\|([^{}\n]{0,200}))?\}(?!\})/g;

/**
 * The text with what is known in it. What is known to be empty goes, along with the gap
 * it leaves; what nobody knows stays, for whoever sends it to fill in.
 */
export function fillIn(text: string, values: TVariableValues): string {
  let out = "";
  let at = 0;
  let isShorter = false;
  for (const match of text.matchAll(SLOT)) {
    const [whole, name = "", instead] = match;
    const key = variableKey(name);
    out += text.slice(at, match.index);
    at = match.index + whole.length;
    if (!Object.hasOwn(values, key)) {
      out += instead === undefined ? whole : instead;
      continue;
    }
    const value = values[key]?.trim() || instead?.trim();
    if (value) out += value;
    else {
      out = out.replace(/[ ,]+$/, "");
      isShorter = true;
    }
  }
  const whole = out + text.slice(at);
  return isShorter ? whole.replace(/^[ ,]+/, "").trimEnd() : whole;
}

/** What is left to fill in by hand, and where; null when nothing is. */
export function nextSlot(
  text: string,
  from = 0
): { start: number; end: number } | null {
  for (const { index, 0: whole } of text.matchAll(SLOT)) {
    if (index >= from) return { start: index, end: index + whole.length };
  }
  return null;
}

/** Whether there is one of these in it. */
export const mentions = (text: string, names: readonly TVariable[]): boolean =>
  [...text.matchAll(SLOT)].some(([, name = ""]) =>
    (names as readonly string[]).includes(variableKey(name))
  );

export const firstName = (name: string | null | undefined): string =>
  name?.trim().split(/\s+/)[0] ?? "";

const GREETINGS: Record<TLanguage, readonly (readonly [number, string])[]> = {
  en: [
    [12, "Good morning"],
    [18, "Good afternoon"],
    [24, "Good evening"],
  ],
  id: [
    [11, "Selamat pagi"],
    [15, "Selamat siang"],
    [18, "Selamat sore"],
    [24, "Selamat malam"],
  ],
};
const LOCALE: Record<TLanguage, string> = { en: "en-GB", id: "id-ID" };

/** Today and now, as they are said there. */
export function momentValues(
  now: Date,
  timeZone: string,
  language: TLanguage
): TVariableValues {
  const said = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(LOCALE[language], { timeZone, ...options }).format(
      now
    );
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now)
  );
  return {
    greeting: GREETINGS[language].find(([until]) => hour < until)?.[1],
    date: said({ day: "numeric", month: "long", year: "numeric" }),
    day: said({ weekday: "long" }),
    time: said({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
  };
}

// --- The shop's own words ---------------------------------------------------------------

export const OWN_VARIABLES_MAX = 50;
export const OWN_VARIABLE_TEXT_MAX = 1000;

/** Something the shop says often: a bank account, its address. */
export type TOwnVariable = { name: string; text: string };

export const ownVariablesSchema = z
  .strictObject({
    variables: z
      .array(
        z.strictObject({
          name: z
            .string()
            .trim()
            .min(1, "Give it a name")
            .max(40)
            .regex(/^[^{}|\n]+$/, "Without { } and |"),
          text: z
            .string()
            .trim()
            .min(1, "Say what it stands for")
            .max(OWN_VARIABLE_TEXT_MAX),
        })
      )
      .max(OWN_VARIABLES_MAX),
  })
  .superRefine(({ variables }, ctx) => {
    const seen = new Set<string>(VARIABLES);
    for (const [i, { name }] of variables.entries()) {
      const key = variableKey(name);
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: ["variables", i, "name"],
          message: "There is one with this name",
        });
      }
      seen.add(key);
    }
  });
export type TOwnVariablesRequest = z.input<typeof ownVariablesSchema>;
