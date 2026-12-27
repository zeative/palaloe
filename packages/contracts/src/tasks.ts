import { z } from "zod";
import type { TContactRef } from "./deals";

/** What someone has to do, and when they are reminded of it. */

export const TASK_TITLE_MAX = 200;

const id = z.string().min(1).max(64);
const taskFields = {
  title: z.string().trim().min(1, "Say what to do").max(TASK_TITLE_MAX),
  /** When it is due, and when its reminder comes. */
  dueAt: z.iso.datetime({ offset: true }).nullable(),
  /** Some time that day: `dueAt` is when to remind, and only the day is shown. */
  isAllDay: z.boolean(),
  assignedTo: id.nullable(),
  contactId: id.nullable(),
  dealId: id.nullable(),
};
export const addTaskSchema = z
  .strictObject(taskFields)
  .partial()
  .required({ title: true });
export type TAddTaskRequest = z.input<typeof addTaskSchema>;
export const changeTaskSchema = z
  .strictObject({ ...taskFields, isDone: z.boolean() })
  .partial();
export type TChangeTaskRequest = z.input<typeof changeTaskSchema>;

export type TTask = {
  id: string;
  title: string;
  dueAt: string | null;
  isAllDay: boolean;
  doneAt: string | null;
  /** Someone's id; null: nobody's yet. */
  assignedTo: string | null;
  contact: TContactRef | null;
  deal: { id: string; name: string } | null;
  /** The AI wrote it down, or an automation did. */
  isAutomatic: boolean;
  createdAt: string;
};

export const taskQuerySchema = z.object({
  /** Someone's id: only theirs. */
  who: z.string().max(64).optional(),
  contactId: z.string().max(64).optional(),
  dealId: z.string().max(64).optional(),
  done: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
});
export type TTaskQuery = z.input<typeof taskQuerySchema>;

/** Yours, for the mark on the rail. */
export type TTaskCounts = {
  overdue: number;
  /** Still to come today. */
  today: number;
};

/** What waits is asked for with where the day begins and ends for whoever asks. */
export const taskCountsQuerySchema = z.object({
  /** Midnight today and tomorrow, there. */
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
});
