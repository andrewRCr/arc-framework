/** what ARC works out beside a direction document, in one structure that every display of the order prints from */
import { z } from "zod";
import { PrioritySchema } from "../kernel/schema/vocabulary.js";
import { TaskCursorItemSchema } from "../task-list/cursor.js";

/** the first open task of a unit that is building. `no-open-task` is a list that holds none, and `unknown` one that could
 * not be read. */
const TaskInHandSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("found"), ...TaskCursorItemSchema.pick({ id: true, title: true }).shape }),
  z.strictObject({ status: z.enum(["no-open-task", "unknown"]) }),
]);
/** one such task */
export type TaskInHand = z.infer<typeof TaskInHandSchema>;

const open = { priority: PrioritySchema };
/** where one design unit stands, with the facts that its state needs. an open unit has its priority too. */
export const UnitStateSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.enum(["not-planned", "ready", "in-design", "landing", "paused", "parked"]), ...open }),
  /** each dependency that is not met, as the unit's own record names it */
  z.strictObject({ kind: z.literal("waiting"), ...open, unmet: z.array(z.string().min(1)).min(1) }),
  z.strictObject({ kind: z.literal("building"), ...open, task: TaskInHandSchema }),
  z.strictObject({ kind: z.literal("shipped") }),
]);
/** one such state */
export type UnitState = z.infer<typeof UnitStateSchema>;
