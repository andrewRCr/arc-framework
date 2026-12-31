/** what ARC works out beside a direction document, in one structure that every display of the order prints from */
import { z } from "zod";
import { PrioritySchema } from "../kernel/schema/vocabulary.js";
import { EntryIdSchema } from "../store/identity.js";
import { RemedySchema } from "../store/refusal.js";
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

/** something that ARC can detect as wrong: what it is, what it is about, and the command or the edit that puts it right */
export const FlagSchema = z.strictObject({
  code: z.enum(["all-shipped", "name-unmatched", "name-ambiguous", "name-unreadable", "work-on-outcome", "outcome-field-on-entry",
    "by-passed", "outcome-empty", "unit-in-no-entry", "order-unconfirmed", "conflict"]),
  about: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("item"), id: EntryIdSchema.nullable() }),
    z.strictObject({ kind: z.enum(["name", "unit"]), name: z.string().min(1) }),
    z.strictObject({ kind: z.literal("order") }),
  ]),
  remedy: RemedySchema,
});
/** one such flag */
export type Flag = z.infer<typeof FlagSchema>;

/** an outcome's place counts outcomes, and an entry's place counts entries through the whole document, both from 1 */
const item = { id: EntryIdSchema.nullable(), version: z.string().min(1), place: z.number().int().positive(), title: z.string(),
  fields: z.record(z.string(), z.string()), flags: z.array(FlagSchema) };
const count = z.number().int().nonnegative();
/** an outcome, with how many of its entries have each label. one in conflict has none, so it is in no count. */
export const DirectionOutcomeSchema = z.strictObject({ ...item, counts: z.strictObject({ now: count, next: count, later: count }) });
/** one such outcome */
export type DirectionOutcome = z.infer<typeof DirectionOutcomeSchema>;
/** an entry with each unit that it names, once. a name that is flagged has no state, and an entry in conflict has no label
 * and no state on any name. */
export const DirectionEntrySchema = z.strictObject({ ...item, label: z.enum(["now", "next", "later"]).nullable(),
  names: z.array(z.strictObject({ name: z.string().min(1), state: UnitStateSchema.nullable() })) });
/** one such entry */
export type DirectionEntry = z.infer<typeof DirectionEntrySchema>;

/** a direction document as every display shows it. `absent` is also one that holds no item. */
export const DirectionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("absent") }),
  z.strictObject({ kind: z.literal("unreadable"), condition: z.string().min(1), remedy: RemedySchema }),
  z.strictObject({ kind: z.literal("readable"),
    /** the document's version, which a change to the whole of it takes */
    version: z.string().min(1),
    /** when a person last confirmed the order, or null for never */
    orderConfirmed: z.union([z.iso.date(), z.literal("unconfirmed")]).nullable(),
    /** what is wrong with the order as a whole */
    flags: z.array(FlagSchema),
    /** the items in the document's order. a group with no outcome holds entries that serve none: those above the first
     * outcome come first, and the last list comes last. */
    groups: z.array(z.strictObject({ outcome: DirectionOutcomeSchema.nullable(), entries: z.array(DirectionEntrySchema) })),
    /** what no entry names: each unit that is running, and how many units are ready */
    unnamed: z.strictObject({ running: z.array(z.strictObject({ name: z.string().min(1), flags: z.array(FlagSchema) })), ready: count }) }),
]);
/** one document so worked out */
export type Direction = z.infer<typeof DirectionSchema>;
