import { z } from "zod";

/**
 * What a file someone sent turned out to be. Files are only read, never opened or
 * run; what is found is kept with the message.
 */

/**
 * "dangerous" is never handed out. "suspect" is, once someone says so: it may well
 * be harmless, but not everything in it could be seen.
 */
export type TScanVerdict = "clean" | "suspect" | "dangerous";

/** In a few words, beside the name of the file. */
export const SCAN_REASONS = {
  program: "Program",
  posing: "Program in disguise",
  inside: "Program inside",
  disk: "Disk image",
  bomb: "Zip bomb",
  test: "Virus test file",
  macros: "Has macros",
  remote: "Loads from the internet",
  action: "Runs when opened",
  script: "Page with a script",
  locked: "Has a password",
  closed: "Can't be looked into",
  mismatch: "Not what its name says",
  large: "Too large to check",
} as const;
export type TScanReason = keyof typeof SCAN_REASONS;

export type TScan = {
  verdict: TScanVerdict;
  /** Left out when there is nothing to say. */
  reason?: TScanReason;
  /** The one inside that it is about: "photos/invoice.exe". */
  detail?: string;
};

/** What is looked at before it opens. Both on, unless someone turned one off. */
export const changeChecksSchema = z
  .strictObject({
    /** Files customers send. */
    files: z.boolean(),
    /** Links they send (links.ts). */
    links: z.boolean(),
  })
  .partial();
export type TChangeChecks = z.output<typeof changeChecksSchema>;
export type TChecks = Required<TChangeChecks> & {
  /** Someone else is asked about links as well (detectors.ts). */
  asksAboutLinks: boolean;
};
