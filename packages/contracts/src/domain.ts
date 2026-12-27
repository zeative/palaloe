import { z } from "zod";
import type { TConnection } from "./connections";

/**
 * The address an install answers to. Someone opening it over HTTPS is enough to
 * know it; on a server of its own a name can be set in the app as well.
 */

const LOCAL = /\.(local|localhost|internal|lan|home|test|invalid|example)$/;

export const domainSchema = z.strictObject({
  /** "https://Inbox.Example.com/" is taken for what it means. */
  host: z
    .string()
    .trim()
    .toLowerCase()
    .transform((value) =>
      value
        .replace(/^[a-z]+:\/\//, "")
        .replace(/[/?#:].*$/, "")
        .replace(/\.$/, "")
    )
    .pipe(
      z
        .string()
        .max(253)
        .regex(
          /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])$/,
          "A name like inbox.example.com"
        )
        .refine((value) => !LOCAL.test(value), "This name only works at home")
    ),
  /** The address the browser is at now: often the server's own. */
  at: z.string().max(253).optional(),
});
export type TDomainRequest = z.input<typeof domainSchema>;

/** What the owner's browser found out about the address it is at. */
export const foundAddressSchema = z.strictObject({
  origin: z.url({ protocol: /^https$/ }).max(300),
  /** Asked at that address where platforms deliver, and what it said. */
  nonce: z.string().min(1).max(64),
  answer: z.string().max(200),
  /** Someone asked for this one, over another that works too. */
  isChosen: z.boolean().optional(),
});
export type TFoundAddress = z.input<typeof foundAddressSchema>;

export type TDomain = {
  /** Where this install is reached. */
  address: string | null;
  /** Who said so: a name set here, the server's settings, or a browser there. */
  from: "app" | "server" | "found" | null;
  /** Platforms can deliver messages there. */
  isReached: boolean;
  /** The name that was set here, whether it works yet or not. */
  host: string | null;
  /**
   * - `record`: its DNS does not lead here
   * - `certificate`: it does, and HTTPS is on its way
   */
  state: "none" | "record" | "certificate" | "ready";
  /** What to add at whoever keeps the domain. */
  record: {
    /** "inbox", or "@" for the domain itself. */
    name: string;
    /** This server's address; null when it could not be found out. */
    value: string | null;
  } | null;
  /** Where the name leads now, when that is not here. */
  leadsTo: string | null;
  /** Nobody owns the domain, as far as its DNS says. */
  isUnknown: boolean;
  /** Who keeps its DNS, and where that is changed. */
  provider: { name: string; url: string } | null;
  /** A name can be set here. Elsewhere it is added where the install runs. */
  canSet: boolean;
  /** The certificate should have been here by now. */
  isSlow: boolean;
  /** Connected services that still deliver to the address before. */
  paste: TConnection[];
};
