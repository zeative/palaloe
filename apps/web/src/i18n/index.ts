import type { TLanguage } from "@palaloe/contracts";
import { language } from "./reader";

/**
 * What the screens say things with, from anywhere: a component, what it calls while it is
 * drawn, a click. Not where a file is read, because then nobody is there yet to say it to;
 * a table of words goes in `inWords`. A page of the server has `saying` (i18n/server.ts).
 */
export {
  LanguageProvider,
  datesIn,
  englishFor,
  language,
  numbersIn,
  said,
  sayTo,
  t,
  tn,
  tx,
} from "./reader";

/**
 * A table with words in it: made once for each language, when it is first asked for.
 * `const DAYS = inWords(() => [t("Mon"), …])`, and then `DAYS()`.
 */
export function inWords<T>(make: () => T): () => T {
  const made = new Map<TLanguage, T>();
  return () => {
    const theirs = language();
    if (!made.has(theirs)) made.set(theirs, make());
    return made.get(theirs)!;
  };
}
