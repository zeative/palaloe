import { z } from "zod";
import type { TCrmPlatform } from "./crm";

/**
 * Voice calls in the inbox. A call belongs to a chat and stays in it as a
 * message; while it lasts, everyone with the app open sees it.
 */

/** Who picks up on an account. */
export const CALL_MODES = ["OFF", "TEAM", "AI"] as const;
export type TCallMode = (typeof CALL_MODES)[number];

export type TCallOutcome =
  | "answered"
  /** Picked up on the phone the number is on. */
  | "elsewhere"
  | "missed"
  | "declined"
  | "failed";

export type TCallLine = { who: "customer" | "us"; text: string };

/** How it is kept in the chat. */
export type TCallRecord = {
  type: "call";
  direction: "in" | "out";
  /** Null while it goes on. */
  outcome: TCallOutcome | null;
  seconds: number;
  by: "agent" | "ai" | null;
  /** What was said, when the AI was on it. */
  lines?: TCallLine[];
};

/** A call that is going on. */
export type TCall = {
  /** Of its message in the chat. */
  id: string;
  conversationId: string;
  platform: TCrmPlatform;
  channelId: string;
  contact: { id: string; name: string; avatarUrl: string | null };
  direction: "in" | "out";
  state: "ringing" | "connecting" | "active" | "ended";
  outcome: TCallOutcome | null;
  /** Someone on the team, by their id, or the AI. */
  by: { userId: string } | "ai" | null;
  answeredAt: string | null;
  lines: TCallLine[];
};

export const startCallSchema = z.strictObject({
  by: z.enum(["me", "ai"]),
  /** What the AI calls about, in the words of whoever asks it to. */
  about: z.string().trim().max(1000).optional(),
});
export type TStartCallRequest = z.input<typeof startCallSchema>;

/** What is left to do before this chat can be called. */
export type TCallReadiness = {
  canCall: boolean;
  canAi: boolean;
  /** Why not, in words; null when nothing is in the way. */
  reason: string | null;
  /** Meta: the customer has to allow it first, and can be asked. */
  asks: boolean;
};

/** Audio, both ways: 16 kHz, one channel, 16 bits, 60 ms at a time. */
export const CALL_RATE = 16_000;
export const CALL_FRAME = 960;

export function callText(call: TCallRecord): string {
  const { direction, outcome, seconds } = call;
  if (outcome === "missed" && direction === "in") return "Missed call";
  if (outcome === "missed") return "No answer";
  if (outcome === "declined") return "Declined call";
  if (outcome === "failed") return "Call failed";
  if (outcome === "elsewhere") return "Call answered on the phone";
  return seconds > 0 ? `Call, ${callLength(seconds)}` : "Call";
}

export const callLength = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
