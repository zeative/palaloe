import type { TLanguage } from "@palaloe/contracts";
import { Fragment } from "react";

/**
 * How a language is spoken, without knowing whose it is: the screens say things with
 * `@/i18n`, a page of the server with `@/i18n/server`.
 *
 * The English sentence is the key. So a screen reads as what it says, and a sentence that
 * is not translated yet is in English rather than missing.
 */

/** Where there are several of something: one form, or one for each the language has. */
export type TWord = string | Partial<Record<Intl.LDMLPluralRule, string>>;
export type TWords = Record<string, TWord>;

/** What a language is made of (i18n/id). */
export type TSpeech = {
  language: TLanguage;
  /** What the app says. */
  words: TWords;
  /** What the server and the contract say, in English whoever asks. */
  server: Record<string, string>;
};

/** Dates as they are written there; a language by itself does not say. */
const LOCALE: Record<TLanguage, { dates: string; numbers: string }> = {
  en: { dates: "en-GB", numbers: "en-US" },
  id: { dates: "id-ID", numbers: "id-ID" },
};
export const localeOf = (language: TLanguage) => LOCALE[language];

/** Nothing yet, as in a dialog that is closing, leaves its gap empty. */
type TValues = Record<string, string | number | null | undefined>;
/** Drawn where the {gap} is, or around what is between <tag> and </tag>. */
type TParts = Record<
  string,
  React.ReactNode | ((text: string) => React.ReactNode)
>;

export type TSay = {
  language: TLanguage;
  /** `t("Delete {name}?", { name })` */
  t: (text: string, values?: TValues) => string;
  /** `tn(3, "{n} chat", "{n} chats")`: the second one is the key. */
  tn: (n: number, one: string, many: string, values?: TValues) => string;
  /** `tx("Write to <mail>us</mail>, {name}", { mail: (text) => …, name: <b>…</b> })` */
  tx: (text: string, parts: TParts) => React.ReactNode;
  /** What came from the server or a schema, which only speak English. */
  said: (text: string) => string;
  /** The other way: what is behind a word, for whoever looks for it in English. */
  english: (text: string) => string[];
};

/** "Order|to put in order" is another word than "Order": the bar is for translators. */
const plain = (key: string) => key.split("|")[0]!;

const GAP = /\{(\w+)\}/g;

/** `API keys are at most {1}` as a pattern, for what has a name or a number in it. */
function patternOf(sentence: string) {
  const escaped = sentence.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped.replace(GAP, "(?<_$1>[^]+?)")}$`);
}

export function sayer({ language, words, server }: TSpeech): TSay {
  const numbers = new Intl.NumberFormat(LOCALE[language].numbers);
  const plurals = new Intl.PluralRules(language);

  const fill = (text: string, values: TValues = {}) =>
    text.replace(GAP, (gap, name: string) => {
      if (!(name in values)) return gap;
      const value = values[name] ?? "";
      return typeof value === "number" ? numbers.format(value) : value;
    });

  const wordFor = (key: string, form?: Intl.LDMLPluralRule) => {
    const word = words[key];
    return typeof word === "object"
      ? ((form && word[form]) ?? word.other)
      : word;
  };

  const t: TSay["t"] = (text, values) =>
    fill(wordFor(text) ?? plain(text), values);

  const tn: TSay["tn"] = (n, one, many, values) => {
    const english = plain(n === 1 ? one : many);
    return fill(wordFor(many, plurals.select(n)) ?? english, { n, ...values });
  };

  const tx: TSay["tx"] = (text, parts) =>
    // Split on both, so what is between two of them is every other piece.
    (wordFor(text) ?? plain(text))
      .split(/(\{\w+\}|<\w+>[^<]*<\/\w+>)/)
      .map((piece, i) => {
        const [, gap] = /^\{(\w+)\}$/.exec(piece) ?? [];
        const [, tag, inside] = /^<(\w+)>([^<]*)<\/\w+>$/.exec(piece) ?? [];
        const part = parts[gap ?? tag ?? ""];
        return (
          <Fragment key={i}>
            {typeof part === "function"
              ? part(inside ?? "")
              : (part ?? (tag ? inside : piece))}
          </Fragment>
        );
      });

  let patterns: { fits: RegExp; theirs: string }[] | undefined;
  const said: TSay["said"] = (text) => {
    const known = server[text];
    if (known !== undefined) return known;
    patterns ??= Object.entries(server)
      .filter(([key]) => /\{\w+\}/.test(key))
      // "{name} is on" fits more than it means: the one that says most goes first.
      .sort(([a], [b]) => b.replace(GAP, "").length - a.replace(GAP, "").length)
      .map(([key, theirs]) => ({ fits: patternOf(key), theirs }));
    for (const { fits, theirs } of patterns) {
      const gaps = fits.exec(text)?.groups;
      if (gaps) {
        return theirs.replace(GAP, (gap, name: string) => {
          const inside = gaps[`_${name}`];
          // What stands in a gap may be a sentence of its own.
          if (inside === undefined) return gap;
          return inside.length < 300 ? said(inside) : inside;
        });
      }
    }
    return text;
  };

  let behind: Map<string, string[]> | undefined;
  const inEnglish: TSay["english"] = (text) => {
    if (!behind) {
      behind = new Map();
      for (const [key, word] of Object.entries(words))
        if (typeof word === "string")
          behind.set(word, [...(behind.get(word) ?? []), plain(key)]);
    }
    return behind.get(text) ?? [];
  };

  return { language, t, tn, tx, said, english: inEnglish };
}

export const english = sayer({ language: "en", words: {}, server: {} });
