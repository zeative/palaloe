import { z } from "zod";
import type { TRelease } from "./changelog";

/** Which version runs here, which is out, and how the one becomes the other. */

export type TUpdateWork = {
  version: string;
  /** Asked for, being put in place, or not come off. */
  state: "asked" | "running" | "failed";
  problem: string | null;
};

export type TUpdates = {
  version: string;
  /** The newest there is; null while nobody could be asked. */
  latest: string | null;
  /** The newest is not the one that runs. */
  isNew: boolean;
  releases: TRelease[];
  checkedAt: string | null;
  /** It is asking right now: a moment later there may be more to tell. */
  isLooking: boolean;
  /** Looks for new versions by itself. */
  isWatched: boolean;
  /** Puts them in place by itself, at night. */
  isAutomatic: boolean;
  /** The updater runs beside it (compose.yaml), so a button is enough. */
  canUpdate: boolean;
  /** The panel it runs on, such as "Dokploy": there is no folder to pull in. */
  panel: string | null;
  work: TUpdateWork | null;
};

export const changeUpdatesSchema = z
  .strictObject({
    isWatched: z.boolean(),
    isAutomatic: z.boolean(),
    /** The browser's, to know when it is night: "Asia/Jakarta". */
    zone: z
      .string()
      .max(60)
      .refine((zone) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: zone });
          return true;
        } catch {
          return false;
        }
      }, "Not a time zone"),
  })
  .partial();
export type TChangeUpdatesRequest = z.input<typeof changeUpdatesSchema>;

/** What the updater hears when it asks: the version to put in place, or none. */
export type TUpdateOrder = { version: string | null };
/** And what it says back. */
export const updateReportSchema = z.strictObject({
  /** Missing: it is announced, and its images are not there (yet). */
  state: z.enum(["running", "failed", "missing"]),
  problem: z.string().max(300).optional(),
});
