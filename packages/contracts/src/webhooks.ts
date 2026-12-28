import { z } from "zod";
import { serviceKeySchema, serviceUrlSchema } from "./services";

/**
 * What a company's own systems are told as it happens. Signed the way of
 * https://www.standardwebhooks.com, so there is a library for it in most languages.
 */

export const WEBHOOK_EVENTS = [
  "contact.created",
  "contact.updated",
  "contact.deleted",
  "message.received",
  "message.sent",
  "message.failed",
  "chat.updated",
  "call.ended",
  "deal.created",
  "deal.updated",
  "deal.won",
  "deal.lost",
  "deal.deleted",
  "task.created",
  "task.done",
] as const;
export type TWebhookEvent = (typeof WEBHOOK_EVENTS)[number];
/** Only to see that it arrives. */
export const TEST_EVENT = "test";

export const WEBHOOKS_MAX = 20;

export const webhookSchema = z.strictObject({
  url: serviceUrlSchema,
  key: serviceKeySchema,
  events: z
    .array(z.enum(WEBHOOK_EVENTS))
    .min(1, "Pick at least one")
    .transform((all) => WEBHOOK_EVENTS.filter((event) => all.includes(event))),
  isOn: z.boolean().default(true),
});
export type TWebhookRequest = z.input<typeof webhookSchema>;
export const webhookSwitchSchema = z.strictObject({ isOn: z.boolean() });

export type TWebhook = {
  id: string;
  url: string;
  hasKey: boolean;
  events: TWebhookEvent[];
  isOn: boolean;
  /** Why the last one did not arrive; null when it did. */
  problem: string | null;
  createdAt: string;
};

/** waiting: it is tried again. failed: nobody tries any more. */
export const DELIVERY_STATES = ["waiting", "done", "failed"] as const;
export type TDeliveryState = (typeof DELIVERY_STATES)[number];
export type TDelivery = {
  id: string;
  event: TWebhookEvent | typeof TEST_EVENT;
  at: string;
  state: TDeliveryState;
  attempts: number;
  /** What it answered the last time; null when it did not. */
  status: number | null;
  problem: string | null;
  /** When it is tried again. */
  nextAt: string | null;
  /** What was sent, as JSON. */
  body: string;
};

/** What proves that a request is from here. */
export type TSigningKey = { key: string };
