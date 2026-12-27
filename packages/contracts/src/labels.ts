import { z } from "zod";
import { COLOURS, type TColour } from "./crm";

/**
 * How the team sorts its contacts, in words of its own: everyone is at one
 * stage on the way to buying, and has as many tags as it likes.
 */

export const STAGES_MAX = 20;
/** A comma would split it in a file, and in a filter. */
export const tagNameSchema = z
  .string()
  .trim()
  .min(1, "Give it a name")
  .max(40)
  .regex(/^[^,]+$/, "Without a comma");

export const stageSchema = z.strictObject({
  name: z.string().trim().min(1, "Give it a name").max(40),
  colour: z.enum(COLOURS),
});
export type TStageRequest = z.input<typeof stageSchema>;

/** Every stage, in the order they come. */
export const stageOrderSchema = z.strictObject({
  ids: z.array(z.string().max(64)).min(1).max(STAGES_MAX),
});
export type TStageOrderRequest = z.input<typeof stageOrderSchema>;

export const tagSchema = z.strictObject({
  name: tagNameSchema,
  colour: z.enum(COLOURS).nullable(),
});
export type TTagRequest = z.input<typeof tagSchema>;

export type TStage = {
  id: string;
  name: string;
  colour: TColour;
  /** How many contacts are at it. */
  contacts: number;
};
export type TTag = {
  name: string;
  colour: TColour | null;
  contacts: number;
};
export type TLabels = { stages: TStage[]; tags: TTag[] };
