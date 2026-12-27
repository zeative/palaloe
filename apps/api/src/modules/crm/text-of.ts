import { nativeText, type TShownNative } from "@palaloe/contracts";

/** A message in words, whatever it is. */
export const textOf = (message: {
  content: string;
  transcript?: string | null;
  native?: unknown;
}) =>
  message.content ||
  message.transcript ||
  (message.native ? nativeText(message.native as TShownNative) : "");
