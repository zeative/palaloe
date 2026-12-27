import type { TScan, TScanReason } from "@palaloe/contracts";

/** What each part of the scanner answers with, and reads with. */

export const CLEAN: TScan = { verdict: "clean" };
export const dangerous = (reason: TScanReason, detail?: string): TScan => ({
  verdict: "dangerous",
  reason,
  ...(detail ? { detail: detail.slice(0, 200) } : {}),
});
export const suspect = (reason: TScanReason, detail?: string): TScan => ({
  ...dangerous(reason, detail),
  verdict: "suspect",
});

export const fileOf = (bytes: Uint8Array) =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
export const latinOf = (bytes: Uint8Array) => fileOf(bytes).toString("latin1");
/** As Windows writes text. */
export const wide = (text: string) => Buffer.from(text, "utf16le");

export const lastOf = (path: string) => path.split(/[\\/]/).at(-1) || path;

/** The first that is worse than nothing. */
export function worst(...all: (TScan | null)[]): TScan {
  return (
    all.find((one) => one?.verdict === "dangerous") ??
    all.find((one) => one?.verdict === "suspect") ??
    CLEAN
  );
}
