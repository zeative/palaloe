import type { TLanguage } from "@palaloe/contracts";
import { type Locale, format as formatWith } from "date-fns";
import { enGB } from "date-fns/locale/en-GB";
import { id } from "date-fns/locale/id";
import { language } from ".";

const LOCALES: Record<TLanguage, Locale> = { en: enGB, id };

/** For the calendars, which name the months and days themselves. */
export const calendarLocale = () => LOCALES[language()];

/** `format` of date-fns, with the days and months of whoever reads it. */
export const format = (date: Date, pattern: string) =>
  formatWith(date, pattern, { locale: calendarLocale() });
