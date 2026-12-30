"use client";

import type { TLanguage } from "@palaloe/contracts";
import dynamic from "next/dynamic";
import { createContext, use } from "react";
import { type TSay, type TSpeech, english, localeOf, sayer } from "./say";

const Saying = createContext<TSay>(english);

/** The browser has one reader. The server draws for many at once, so there it is asked. */
let reader: TSay | null = null;
/** From now on it is said to them. Tests have a reader too (tests/reader.ts). */
export const sayTo = (next: TSay) => {
  reader = next;
};

const now = (): TSay =>
  // eslint-disable-next-line react-hooks/rules-of-hooks -- reads a context, which `use` may do anywhere in a render
  reader ?? use(Saying);

export const t: TSay["t"] = (text, values) => now().t(text, values);
export const tn: TSay["tn"] = (n, one, many, values) =>
  now().tn(n, one, many, values);
export const tx: TSay["tx"] = (text, parts) => now().tx(text, parts);
export const said: TSay["said"] = (text) => now().said(text);
export const englishFor: TSay["english"] = (text) => now().english(text);
export const language = (): TLanguage => now().language;

/** For `Intl`, and `toLocaleDateString`. */
export const datesIn = () => localeOf(language()).dates;
export const numbersIn = () => localeOf(language()).numbers;

function Speaks({ as, children }: { as: TSay; children: React.ReactNode }) {
  // Before anything below says a word.
  if (typeof window !== "undefined") sayTo(as);
  return <Saying value={as}>{children}</Saying>;
}

type TChildren = { children: React.ReactNode };

const speech = ({ default: theirs }: { default: TSpeech }) => {
  const as = sayer(theirs);
  return function Speech({ children }: TChildren) {
    return <Speaks as={as}>{children}</Speaks>;
  };
};

/**
 * Another language is a file of its own, so nobody waits for one they do not read. Next.js
 * has to see each `import` in its `dynamic`, to send the file along with the page.
 */
const OTHERS: Record<
  Exclude<TLanguage, "en">,
  React.ComponentType<TChildren>
> = {
  id: dynamic(() => import("./id").then(speech)),
};

/** Around the whole app (app/layout.tsx). */
export function LanguageProvider({
  language,
  children,
}: TChildren & { language: TLanguage }) {
  if (language === "en") return <Speaks as={english}>{children}</Speaks>;
  const Other = OTHERS[language];
  return <Other>{children}</Other>;
}
