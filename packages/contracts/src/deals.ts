import { z } from "zod";
import type { TCompanyRef } from "./companies";
import type { TColour, TCrmPlatform } from "./crm";
import { daySchema, fieldValuesSchema, type TFieldValues } from "./fields";
import type { stageSchema } from "./labels";

/**
 * A sale on its way: for whom, how much, and where it stands. Open ones are at one
 * of the shop's own stages; every one ends won or lost.
 */

export const DEAL_STATUSES = ["open", "won", "lost"] as const;
export type TDealStatus = (typeof DEAL_STATUSES)[number];
export const DEAL_NAME_MAX = 120;
export const DEAL_AMOUNT_MAX = 1e13;
/** How many of one stage come at once. */
export const DEALS_PER_STAGE = 30;

export type TDealStageRequest = z.input<typeof stageSchema>;
export type TDealStage = {
  id: string;
  name: string;
  colour: TColour;
};

const id = z.string().min(1).max(64);
const dealFields = {
  name: z.string().trim().min(1, "Give it a name").max(DEAL_NAME_MAX),
  amount: z.number().min(0, "Not below zero").max(DEAL_AMOUNT_MAX).nullable(),
  stageId: id,
  contactId: id.nullable(),
  companyId: id.nullable(),
  /** User id of whose it is. */
  ownerId: id.nullable(),
  /** The day it should be won by. */
  closeOn: daySchema.nullable(),
  fields: fieldValuesSchema,
};
export const addDealSchema = z
  .strictObject(dealFields)
  .partial()
  .required({ name: true });
export type TAddDealRequest = z.input<typeof addDealSchema>;
export const changeDealSchema = z
  .strictObject({
    ...dealFields,
    status: z.enum(DEAL_STATUSES),
    lostReason: z
      .string()
      .trim()
      .max(300)
      .nullable()
      .transform((value) => value || null),
  })
  .partial();
export type TChangeDealRequest = z.input<typeof changeDealSchema>;

/** Someone named on what belongs to them. */
export type TContactRef = {
  id: string;
  name: string;
  avatarUrl: string | null;
  category: TCrmPlatform;
};

export type TDeal = {
  id: string;
  name: string;
  amount: number | null;
  status: TDealStatus;
  /** Where it is, or was when it ended; null once that stage is gone. */
  stageId: string | null;
  /** Since when it is there. */
  stageAt: string;
  closeOn: string | null;
  closedAt: string | null;
  lostReason: string | null;
  contact: TContactRef | null;
  company: TCompanyRef | null;
  ownerId: string | null;
  /** The AI made it, or an automation. */
  isAutomatic: boolean;
  /** The first thing to do for it. */
  nextTask: {
    id: string;
    title: string;
    dueAt: string | null;
    isAllDay: boolean;
  } | null;
  fields: TFieldValues;
  createdAt: string;
  updatedAt: string;
};

/** Several deals together. */
export type TDealSum = { count: number; amount: number };
export type TDealColumn = TDealStage & TDealSum & { deals: TDeal[] };
/** Everything open, stage by stage. */
export type TDealBoard = {
  currency: string;
  columns: TDealColumn[];
};
/** Deals in a list, the newest first. */
export type TDealPage = TDealSum & {
  entries: TDeal[];
  /** Asks for the ones after these; null: that was all. */
  next: string | null;
};

const search = z.string().trim().max(100).optional();
const someone = z.string().max(64).optional();
export const dealBoardQuerySchema = z.object({ search, who: someone });
export const dealQuerySchema = z.object({
  search,
  who: someone,
  status: z.enum(DEAL_STATUSES).optional(),
  stageId: someone,
  contactId: someone,
  companyId: someone,
  before: z.string().max(64).optional(),
});
export type TDealQuery = z.input<typeof dealQuerySchema>;

const CODES = new Set(Intl.supportedValuesOf("currency"));
/** What every amount is in: one for the whole install. */
export const dealSettingsSchema = z.strictObject({
  currency: z.string().refine((code) => CODES.has(code), "Not a currency"),
});
export type TDealSettings = z.infer<typeof dealSettingsSchema>;
export const DEFAULT_CURRENCY = "IDR";
/** Named first, of the many there are. */
export const COMMON_CURRENCIES = [
  "IDR",
  "USD",
  "EUR",
  "SGD",
  "MYR",
  "PHP",
  "THB",
  "VND",
  "INR",
  "AUD",
  "GBP",
  "JPY",
] as const;
