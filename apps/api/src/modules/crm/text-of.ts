import { nativeText, type TShownNative } from "@palaloe/contracts";

/** As much of it as a quote shows. */
export const QUOTE_PREVIEW = 300;

/** A message in words, whatever it is. */
export const textOf = (message: {
  content: string;
  transcript?: string | null;
  native?: unknown;
}) =>
  message.content ||
  message.transcript ||
  (message.native ? nativeText(message.native as TShownNative) : "");
