import { z } from "zod";
import type { TDetector } from "./detectors";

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
  climbs: "Writes outside its folder",
  exploit: "Attacks the app that opens it",
  known: "Known malware",
  test: "Virus test file",
  macros: "Has macros",
  remote: "Loads from the internet",
  action: "Runs when opened",
  script: "Page with a script",
  asks: "Asks for a password",
  sends: "Sends you elsewhere",
  link: "Has a scam link",
  locked: "Has a password",
  key: "Locked, with the password beside it",
  two: "Two archives in one",
  unusual: "Rarely sent",
  closed: "Can't be looked into",
  mismatch: "Not what its name says",
  large: "Too large to check",
} as const;
export type TScanReason = keyof typeof SCAN_REASONS;

export type TScan = {
  verdict: TScanVerdict;
  /** Left out when there is nothing to say. */
  reason?: TScanReason;
  /** The one inside that it is about: "photos/invoice.exe"; or what it is known as. */
  detail?: string;
  /** Whose list it is on; left out when Palaloe found it. */
  by?: TDetector;
  /** What the scanner knew then: a file from before it knew more is looked at again. */
  rules?: number;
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
