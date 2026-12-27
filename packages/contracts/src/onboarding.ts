/** From an empty install to a working inbox. */

import type { TConnection } from "./connections";

/**
 * How far this install is. Everything is read from the data itself: nobody
 * ticks a box, and the sample shop counts for nothing.
 */
export type TOnboarding = {
  steps: {
    /** At least one account can receive messages. */
    channel: boolean;
    /** A customer has written. */
    message: boolean;
    /** The AI answers customers somewhere, from the shop's own knowledge. */
    ai: boolean;
    /** More than one person is on the team. */
    team: boolean;
  };
  /** What the AI step is made of. */
  ai: { key: boolean; knowledge: boolean; answering: boolean };
  /** Which services have their keys (see connections.ts). */
  features: Record<TConnection, boolean>;
  /** Where Meta delivers messages; null until API_PUBLIC_URL is set. */
  metaWebhookUrl: string | null;
  /**
   * API_PUBLIC_URL looks like something Meta and the marketplaces can deliver
   * to: https, and not this machine or a private network.
   */
  reachable: boolean;
  sample: {
    loaded: boolean;
    /** Only an inbox without chats can be filled. */
    available: boolean;
  };
};
