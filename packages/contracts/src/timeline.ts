import { z } from "zod";
import type { TCompanyRef } from "./companies";
import {
  crmSnippetAttachmentSchema,
  type TColour,
  type TCrmBroadcastStatus,
  type TCrmPlatform,
  type TCrmRecipientStatus,
  type TCrmSnippetAttachment,
} from "./crm";

/** What the team wrote down about someone, and everything that happened with them. */

export const NOTE_MAX = 5000;
export const NOTE_FILES_MAX = 10;

export const noteSchema = z
  .strictObject({
    text: z.string().trim().max(NOTE_MAX),
    files: z.array(crmSnippetAttachmentSchema).max(NOTE_FILES_MAX).default([]),
  })
  .refine(({ text, files }) => text !== "" || files.length > 0, {
    path: ["text"],
    message: "Write something",
  });
export type TNoteRequest = z.input<typeof noteSchema>;

export type TNote = {
  id: string;
  text: string;
  files: TCrmSnippetAttachment[];
  /** Who wrote it: only they may change it. */
  authorId: string | null;
  createdAt: string;
  /** Null: never changed. */
  editedAt: string | null;
};

/** Whose doing it was. */
export type TDoer =
  | { by: "team"; userId: string | null }
  | { by: "ai" | "automation" }
  /** One of the company's own systems: what its key is called. */
  | { by: "api"; name: string | null };

/** A stage as it was called then. */
export type TStageThen = { name: string; colour: TColour | null };
/** What happened, and what changed with it. */
export type THappened =
  | { event: "added" }
  | { event: "stage"; from: TStageThen | null; to: TStageThen | null }
  | { event: "tags"; added: string[]; removed: string[] }
  | { event: "owner"; to: string | null }
  | { event: "company"; to: TCompanyRef | null }
  | { event: "deal-added"; deal: TDealThen }
  | { event: "deal-stage"; deal: TDealThen; to: TStageThen | null }
  | { event: "deal-won"; deal: TDealThen }
  | { event: "deal-lost"; deal: TDealThen; reason: string | null }
  | { event: "deal-reopened"; deal: TDealThen };
/** A deal as it was then. */
export type TDealThen = { id: string; name: string; amount: number | null };

/** One line of the story, the newest first. */
export type TTimelineEntry = { id: string; at: string } & (
  | { kind: "note"; note: TNote; deal: { id: string; name: string } | null }
  /** What was written in one chat on one day. */
  | {
      kind: "chat";
      conversationId: string;
      channelId: string;
      platform: TCrmPlatform;
      theirs: number;
      ours: number;
      /** The AI wrote some of ours. */
      hasAi: boolean;
      /** The last thing that was said, in words. */
      last: string;
    }
  | {
      kind: "campaign";
      broadcastId: string;
      name: string;
      platform: TCrmPlatform;
      status: TCrmRecipientStatus | TCrmBroadcastStatus;
    }
  | { kind: "task"; title: string; doneBy: string | null }
  | ({ kind: "event"; doer: TDoer } & THappened)
);

export type TTimelinePage = {
  entries: TTimelineEntry[];
  /** Asks for the ones before; null: that was all. */
  next: string | null;
};
export const timelineQuerySchema = z.object({
  before: z.iso.datetime({ offset: true }).optional(),
});

/** What the AI found in someone's chat and nobody wrote down yet. */
export type TContactFill = {
  name: string | null;
  email: string | null;
  company: string | null;
  /** By the field's id. */
  fields: { id: string; value: string | number | boolean }[];
  deal: { name: string; amount: number | null } | null;
  tasks: { title: string; dueAt: string | null; isAllDay: boolean }[];
  /** What matters of it, for a note. */
  note: string | null;
};
