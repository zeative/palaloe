import { z } from "zod";

/**
 * A company's own service, which Palaloe asks and tells things over HTTP: where it
 * is, and the key it wants to see. What is asked of it is in tools.ts, and what it
 * is told in webhooks.ts.
 */

/** In the shop's own network, where there is no certificate to be had. */
const AT_HOME =
  /^(localhost|[^.:[\]]+|.*\.(local|lan|internal)|127\..*|10\..*|192\.168\..*|172\.(1[6-9]|2\d|3[01])\..*|\[::1\]|\[f[cd].*\])$/;
/**
 * Where a cloud tells its own machines their passwords. An address of the old kind
 * written as one of the new (::ffff:…) is only ever a way around this.
 */
const NEVER =
  /^(169\.254\..*|\[::ffff:.*|\[fe[89ab].*|\[fd00:ec2:.*|100\.100\.100\.200|metadata\.google\.internal)$/;

export const serviceUrlSchema = z
  .string()
  .trim()
  .min(1, "Enter an address")
  .max(2000)
  .transform((text, ctx) => {
    const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(text)
      ? text
      : `https://${text}`;
    const refuse = (message: string) => {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    };
    if (!URL.canParse(full)) return refuse("This is not an address");
    const url = new URL(full);
    const isPlain = url.protocol === "http:";
    if (!isPlain && url.protocol !== "https:") {
      return refuse("It has to begin with https://");
    }
    if (NEVER.test(url.hostname)) return refuse("This address is not allowed");
    if (isPlain && !AT_HOME.test(url.hostname)) {
      return refuse("Use https:// here: customers' details go there");
    }
    if (url.username || url.password) {
      return refuse("Put the key in its own field, not in the address");
    }
    url.hash = "";
    return url.href;
  });

/** Sent along as `Authorization: Bearer …`. Left out it stays, null takes it away. */
export const serviceKeySchema = z
  .string()
  .trim()
  .max(2000)
  .regex(/^[\x21-\x7e]*$/, "A key has no spaces in it")
  .nullable()
  .transform((key) => key || null)
  .optional();

/** What came back when it was tried. */
export type TServiceTry = {
  /** Something that can be worked with. */
  isFine: boolean;
  /** Null when nothing came back at all. */
  status: number | null;
  ms: number;
  /** What it said, or why there is nothing. */
  answer: string;
};
