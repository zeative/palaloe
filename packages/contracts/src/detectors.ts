import { z } from "zod";
import type { TLinkLook } from "./links";

/**
 * Who else is asked about what customers send. Palaloe looks by itself first, and
 * always; these are off until the owner turns one on, because each is told something.
 */
export const LINK_DETECTORS = [
  "short",
  "cloudflare",
  "phishdestroy",
  "phishtank",
  "webrisk",
] as const;
/** They have a list of known malware. */
export const FILE_DETECTORS = ["clamav", "circl", "virustotal"] as const;
export const DETECTORS = [...LINK_DETECTORS, ...FILE_DETECTORS] as const;
export type TDetector = (typeof DETECTORS)[number];
export const isDetector = (value: string): value is TDetector =>
  (DETECTORS as readonly string[]).includes(value);

export const DETECTOR_INFO: Record<
  TDetector,
  {
    name: string;
    /** What it is told, in a few words. */
    told: string;
    /** Where it says what it does with that. */
    about?: string;
    /** Where its key is made; left out when it needs none. */
    keyUrl?: string;
  }
> = {
  short: { name: "Follow short links", told: "Asks the shortener" },
  cloudflare: {
    name: "Cloudflare",
    told: "Sees the domain",
    about: "https://developers.cloudflare.com/1.1.1.1/setup/#1111-for-families",
  },
  phishdestroy: {
    name: "PhishDestroy",
    told: "Sees the domain",
    about: "https://phishdestroy.io",
  },
  phishtank: {
    name: "PhishTank",
    told: "Sees the link",
    about: "https://phishtank.org",
  },
  webrisk: {
    name: "Google Web Risk",
    told: "Sees the link",
    about: "https://cloud.google.com/web-risk/docs/overview",
    keyUrl:
      "https://console.cloud.google.com/apis/library/webrisk.googleapis.com",
  },
  clamav: {
    name: "ClamAV",
    told: "Stays here",
    about: "https://www.clamav.net",
  },
  circl: {
    name: "CIRCL",
    told: "Sees a fingerprint",
    about: "https://www.circl.lu/services/hashlookup/",
  },
  virustotal: {
    name: "VirusTotal",
    told: "Sees a fingerprint",
    about: "https://www.virustotal.com",
    keyUrl: "https://www.virustotal.com/gui/my-apikey",
  },
};

/** Turning one on tries it first. A key that is left out is the one it has. */
export const changeDetectorSchema = z.strictObject({
  isOn: z.boolean(),
  key: z.string().trim().min(1).max(500).optional(),
});
export type TChangeDetectorRequest = z.input<typeof changeDetectorSchema>;

export type TDetectorState = {
  id: TDetector;
  isOn: boolean;
  hasKey: boolean;
  /** Why it could not be asked the last time; null while it can. */
  problem: string | null;
};

export const MOST_LINKS = 40;
export const lookAtLinksSchema = z.strictObject({
  links: z.array(z.string().max(2048)).min(1).max(MOST_LINKS),
});
export type TLookAtLinksRequest = z.input<typeof lookAtLinksSchema>;
/** What is known of a link once others were asked. */
export type TLinkFound = {
  look: TLinkLook | null;
  /** Where a short one leads, when that is somewhere ordinary. */
  goesTo?: string;
};
/** By link, for as many as were asked about. */
export type TLinksFound = Record<string, TLinkFound>;
